import https from 'node:https'
import nodemailer from 'nodemailer'
import { pool } from '../db.js'
import { getSettings } from '../utils/helpers.js'

// Envoi via l'API Resend (HTTPS) — pas besoin de serveur SMTP
function resendSend(apiKey, { from, to, subject, text }) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ from, to, subject, text })
    const req = https.request(
      {
        hostname: 'api.resend.com',
        path: '/emails',
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        },
        timeout: 15000
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => { data += chunk })
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(JSON.parse(data || '{}'))
          else reject(new Error(`Resend ${res.statusCode}: ${data.slice(0, 200)}`))
        })
      }
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('Délai dépassé (Resend)')))
    req.write(body)
    req.end()
  })
}

let transporter = null
let transporterKey = ''


// Envoi via l'API Brevo (ex-Sendinblue) en HTTPS — offre gratuite 300 e-mails/jour.
// Contrairement au SMTP, le HTTPS n'est jamais bloqué par les hébergeurs :
// c'est le secours idéal quand Render gratuit interdit les ports 25/465/587.
function parseFrom(from) {
  const match = String(from).match(/^\s*(?:"?([^"<]*)"?\s*)?<([^>]+)>\s*$/)
  if (match) return { name: (match[1] || '').trim() || undefined, email: match[2].trim() }
  return { email: String(from).trim() }
}

export function brevoSend(apiKey, { from, to, subject, text }) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      sender: parseFrom(from),
      to: [{ email: to }],
      subject,
      textContent: text
    })
    const req = https.request(
      {
        hostname: 'api.brevo.com',
        path: '/v3/smtp/email',
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        },
        timeout: 15000
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => { data += chunk })
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(JSON.parse(data || '{}'))
          else reject(new Error(`Brevo ${res.statusCode}: ${data.slice(0, 200)}`))
        })
      }
    )
    req.on('timeout', () => { req.destroy(new Error('Brevo : délai dépassé')) })
    req.on('error', reject)
    req.end(body)
  })
}

export function buildTransporter(settings) {
  const key = [settings.smtp_host, settings.smtp_port, settings.smtp_user, settings.smtp_enabled].join('|')
  if (key === transporterKey) return transporter
  transporterKey = key
  if (settings.smtp_enabled !== 'true' || !settings.smtp_host) {
    transporter = null
    return null
  }
  transporter = nodemailer.createTransport({
    host: settings.smtp_host,
    port: Number(settings.smtp_port) || 587,
    secure: Number(settings.smtp_port) === 465,
    auth: settings.smtp_user ? { user: settings.smtp_user, pass: settings.smtp_pass } : undefined,
    connectionTimeout: 10000,
    socketTimeout: 15000
  })
  return transporter
}

const fmtDate = (v) => (v ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(v)) : '')
const fmtDateTime = (v) => (v ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '')

function template(title, lines, settings) {
  const personalGreeting = String(lines[0] || '').trimStart().startsWith('Bonjour')
  const intro = [
    ...(personalGreeting ? [] : [`Bonjour,`, ``]),
    ...lines,
    ``,
    `—`,
    `${settings.event_title || 'Festivités TORONTO 2026'}`,
    `Rendez-vous le ${fmtDate(settings.final_date || '2026-12-30')} pour la grande finale.`
  ]
  return intro.join('\n')
}

// Quotas Resend gratuit : 100/jour et 3000/mois — on garde une marge de sécurité
const DAILY_LIMIT = 95
const MONTHLY_LIMIT = 2900

