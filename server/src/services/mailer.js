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

function buildTransporter(settings) {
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
  const intro = [
    `Bonjour,`,
    ``,
    ...lines,
    ``,
    `—`,
    `${settings.event_title || 'Festivités DSD 2026'}`,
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

export async function queueEmail({ to, subject, body, type = 'info', priority = 5 }, db = pool) {
  const { rows } = await db.query(
    'INSERT INTO email_logs(recipient, subject, body, type, priority) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [to, subject, withCommissaireSignature(body), type, priority]
  )
  const id = rows[0].id
  // Envoi immédiat en arrière-plan (ne bloque pas la requête)
  setImmediate(() => deliver(id).catch(() => {}))
  return id
}

export async function deliver(id) {
  const { rows } = await pool.query('SELECT * FROM email_logs WHERE id = $1', [id])
  const email = rows[0]
  if (!email || email.status === 'sent') return
  const settings = await getSettings()
  // quotas Resend : si la journée (ou le mois) est pleine, l'e-mail reste en file pour demain
  if (settings.resend_api_key) {
    const quota = await quotaUsage()
    if (quota.sent_today >= DAILY_LIMIT || quota.sent_month >= MONTHLY_LIMIT) {
      await pool.query("UPDATE email_logs SET status = 'deferred', error = 'quota journalier/mensuel Resend atteint — renvoi automatique' WHERE id = $1 AND status = 'pending'", [id])
      return 'deferred'
    }
  }
  const from = settings.resend_from || settings.smtp_from || 'DSD GAME 2026 <no-reply@jaguarsunsa.com>'
  try {
    if (settings.resend_api_key) {
      // priorité à Resend si la clé est configurée
      await resendSend(settings.resend_api_key, { from, to: email.recipient, subject: email.subject, text: email.body })
    } else {
      const transport = buildTransporter(settings)
      if (!transport) {
        await pool.query("UPDATE email_logs SET status = 'simulated', sent_at = NOW() WHERE id = $1", [id])
        return 'simulated'
      }
      await transport.sendMail({ from, to: email.recipient, subject: email.subject, text: email.body })
    }
    await pool.query("UPDATE email_logs SET status = 'sent', sent_at = NOW(), error = NULL WHERE id = $1", [id])
    return 'sent'
  } catch (err) {
    // si Resend signale un dépassement de quota, on remet en file au lieu de perdre l'e-mail
    const msg = String(err.message || err)
    if (/quota|rate.?limit|too many|429/i.test(msg)) {
      await pool.query("UPDATE email_logs SET status = 'deferred', error = $2 WHERE id = $1", [id, msg.slice(0, 300)])
      return 'deferred'
    }
    await pool.query("UPDATE email_logs SET status = 'failed', error = $2 WHERE id = $1", [id, msg.slice(0, 500)])
    return 'failed'
  }
}

export async function deliverPending(limit = 20) {
  // les e-mails différés pour quota redeviennent candidats (le quota journalier a pu se réinitialiser)
  await pool.query("UPDATE email_logs SET status = 'pending' WHERE status = 'deferred'")
  const quota = await quotaUsage()
  const budget = Math.max(0, Math.min(DAILY_LIMIT - quota.sent_today, MONTHLY_LIMIT - quota.sent_month, limit))
  if (!budget) return 0
  const { rows } = await pool.query('SELECT id FROM email_logs WHERE status = $1 ORDER BY priority, id LIMIT $2', ['pending', budget])
  for (const row of rows) {
    const result = await deliver(row.id).catch(() => 'failed')
    if (result === 'deferred') break // quota atteint : inutile de continuer la rafale
  }
  return rows.length
}

// ---------- Emails métier ----------

export async function mailWelcome(participant, gameNames, db = pool) {
  const settings = await getSettings(db)
  const deadline = fmtDateTime(settings.registration_deadline)
  const start = fmtDate(settings.competition_start)
  await queueEmail({
    to: participant.email,
    type: 'registration',
    priority: 2,
    subject: `Inscription confirmée — ${settings.event_title || 'Festivités DSD 2026'}`,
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
    subject: `Votre nouveau mot de passe — ${settings.event_title || 'Festivités DSD 2026'}`,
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
        `Les compétitions des festivités DSD 2026 commencent ${daysLeft <= 1 ? 'DEMAIN' : `dans ${daysLeft} jours`} (${start}) !`,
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
      `${inviter.first_name} ${inviter.last_name} vous invite à former une équipe de babifoot pour ${settings.event_title || 'les festivités DSD 2026'}.`,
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
