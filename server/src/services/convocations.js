// Convocations — l'admin sélectionne des participants d'un jeu et les somme de se
// présenter à une heure précise sous peine de forfait. Les e-mails partent en file
// de validation (statut 'approval') : rien ne part sans accord de l'admin.
import { pool } from '../db.js'
import { HttpError, audit, getSettings, notify } from '../utils/helpers.js'
import { queueEmail } from './mailer.js'

// candidats convocables pour un jeu : inscrits non forfaits/non éjectés,
// avec leur prochaine rencontre non jouée si elle existe (matchs 1v1 ou tables)
export async function convocationCandidates(gameId, db = pool) {
  const { rows } = await db.query(
    `SELECT p.id, p.first_name, p.last_name, p.email,
            (SELECT MIN(m.scheduled_at) FROM matches m
             WHERE m.game_id = $1 AND m.status != 'played'
               AND (m.participant1_id = p.id OR m.participant2_id = p.id)) AS next_match_at,
            (SELECT MIN(t.scheduled_at) FROM game_tables t
             JOIN game_table_players gtp ON gtp.table_id = t.id AND gtp.participant_id = p.id
             WHERE t.game_id = $1 AND t.status != 'finished') AS next_table_at
     FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id
     JOIN participants p ON p.id = r.participant_id
     WHERE rg.game_id = $1 AND NOT rg.forfeited AND NOT rg.ejected
     ORDER BY p.last_name, p.first_name`,
    [gameId]
  )
  return rows.map((p) => ({
    id: p.id,
    name: `${p.first_name} ${p.last_name}`.trim(),
    email: p.email,
    // la plus proche des deux échéances (match ou table)
    nextAt: [p.next_match_at, p.next_table_at].filter(Boolean).sort()[0] || null
  })).sort((a, b) => {
    // ceux qui ont une rencontre programmée d'abord, dans l'ordre chronologique
    if (a.nextAt && b.nextAt) return new Date(a.nextAt) - new Date(b.nextAt)
    if (a.nextAt) return -1
    if (b.nextAt) return 1
    return a.name.localeCompare(b.name)
  })
}

export async function sendConvocations({ gameId, participantIds, time, message }, actor, db = pool) {
  if (!gameId) throw new HttpError(400, 'Jeu requis')
  if (!Array.isArray(participantIds) || !participantIds.length) throw new HttpError(400, 'Sélectionnez au moins une personne')
  const timeLabel = String(time || '').trim()
  if (!timeLabel) throw new HttpError(400, 'Indiquez l’heure de convocation (ex : 14h00)')
  const { rows: [game] } = await db.query('SELECT id, name FROM games WHERE id = $1', [gameId])
  if (!game) throw new HttpError(404, 'Jeu introuvable')
  const { rows: people } = await db.query(
    'SELECT id, first_name, last_name, email FROM participants WHERE id = ANY($1::int[])',
    [participantIds]
  )
  if (!people.length) throw new HttpError(404, 'Participants introuvables')
  const settings = await getSettings(db)
  const extra = String(message || '').trim()
  for (const p of people) {
    await queueEmail({
      to: p.email,
      type: 'convocation',
      priority: 2,
      subject: `CONVOCATION — ${game.name} : présence exigée à ${timeLabel}`,
      body: [
        `Bonjour ${p.first_name},`,
        ``,
        `Vous êtes convoqué(e) pour jouer à ${game.name} (${settings.event_title || 'Festivités TORONTO 2026'}).`,
        ``,
        `    HEURE DE CONVOCATION : ${timeLabel}`,
        ``,
        `Présentez-vous à l'heure exacte : passé ce délai, vous serez déclaré(e) FORFAIT.`,
        ...(extra ? [``, extra] : []),
        ``,
        `Ne répondez pas à cet e-mail — pour toute question, rapprochez-vous de l'organisation.`
      ].join('\n')
    }, db)
  }
  // notification publique dans l'application — instantanée, visible par tous les connectés
  await notify({
    type: 'match',
    title: `Convocations ${game.name} — ${timeLabel}`,
    message: `Les convoqués pour ${game.name} sont attendus à ${timeLabel} — absent = forfait. Vérifiez votre boîte mail !`,
    gameId
  }, db)
  await audit(actor, 'convocation.send', 'game', gameId, { count: people.length, time: timeLabel }, db)
  return { ok: true, count: people.length }
}