export async function quotaUsage(db = pool) {
  const { rows } = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'sent' AND sent_at::date = CURRENT_DATE)::int AS sent_today,
       COUNT(*) FILTER (WHERE status = 'sent' AND sent_at >= date_trunc('month', CURRENT_DATE))::int AS sent_month,
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending
     FROM email_logs`
  )
  return { ...rows[0], daily_limit: DAILY_LIMIT, monthly_limit: MONTHLY_LIMIT }
}

// Signature du commissaire : insérée juste après la salutation d'ouverture de chaque e-mail
function withCommissaireSignature(body) {
  if (body.includes('Ici le commissaire')) return body
  const lines = body.split('\n')
  if (lines[0].trimStart().startsWith('Bonjour')) {
    lines.splice(1, 0, '', 'Ici le commissaire !')
    return lines.join('\n')
  }
  return `Bonjour,\n\nIci le commissaire !\n\n${body}`
}

// Types expédiés immédiatement sans validation : réponses à une action de l'utilisateur
// (mot de passe oublié) ou action explicite de l'admin (test, diffusion rédigée à la main).
// TOUT le reste attend une validation admin dans l'onglet E-mails — plus aucun envoi automatique.
const AUTO_APPROVED_TYPES = new Set(['password', 'test', 'broadcast'])

export async function queueEmail({ to, subject, body, type = 'info', priority = 5 }, db = pool) {
  const auto = AUTO_APPROVED_TYPES.has(type)
  const { rows } = await db.query(
    'INSERT INTO email_logs(recipient, subject, body, type, priority, status) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [to, subject, withCommissaireSignature(body), type, priority, auto ? 'pending' : 'approval']
  )
  const id = rows[0].id
  // Envoi immédiat en arrière-plan uniquement pour les types auto-approuvés
  if (auto) setImmediate(() => deliver(id).catch(() => {}))
  return id
}

export async function deliver(id) {
  const { rows } = await pool.query('SELECT * FROM email_logs WHERE id = $1', [id])
  const email = rows[0]
  if (!email || email.status === 'sent') return
  const settings = await getSettings()
  const from = settings.resend_from || settings.smtp_from || 'TORONTO GAME 2026 <no-reply@jaguarsunsa.com>'

  // chaîne de secours : Resend (prioritaire) → Brevo en HTTPS (jamais bloqué par l'hébergeur,
  // contrairement aux ports SMTP que Render gratuit interdit) → SMTP classique → mise en attente.
  // Aucun e-mail n'est perdu tant qu'un canal reste disponible.
  let resendQuotaFull = false
  if (settings.resend_api_key) {
    const quota = await quotaUsage()
    resendQuotaFull = quota.sent_today >= DAILY_LIMIT || quota.sent_month >= MONTHLY_LIMIT
  }
  const channels = []
  if (settings.resend_api_key && !resendQuotaFull) {
    channels.push(['resend', () => resendSend(settings.resend_api_key, { from, to: email.recipient, subject: email.subject, text: email.body })])
  }
  if (settings.brevo_api_key) {
    // Brevo : API HTTPS — le seul secours possible quand l'hébergeur bloque les ports SMTP
    const brevoFrom = settings.smtp_from || from
    channels.push(['brevo', () => brevoSend(settings.brevo_api_key, { from: brevoFrom, to: email.recipient, subject: email.subject, text: email.body })])
  }
  const transport = buildTransporter(settings)
  if (transport) {
    channels.push(['smtp', () => transport.sendMail({ from: settings.smtp_from || from, to: email.recipient, subject: email.subject, text: email.body })])
  }
  if (!channels.length) {
    await pool.query("UPDATE email_logs SET status = 'simulated', sent_at = NOW() WHERE id = $1", [id])
    return 'simulated'
  }
  let lastError = ''
  let quotaSeen = resendQuotaFull
  for (const [name, send] of channels) {
    try {
      await send()
      const note = name === 'resend' ? null : `envoyé via ${name} (secours)`
      await pool.query("UPDATE email_logs SET status = 'sent', sent_at = NOW(), error = $2 WHERE id = $1", [id, note])
      return 'sent'
    } catch (err) {
      const msg = String((err && err.message) || err).slice(0, 300)
      lastError = `${name}: ${msg}`
      if (/quota|rate.?limit|too many|429/i.test(msg)) quotaSeen = true
    }
  }
  // tous les canaux ont échoué : quota partout → différé à demain ; sinon échec
  if (quotaSeen) {
    await pool.query("UPDATE email_logs SET status = 'deferred', error = $2 WHERE id = $1", [id, `quotas épuisés — renvoi automatique. ${lastError}`.slice(0, 300)])
    return 'deferred'
  }
  await pool.query("UPDATE email_logs SET status = 'failed', error = $2 WHERE id = $1", [id, lastError.slice(0, 500)])
  return 'failed'
}

export async function deliverPending(limit = 20) {
  // les e-mails différés pour quota redeviennent candidats (le quota journalier a pu se réinitialiser)
  await pool.query("UPDATE email_logs SET status = 'pending' WHERE status = 'deferred'")
  const quota = await quotaUsage()
  const settings = await getSettings()
  const smtpFallback = !!buildTransporter(settings) || !!settings.brevo_api_key
  let budget = Math.max(0, Math.min(DAILY_LIMIT - quota.sent_today, MONTHLY_LIMIT - quota.sent_month, limit))
  if (!budget && smtpFallback) budget = limit // le SMTP de secours prend le relais du quota Resend
  if (!budget) return 0
  const { rows } = await pool.query('SELECT id FROM email_logs WHERE status = $1 ORDER BY priority, id LIMIT $2', ['pending', budget])
  for (const row of rows) {
    const result = await deliver(row.id).catch(() => 'failed')
    if (result === 'deferred') break // quota atteint : inutile de continuer la rafale
  }
  return rows.length
}

// ---------- Emails métier ----------

// E-mail UNIQUE envoyé à l'inscription : récapitule tous les volets choisis, sans aucun lien
export async function mailRegistrationSummary(participant, { gameNames = [], football = null, invisibility = false }, db = pool) {
  const settings = await getSettings(db)
  const lines = [
    `Félicitations ${participant.first_name} ! Votre inscription est confirmée.`,
    ``
  ]
  if (gameNames.length) {
    lines.push(
      `JEUX & CONCOURS`,
      `Vos disciplines : ${gameNames.join(', ')}.`,
      `Vous pouvez modifier vos disciplines jusqu'au ${fmtDateTime(settings.registration_deadline)}.`,
      `Début des compétitions : ${fmtDate(settings.competition_start)}.`,
      ``
    )
  }
  if (football) {
    lines.push(
      `MATCH DE FOOTBALL DSD vs DPEX`,
      `Vous jouez avec l'équipe ${football.teamLabel}, face à ${football.opponentLabel}.`,
      `Coup d'envoi : ${fmtDateTime(settings.football_match_date)}.`,
      settings.football_location ? `Lieu : ${settings.football_location}.` : '',
      `Modification ou désinscription possibles jusqu'au ${fmtDateTime(settings.football_deadline)}.`,
      ``
    )
  }
  if (invisibility) {
    lines.push(
      `JEU D'INVISIBILITÉ`,
      `Votre identité a été vérifiée : vous participez au jeu d'invisibilité.`,
      `Dès l'ouverture des tirages, connectez-vous à votre espace personnel et cliquez sur « Tirer mon invisible » pour découvrir la personne à qui vous offrirez un cadeau.`,
      `Pensez aussi à renseigner votre taille de vêtement, votre pointure et vos idées de cadeaux : elles aideront la personne qui vous a tiré !`,
      `Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date)}.`,
      ``
    )
  }
  lines.push(
    `Votre mot de passe vous permet de vous connecter à tout moment à votre espace personnel sur la plateforme pour suivre vos activités, les tirages, les calendriers et les résultats.`
  )
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 2,
    subject: `Inscription confirmée — ${settings.event_title || 'Festivités TORONTO 2026'}`,
    body: template('Inscription confirmée', lines.filter((l, i, a) => l !== '' || a[i - 1] !== ''), settings)
  }, db)
}

