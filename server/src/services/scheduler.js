import { pool } from '../db.js'
import { getSettings } from '../utils/helpers.js'
import { deliverPending, mailCompetitionReminder, mailMatchReminder, mailTeammateReminder } from './mailer.js'

// Rappelle aux inscrits babifoot sans équipe complète de choisir leur coéquipier (J-7/J-3/J-1)
async function mailTeammateReminders() {
  const { rows } = await pool.query(
    `SELECT DISTINCT p.id, p.email, p.first_name FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id
     JOIN participants p ON p.id = r.participant_id
     JOIN games g ON g.id = rg.game_id
     WHERE g.game_mode = 'duo' AND NOT rg.forfeited AND NOT rg.ejected
       AND NOT EXISTS (
         SELECT 1 FROM team_members tm
         JOIN teams t ON t.id = tm.team_id AND t.game_id = g.id
         WHERE tm.participant_id = p.id
           AND (SELECT COUNT(*) FROM team_members x WHERE x.team_id = t.id) >= 2
       )`
  )
  for (const p of rows) await mailTeammateReminder(p).catch(() => {})
  return rows.length
}

// Le cœur des traitements périodiques — exporté pour être aussi déclenché par un cron externe
// (Render gratuit endort le service : un ping horaire sur /api/cron/tick assure la continuité)
export async function runSchedulerTick(log = console) {
  const done = []
  try {
    await deliverPending()
    // rappels automatiques « vous devez jouer » : désactivés — l'administrateur
    // préfère informer les participants lui-même. Les autres e-mails automatiques
    // éventuels restent bloqués en attente de validation dans l'onglet E-mails.
    const settings = await getSettings()
    // jeu d'invisibilité : tirage automatique juste après la clôture des inscriptions (une seule fois)
    if (settings.invisibility_enabled !== 'false' && settings.invisibility_deadline && new Date() >= new Date(settings.invisibility_deadline)) {
      const { rows: [batch] } = await pool.query('SELECT id FROM draw_batches LIMIT 1')
      if (!batch) {
        const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM invisibility_participants')
        if (n >= 2) {
          const { generateDraw } = await import('./invisibility.js')
          const { tx } = await import('../db.js')
          const res = await tx(async (db) => generateDraw(db, { username: 'scheduler' }))
          done.push(`tirage invisibilité automatique ×${res.count}`)
          log.info?.(`[scheduler] tirage d'invisibilité généré automatiquement (${res.count} collaborateurs)`)
        }
      }
    }
    // jeu d'invisibilité : annonce automatique (une seule fois) quand la découverte s'ouvre à la date programmée
    if (settings.invisibility_enabled !== 'false' && settings.invisibility_reveal_open && settings.invisibility_announced !== 'true' && new Date() >= new Date(settings.invisibility_reveal_open)) {
      const { rows: [batch] } = await pool.query('SELECT id FROM draw_batches LIMIT 1')
      if (batch) {
        const { announceRevealOpen } = await import('../routes/admin-extras.js')
        const n = await announceRevealOpen()
        done.push(`ouverture invisibilité annoncée ×${n}`)
      }
    }
    // babifoot : appariement automatique des duos juste après la date limite des inscriptions (une seule fois)
    if (settings.registration_deadline && settings.duo_autopair_done !== 'true' && new Date() >= new Date(settings.registration_deadline)) {
      const { tx } = await import('../db.js')
      const { autoPairDuoGames } = await import('./teams.js')
      const { mailDuoAutoFormed, mailDuoExcluded } = await import('./mailer.js')
      // les e-mails ne sont empilés qu'après validation définitive de la transaction
      const events = []
      const notify = async (ev) => { events.push(ev) }
      const report = await tx(async (db) => {
        const rep = await autoPairDuoGames(db, notify)
        await db.query("INSERT INTO settings(key, value) VALUES ('duo_autopair_done', 'true') ON CONFLICT (key) DO UPDATE SET value = 'true'")
        const { audit } = await import('../utils/helpers.js')
        await audit('scheduler', 'duo.autopair', 'games', null, rep, db)
        return rep
      })
      for (const ev of events) {
        try {
          if (ev.kind === 'excluded') await mailDuoExcluded(ev.participant, ev.gameName)
          else await mailDuoAutoFormed(ev.members, ev.gameName)
        } catch { /* l'e-mail restera en file, ne bloque rien */ }
      }
      const pairs = report.reduce((acc, g) => acc + g.autoAccepted.length + g.randomPairs.length, 0)
      const excluded = report.filter((g) => g.excluded).length
      done.push(`appariement babifoot auto ×${pairs} duo(s)${excluded ? `, ${excluded} exclu(s)` : ''}`)
      log.info?.(`[scheduler] appariement automatique babifoot : ${pairs} duo(s) formé(s)`)
    }
    if (settings.competition_start) {
      const start = new Date(settings.competition_start)
      const daysLeft = Math.ceil((start.getTime() - Date.now()) / 86400000)
      const today = new Date().toISOString().slice(0, 10)
      // Rappels à J-7, J-3, J-1 — une seule fois par jour (dédupliqué en base)
      if ([7, 3, 1].includes(daysLeft)) {
        const { rows } = await pool.query(
          "SELECT 1 FROM email_logs WHERE type = 'reminder' AND subject LIKE $1 AND created_at::date = NOW()::date LIMIT 1",
          [`%${daysLeft} jour%`]
        )
        if (!rows.length) {
          await mailCompetitionReminder(daysLeft)
          done.push(`rappel J-${daysLeft}`)
          log.info?.(`[scheduler] rappel compétition J-${daysLeft} envoyé`)
        }
        // rappel coéquipier babifoot manquant (une fois par jour max)
        const { rows: sent } = await pool.query(
          "SELECT 1 FROM email_logs WHERE type = 'team' AND subject LIKE '%coéquipier de babifoot%' AND created_at::date = NOW()::date LIMIT 1"
        )
        if (!sent.length) {
          const n = await mailTeammateReminders()
          if (n) {
            done.push(`rappel coéquipier ×${n}`)
            log.info?.(`[scheduler] rappel coéquipier envoyé à ${n} participant(s)`)
          }
        }
      }
    }
  } catch (err) {
    log.warn?.(`[scheduler] ${err.message}`)
    return { ok: false, error: err.message, done }
  }
  return { ok: true, done }
}

// Vérifie chaque heure : rappels de matchs de demain + approche du début des compétitions
export function startScheduler(log = console) {
  runSchedulerTick(log)
  const timer = setInterval(() => runSchedulerTick(log), 3600 * 1000)
  timer.unref?.()
  return timer
}
