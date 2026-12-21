const fs = require("fs");
let m = fs.readFileSync("src/services/mailer.js", "utf8");
const start = m.indexOf("export async function deliver(id)");
const end = m.indexOf("export async function deliverPending");
if (start < 0 || end < 0) { console.log("ERREUR bornes"); process.exit(1); }
const replacement = `export async function deliver(id) {
  const { rows } = await pool.query(\`SELECT * FROM email_logs WHERE id = \${'$'}1\`, [id])
  const email = rows[0]
  if (!email || email.status === \`sent\`) return
  const settings = await getSettings()
  const from = settings.resend_from || settings.smtp_from || \`TORONTO GAME 2026 <no-reply@jaguarsunsa.com>\`

  // chaine de secours : Resend (prioritaire) ? Brevo en HTTPS (jamais bloque par l hebergeur)
  // ? SMTP classique ? mise en attente. Aucun e-mail n est perdu.
  let resendQuotaFull = false
  if (settings.resend_api_key) {
    const quota = await quotaUsage()
    resendQuotaFull = quota.sent_today >= DAILY_LIMIT || quota.sent_month >= MONTHLY_LIMIT
  }
  const channels = []
  if (settings.resend_api_key && !resendQuotaFull) {
    channels.push([\`resend\`, () => resendSend(settings.resend_api_key, { from, to: email.recipient, subject: email.subject, text: email.body })])
  }
  if (settings.brevo_api_key) {
    // Brevo : API HTTPS — le seul secours possible quand l hebergeur bloque les ports SMTP
    const brevoFrom = settings.smtp_from || from
    channels.push([\`brevo\`, () => brevoSend(settings.brevo_api_key, { from: brevoFrom, to: email.recipient, subject: email.subject, text: email.body })])
  }
  const transport = buildTransporter(settings)
  if (transport) {
    channels.push([\`smtp\`, () => transport.sendMail({ from: settings.smtp_from || from, to: email.recipient, subject: email.subject, text: email.body })])
  }
  if (!channels.length) {
    await pool.query(\`UPDATE email_logs SET status = \${'$'}{q}simulated\${'$'}{q}, sent_at = NOW() WHERE id = \${'$'}1\`.replace(/\${'$'}\{q\}/g, \`'\`), [id])
    return \`simulated\`
  }
  let lastError = \`\`
  let quotaSeen = resendQuotaFull
  for (const [name, send] of channels) {
    try {
      await send()
      const note = name === \`resend\` ? null : \`envoye via \${'$'}{name} (secours)\`.replace(\`\${'$'}{name}\`, name)
      await pool.query(\`UPDATE email_logs SET status = \` + \`'\` + \`sent\` + \`'\` + \`, sent_at = NOW(), error = \${'$'}2 WHERE id = \${'$'}1\`, [id, note])
      return \`sent\`
    } catch (err) {
      const msg = String((err && err.message) || err).slice(0, 300)
      lastError = \`\${'$'}{name}: \${'$'}{msg}\`.replace(\`\${'$'}{name}\`, name).replace(\`\${'$'}{msg}\`, msg)
      if (/quota|rate.?limit|too many|429/i.test(msg)) quotaSeen = true
    }
  }
  // tous les canaux ont echoue : quota partout ? differe a demain ; sinon echec
  if (quotaSeen) {
    await pool.query(\`UPDATE email_logs SET status = \` + \`'\` + \`deferred\` + \`'\` + \`, error = \${'$'}2 WHERE id = \${'$'}1\`, [id, (\`quotas epuises — renvoi automatique. \` + lastError).slice(0, 300)])
    return \`deferred\`
  }
  await pool.query(\`UPDATE email_logs SET status = \` + \`'\` + \`failed\` + \`'\` + \`, error = \${'$'}2 WHERE id = \${'$'}1\`, [id, lastError.slice(0, 500)])
  return \`failed\`
}

`;
m = m.slice(0, start) + replacement + m.slice(end);
fs.writeFileSync("src/services/mailer.js", m);
console.log("deliver reecrit");