export async function mailWelcome(participant, gameNames, db = pool) {
  const settings = await getSettings(db)
  const deadline = fmtDateTime(settings.registration_deadline)
  const start = fmtDate(settings.competition_start)
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 2,
    subject: `Inscription confirmée — ${settings.event_title || 'Festivités TORONTO 2026'}`,
    body: template('Inscription confirmée', [
      `Félicitations ${participant.first_name} ! Votre inscription est confirmée.`,
      ``,
      `Vos disciplines : ${gameNames.join(', ')}`,
      ``,
      `Vous pouvez modifier votre inscription jusqu'au ${deadline} sur la plateforme, dans votre espace participant.`,
      `Le mot de passe que vous avez choisi vous permet de vous connecter à tout moment.`,
      ``,
      `Début des compétitions : ${start}.`
    ], settings)
  }, db)
}

export async function mailPasswordReset(participant, newPassword, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'password',
    priority: 1,
    subject: `Votre nouveau mot de passe — ${settings.event_title || 'Festivités TORONTO 2026'}`,
    body: template('Nouveau mot de passe', [
      `Bonjour ${participant.first_name},`,
      ``,
      `L'administrateur a généré un nouveau mot de passe pour votre compte :`,
      ``,
      `    ${newPassword}`,
      ``,
      `Connectez-vous à votre espace participant puis changez-le immédiatement depuis « Modifier mon inscription ».`
    ], settings)
  }, db)
}

export async function mailDrawPublished(game, db = pool) {
  const settings = await getSettings(db)
  const { rows } = await db.query(
    `SELECT p.email, p.first_name, rg.ejected FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
     WHERE rg.game_id = $1`,
    [game.id]
  )
  for (const p of rows) {
    if (p.ejected) {
      await mailEjected(p, game.name, db)
      continue
    }
    await queueEmail({
      to: p.email,
      type: 'draw',
      priority: 3,
      subject: `Tirage publié : ${game.name} — découvrez vos adversaires !`,
      body: template('Tirage publié', [
        `Bonjour ${p.first_name},`,
        ``,
        `Le tirage au sort de ${game.name} vient d'être publié !`,
        ``,
        `Connectez-vous à votre espace participant pour découvrir votre poule, vos adversaires, le calendrier de vos rencontres et suivre votre progression.`
      ], settings)
    }, db)
  }
  return rows.length
}

export async function mailMatchScheduled(match, db = pool) {
  const settings = await getSettings(db)
  const when = match.scheduled_at ? fmtDateTime(match.scheduled_at) : 'bientôt (horaire à confirmer)'
  const where = match.location ? ` — lieu : ${match.location}` : ''
  for (const p of match.participants) {
    const opponent = match.participants.find((x) => x.id !== p.id)
    await queueEmail({
      to: p.email,
      type: 'match',
      priority: 3,
      subject: `À vous de jouer : ${match.game_name} contre ${opponent?.name || 'adversaire à déterminer'}`,
      body: template('À vous de jouer', [
        `Bonjour ${p.first_name},`,
        ``,
        `Votre rencontre de ${match.game_name}${match.pool_name ? ` (${match.pool_name})` : ''} est programmée :`,
        ``,
        `    ${when}${where}`,
        `    Adversaire : ${opponent?.name || 'à déterminer'}`,
        ``,
        `Soyez ponctuel et bonne chance !`
      ], settings)
    }, db)
  }
}

export async function mailMatchScheduledById(matchId, db = pool) {
  const { rows } = await db.query(
    `SELECT m.id, m.scheduled_at, m.location, g.name AS game_name, po.name AS pool_name,
            p1.id AS p1_id, p1.email AS p1_email, p1.first_name AS p1_first, TRIM(p1.first_name || ' ' || p1.last_name) AS p1_name,
            p2.id AS p2_id, p2.email AS p2_email, p2.first_name AS p2_first, TRIM(p2.first_name || ' ' || p2.last_name) AS p2_name
     FROM matches m JOIN games g ON g.id = m.game_id
     LEFT JOIN pools po ON po.id = m.pool_id
     JOIN participants p1 ON p1.id = m.participant1_id
     JOIN participants p2 ON p2.id = m.participant2_id
     WHERE m.id = $1 AND NOT m.is_bye`,
    [matchId]
  )
  const m = rows[0]
  if (!m || !m.scheduled_at) return false
  await mailMatchScheduled({
    game_name: m.game_name, pool_name: m.pool_name, scheduled_at: m.scheduled_at, location: m.location,
    participants: [
      { id: m.p1_id, email: m.p1_email, first_name: m.p1_first, name: m.p1_name },
      { id: m.p2_id, email: m.p2_email, first_name: m.p2_first, name: m.p2_name }
    ]
  }, db)
  return true
}

export async function mailCompetitionReminder(daysLeft, db = pool) {
  const settings = await getSettings(db)
  const start = fmtDate(settings.competition_start)
  const { rows } = await db.query(
    `SELECT DISTINCT p.email, p.first_name FROM participants p JOIN registrations r ON r.participant_id = p.id`
  )
  for (const p of rows) {
    await queueEmail({
      to: p.email,
      type: 'reminder',
      subject: `Plus que ${daysLeft} jour${daysLeft > 1 ? 's' : ''} avant le début des compétitions !`,
      body: template('Les compétitions approchent', [
        `Bonjour ${p.first_name},`,
        ``,
        `Les compétitions des festivités TORONTO 2026 commencent ${daysLeft <= 1 ? 'DEMAIN' : `dans ${daysLeft} jours`} (${start}) !`,
        ``,
        `Consultez votre espace participant pour vérifier vos horaires de jeu, vos adversaires et les lieux des rencontres.`,
        ``,
        `Préparez-vous, que le meilleur gagne !`
      ], settings)
    }, db)
  }
  return rows.length
}

export async function mailMatchReminder(db = pool) {
  // Rappel la veille des matchs du lendemain
  const settings = await getSettings(db)
  const { rows: matches } = await db.query(
    `SELECT m.id, m.scheduled_at, m.location, g.name AS game_name, po.name AS pool_name,
            p1.id AS p1_id, p1.email AS p1_email, p1.first_name AS p1_first, TRIM(p1.first_name || ' ' || p1.last_name) AS p1_name,
            p2.id AS p2_id, p2.email AS p2_email, p2.first_name AS p2_first, TRIM(p2.first_name || ' ' || p2.last_name) AS p2_name
     FROM matches m JOIN games g ON g.id = m.game_id
     LEFT JOIN pools po ON po.id = m.pool_id
     JOIN participants p1 ON p1.id = m.participant1_id
     JOIN participants p2 ON p2.id = m.participant2_id
     WHERE m.status = 'scheduled' AND NOT m.is_bye AND m.scheduled_at IS NOT NULL
       AND m.scheduled_at::date = (NOW() + INTERVAL '1 day')::date`
  )
  let count = 0
  for (const m of matches) {
    const { rows: already } = await db.query(
      "SELECT 1 FROM email_logs WHERE type = 'match-reminder' AND subject LIKE $1 LIMIT 1",
      [`%#${m.id}]%`]
    )
    if (already.length) continue
    const when = fmtDateTime(m.scheduled_at)
    const where = m.location ? ` — lieu : ${m.location}` : ''
    for (const p of [
      { email: m.p1_email, first_name: m.p1_first, opponent: m.p2_name },
      { email: m.p2_email, first_name: m.p2_first, opponent: m.p1_name }
    ]) {
      await queueEmail({
        to: p.email,
        type: 'match-reminder',
        subject: `[#${m.id}] Rappel : vous jouez DEMAIN à ${m.game_name} !`,
        body: template('Rappel de match', [
          `Bonjour ${p.first_name},`,
          ``,
          `Petit rappel : votre rencontre de ${m.game_name}${m.pool_name ? ` (${m.pool_name})` : ''} a lieu DEMAIN :`,
          ``,
          `    ${when}${where}`,
          `    Adversaire : ${p.opponent}`,
          ``,
          `Soyez ponctuel et bonne chance !`
        ], settings)
      }, db)
    }
    count++
  }
  return count
}
﻿
// ---------- Emails équipes & éjections ----------

export async function mailTeamInvite(inviter, inviteeEmail, inviteeFirstName, gameName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: inviteeEmail,
    type: 'team',
    priority: 3,
    subject: `${inviter.first_name} veut faire équipe avec vous au BABIFOOT !`,
    body: template('Invitation en équipe', [
      `Bonjour${inviteeFirstName ? ' ' + inviteeFirstName : ''},`,
      ``,
      `${inviter.first_name} ${inviter.last_name} vous invite à former une équipe de babifoot pour ${settings.event_title || 'les festivités TORONTO 2026'}.`,
      ``,
      `Connectez-vous à votre espace participant (ou inscrivez-vous si ce n'est pas encore fait) pour accepter ou décliner cette invitation.`,
      `Attention : vous ne pourrez faire équipe qu'avec une seule personne.`
    ], settings)
  }, db)
}

export async function mailTeamFormed(members, gameName, db = pool) {
  const settings = await getSettings(db)
  for (const m of members) {
    const mate = members.find((x) => x.id !== m.id)
    await queueEmail({
      to: m.email,
      type: 'team',
      priority: 3,
      subject: `Équipe confirmée : vous et ${mate?.first_name} au BABIFOOT`,
      body: template('Équipe formée !', [
        `Bonjour ${m.first_name},`,
        ``,
        `C'est officiel : vous faites équipe avec ${mate?.name} pour le BABIFOOT !`,
        ``,
        `Vous pouvez encore changer de coéquipier jusqu'à la date limite des inscriptions depuis votre espace participant.`
      ], settings)
    }, db)
  }
}

export async function mailEjected(participant, gameName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'ejection',
    priority: 4,
    subject: `${gameName} : non retenu au tirage`,
    body: template('Non retenu au tirage', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Le nombre d'inscrits à ${gameName} dépassait la capacité du format de compétition.`,
      `Le format fonctionne par poules de deux en élimination directe, et les derniers inscrits en surplus ne peuvent pas être retenus.`,
      ``,
      `Votre inscription étant parmi les plus récentes, vous n'avez malheureusement pas été retenu pour cette discipline.`,
      `Vos autres disciplines ne sont pas affectées, et vous pouvez suivre toute la compétition depuis votre espace.`
    ], settings)
  }, db)
}

export async function mailDraftTurn(host, gameName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: host.email,
    type: 'draft',
    priority: 3,
    subject: `CALL OF DUTY : à vous de choisir votre coéquipier !`,
    body: template('À vous de choisir', [
      `Bonjour ${host.first_name},`,
      ``,
      `En tant qu'hôte de votre groupe pour CALL OF DUTY, c'est à votre tour de choisir un coéquipier !`,
      ``,
      `Connectez-vous rapidement à votre espace participant pour faire votre choix — les autres hôtes attendent.`
    ], settings)
  }, db)
}

export async function mailDraftComplete(member, teamName, hostName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: member.email,
    type: 'draft',
    priority: 4,
    subject: `CALL OF DUTY : votre équipe est formée`,
    body: template('Équipe formée', [
      `Bonjour ${member.first_name},`,
      ``,
      `La draft est terminée ! Vous rejoignez l'équipe « ${teamName} » menée par ${hostName}.`,
      `Connectez-vous à votre espace pour découvrir la composition complète de votre équipe.`
    ], settings)
  }, db)
}

export async function mailTeammateReminder(participant, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'team',
    priority: 5,
    subject: `Rappel : choisissez votre coéquipier de babifoot avant le début des compétitions !`,
    body: template('Coéquipier manquant', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Vous êtes inscrit au BABIFOOT mais vous n'avez pas encore de coéquipier confirmé.`,
      `Sans coéquipier, vous ne pourrez pas participer au tirage de cette discipline.`,
      ``,
      `Connectez-vous vite à votre espace participant pour inviter ou accepter un coéquipier !`
    ], settings)
  }, db)
}


// ---------------------------------------------------------------------------
// Volets football et jeu d'invisibilité
// (aucun e-mail ne contient jamais le nom du collègue attribué)
// ---------------------------------------------------------------------------
const APP_URL = (process.env.APP_URL || 'https://dsd2026.netlify.app').replace(/\/$/, '')
const SPACE_URL = `${APP_URL}/espace`

export async function mailFootballRegistered(participant, teamLabel, opponentLabel, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 2,
    subject: `Inscription confirmée - Match de football DSD vs DPEX`,
    body: template('Match de football', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Ton inscription au match de football est confirmée : tu joues avec l'équipe ${teamLabel}, face à ${opponentLabel}.`,
      ``,
      `Coup d'envoi : ${fmtDateTime(settings.football_match_date)}.`,
      settings.football_location ? `Lieu : ${settings.football_location}.` : '',
      ``,
      `Tu peux modifier ton équipe ou te désinscrire jusqu'au ${fmtDateTime(settings.football_deadline)}.`,
      `Rendez-vous sur la plateforme, dans votre espace personnel.`
    ].filter((l, i, a) => l !== '' || a[i - 1] !== ''), settings)
  }, db)
}

export async function mailInvisibilityRegistered(participant, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 2,
    subject: `Bienvenue dans le jeu d'invisibilité !`,
    body: template('Jeu d’invisibilité', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Ton identité a été vérifiée : tu participes au jeu d'invisibilité.`,
      ``,
      `Dès l'ouverture des tirages, rends-toi dans ton espace personnel et clique sur « Tirer mon invisible » pour découvrir la personne à qui tu offriras un cadeau.`,
      `Pense aussi à renseigner ta taille de vêtement, ta pointure et tes idées de cadeaux : elles aideront la personne qui t'a tiré !`,
      ``,
      `Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date)}.`,
      `Rendez-vous sur la plateforme, dans votre espace personnel.`
    ], settings)
  }, db)
}

// Annonce de l'ouverture de la découverte aux inscrits qui n'ont pas encore révélé leur invisible
export async function mailInvisibilityRevealOpen(db = pool) {
  const settings = await getSettings(db)
  const { rows } = await db.query(
    `SELECT p.email, p.first_name FROM invisibility_participants ip
     JOIN participants p ON p.id = ip.participant_id WHERE ip.revealed_at IS NULL`
  )
  for (const p of rows) {
    await queueEmail({
      to: p.email,
      type: 'reminder',
      priority: 4,
      subject: `Les tirages du jeu d'invisibilité sont ouverts !`,
      body: template('Jeu d’invisibilité', [
        `Bonjour ${p.first_name},`,
        ``,
        `Le grand moment est arrivé : la découverte des invisibles est ouverte !`,
        `Connecte-toi à ton espace personnel et clique sur « Tirer mon invisible » pour découvrir à qui tu offriras un cadeau.`,
        ``,
        `Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date)}.`,
        `Rendez-vous sur la plateforme, dans votre espace personnel.`
      ], settings)
    }, db)
  }
  return rows.length
}

// Annonce post-déploiement : informe tous les participants du match de football (sans lien)
export async function mailNewVoletsAnnouncement(db = pool) {
  const settings = await getSettings(db)
  const { rows } = await db.query(`SELECT email, first_name FROM participants ORDER BY id`)
  for (const p of rows) {
    await queueEmail({
      to: p.email,
      type: 'info',
      priority: 4,
      subject: `Nouveauté sur la plateforme : le match de football DSD vs DPEX !`,
      body: template('Nouvelle activité', [
        `Bonjour ${p.first_name},`,
        ``,
        `La plateforme des festivités s'enrichit d'une nouvelle activité, indépendante des jeux et concours :`,
        ``,
        `LE MATCH DE FOOTBALL DSD vs DPEX — hommes et femmes. Le grand match de fin d'année oppose les départements DSD et DPEX : choisissez votre équipe et votre catégorie, et venez défendre vos couleurs !`,
        ``,
        `Coup d'envoi : ${fmtDateTime(settings.football_match_date)}.`,
        settings.football_location ? `Lieu : ${settings.football_location}.` : '',
        `Inscriptions jusqu'au ${fmtDateTime(settings.football_deadline)}.`,
        ``,
        `Pour participer, connectez-vous à votre espace personnel sur la plateforme avec votre adresse e-mail et votre mot de passe : l'activité vous y attend, et vous pouvez la rejoindre sans recréer de compte.`,
        ``,
        `Vos inscriptions aux jeux et concours ne sont pas affectées.`
      ].filter((l, i, a) => l !== '' || a[i - 1] !== ''), settings)
    }, db)
  }
  return rows.length
}

// Migration : la personne était inscrite au jeu d'invisibilité sur l'ancienne plateforme.
// Elle a un compte ici → elle est automatiquement inscrite ; on lui rappelle de renseigner ses préférences.
export async function mailInvisibilityMigrated(participant, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 3,
    subject: `Jeu d'invisibilité : votre inscription est confirmée`,
    body: template('Inscription migrée', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Vous étiez inscrit(e) au jeu d'invisibilité sur l'ancienne plateforme : bonne nouvelle, votre inscription a été reprise automatiquement sur la plateforme des festivités TORONTO 2026. Vous n'avez rien à refaire.`,
      ``,
      `UNE SEULE CHOSE IMPORTANTE : renseignez vos préférences cadeaux — taille de vêtement, pointure et idées de cadeaux. Elles seront visibles uniquement par la personne qui vous tirera au sort, et l'aideront à vous faire vraiment plaisir.`,
      ``,
      `Pour cela, connectez-vous à votre espace personnel sur la plateforme avec votre adresse e-mail et votre mot de passe : la section « Mes préférences cadeaux » vous attend dans le jeu d'invisibilité.`,
      ``,
      `Quand le tirage aura eu lieu, vous cliquerez sur « Tirer mon invisible » dans votre espace pour découvrir, dans une urne animée, le collègue à qui vous offrirez un cadeau. Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date || '2026-12-30')}.`
    ], settings)
  }, db)
}

// Migration sans compte : invitation à créer un compte et à rejoindre le jeu
export async function mailInvisibilityMigrationInvite(email, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: email,
    type: 'registration',
    priority: 3,
    subject: `Jeu d'invisibilité : votre inscription vous attend sur la nouvelle plateforme`,
    body: template('Créez votre compte', [
      `Bonjour,`,
      ``,
      `Vous étiez inscrit(e) au jeu d'invisibilité sur l'ancienne plateforme. Les festivités ont désormais leur nouvelle plateforme TORONTO 2026, et votre inscription au jeu vous y attend.`,
      ``,
      `Pour la retrouver, créez votre compte sur la plateforme avec cette même adresse e-mail professionnelle, puis :`,
      `1. cochez le jeu d'invisibilité lors de votre inscription,`,
      `2. renseignez vos préférences cadeaux : taille de vêtement, pointure et idées de cadeaux — elles ne seront visibles que par la personne qui vous tirera au sort.`,
      ``,
      `Quand le tirage aura eu lieu, vous cliquerez sur « Tirer mon invisible » dans votre espace personnel pour découvrir le collègue à qui vous offrirez un cadeau. Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date || '2026-12-30')}.`
    ], settings)
  }, db)
}

// Invitation au jeu d'invisibilité pour les participants déjà inscrits aux jeux et concours
export async function mailInvisibilityInvitation(participant, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'info',
    priority: 4,
    subject: `Nouveau : le jeu d'invisibilité est ouvert !`,
    body: template('Jeu d’invisibilité', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Le grand jeu d'invisibilité de fin d'année est ouvert ! Le principe : chaque participant offre anonymement un cadeau à un collègue tiré au sort — et en reçoit un d'un autre collègue mystère.`,
      ``,
      `Pour participer : connectez-vous à votre espace personnel sur la plateforme avec votre adresse e-mail et votre mot de passe, puis rejoignez le jeu d'invisibilité. Pensez à renseigner vos préférences cadeaux (taille de vêtement, pointure, idées) : elles aideront la personne qui vous tirera au sort, et ne seront visibles que par elle.`,
      `Vous pouvez aussi cocher le jeu d'invisibilité directement en modifiant votre inscription.`,
      ``,
      `Inscriptions jusqu'au ${fmtDateTime(settings.invisibility_deadline)}. Le tirage aura lieu juste après la clôture : vous cliquerez ensuite sur « Tirer mon invisible » pour découvrir votre collègue dans une urne animée. Distribution des cadeaux : ${fmtDate(settings.invisibility_gift_date || '2026-12-30')}.`
    ], settings)
  }, db)
}

// Rappel babifoot : le participant n'a pas encore de coéquipier — sans lien, instructions simples
export async function mailNoTeammateReminder(participant, gameName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'team',
    priority: 3,
    subject: 'BABIFOOT : il vous manque un coéquipier !',
    body: template('Coéquipier manquant', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Vous êtes inscrit(e) au ${gameName} des festivités, qui se joue par équipe de 2 — mais vous n'avez pas encore de coéquipier !`,
      ``,
      `Pour en inviter un : connectez-vous à votre espace personnel sur la plateforme avec votre adresse e-mail et votre mot de passe, puis indiquez l'adresse e-mail du collègue de votre choix dans la section coéquipier. S'il vous choisit aussi, l'équipe se forme automatiquement.`,
      ``,
      `Attention : sans coéquipier, vous ne pourrez pas participer au tournoi. N'attendez pas le dernier moment !`
    ], settings)
  }, db)
}

// Mot de passe oublié : le participant a demandé lui-même la réinitialisation depuis l'écran de connexion
export async function mailForgotPassword(participant, tempPassword, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'password',
    priority: 1,
    subject: `Votre mot de passe temporaire — ${settings.event_title || 'Festivités TORONTO 2026'}`,
    body: template('Mot de passe temporaire', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Vous avez demandé la réinitialisation de votre mot de passe. Voici votre mot de passe temporaire :`,
      ``,
      `    ${tempPassword}`,
      ``,
      `Connectez-vous avec ce mot de passe : la plateforme vous demandera alors obligatoirement d'en choisir un nouveau avant d'accéder à votre espace.`,
      ``,
      `Si vous n'êtes pas à l'origine de cette demande, rapprochez-vous du commissaire — votre ancien mot de passe ne fonctionne plus.`
    ], settings)
  }, db)
}

// Duo formé automatiquement après la date limite (acceptation automatique ou appariement aléatoire)
export async function mailDuoAutoFormed(members, gameName, db = pool) {
  const settings = await getSettings(db)
  for (const m of members) {
    const mate = members.find((x) => x.id !== m.id)
    await queueEmail({
      to: m.email,
      type: 'team',
      priority: 3,
      subject: `${gameName} : votre coéquipier est ${mate ? mate.name : ''} !`,
      body: template('Duo formé automatiquement', [
        `Bonjour ${m.first_name || m.name},`,
        ``,
        `Les inscriptions au ${gameName} sont closes et les équipes ont été complétées automatiquement : vous jouerez avec ${mate ? mate.name : ''} !`,
        ``,
        `Retrouvez votre équipe dans votre espace personnel sur la plateforme. Bon match à vous deux !`
      ], settings)
    }, db)
  }
}

// Participant sans coéquipier (nombre impair de solos) : non apte à compétir au babifoot
export async function mailDuoExcluded(participant, gameName, db = pool) {
  const settings = await getSettings(db)
  await queueEmail({
    to: participant.email,
    type: 'team',
    priority: 2,
    subject: `${gameName} : pas de coéquipier disponible`,
    body: template('Sans coéquipier', [
      `Bonjour ${participant.first_name},`,
      ``,
      `Les inscriptions au ${gameName} sont closes et les duos ont été formés automatiquement. Malheureusement, le nombre de participants sans coéquipier était impair et aucun partenaire n’était disponible pour vous : vous n’êtes donc pas apte à compétir au ${gameName} cette année.`,
      ``,
      `Votre inscription aux autres jeux et activités des festivités reste bien sûr valable. Rapprochez-vous du commissaire si vous pensez qu’il s’agit d’une erreur.`
    ], settings)
  }, db)
}

// invitation au jeu d'invisibilite envoyee aux comptes crees par l'admin � texte neutre,
// aucune mention de retardataire : la personne decouvre simplement le jeu
export async function mailLateWaveWelcome(participant, tempPassword, db = pool) {
  const settings = await getSettings(db)
  const lines = [
    `Bonjour ${participant.first_name},`,
    ``
  ]
  lines.push(
    `Vous êtes invité(e) à participer au jeu d'invisibilité des festivités de fin d'année ! Le principe : offrir anonymement un cadeau à un collègue — et en recevoir un d'un collègue mystère.`,
    ``
  )
  if (tempPassword) {
    lines.push(
      `Connectez-vous à la plateforme avec :`,
      ``,
      `    E-mail : ${participant.email}`,
      `    Mot de passe temporaire : ${tempPassword}`,
      ``,
      `À la première connexion, la plateforme vous demandera de choisir un nouveau mot de passe.`
    )
  } else {
    lines.push(`Connectez-vous à la plateforme avec votre adresse e-mail (${participant.email}) et votre mot de passe habituel.`)
  }
  lines.push(
    ``,
    `Dans votre espace personnel, complétez le formulaire du jeu d'invisibilité puis tirez votre invisible dans l'urne pour découvrir à qui vous offrirez un cadeau !`,
    ``,
    `Les cadeaux seront remis lors de la grande finale. Gardez bien le mystère !`
  )
  await queueEmail({
    to: participant.email,
    type: 'info',
    priority: 2,
    subject: `Tirez votre invisible — ${settings.event_title || 'Festivités TORONTO 2026'}`,
    body: template('Jeu d’invisibilité', lines, settings)
  })
}
