import { pool } from '../db.js'
import { HttpError } from '../utils/helpers.js'

// Équipe d'un participant pour un jeu donné
export async function myTeam(db, gameId, participantId) {
  const { rows } = await db.query(
    `SELECT t.id, t.name, t.captain_id, tm.role FROM teams t
     JOIN team_members tm ON tm.team_id = t.id
     WHERE t.game_id = $1 AND tm.participant_id = $2`,
    [gameId, participantId]
  )
  if (!rows[0]) return null
  const { rows: members } = await db.query(
    `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.email, tm.role
     FROM team_members tm JOIN participants p ON p.id = tm.participant_id
     WHERE tm.team_id = $1 ORDER BY tm.added_at`,
    [rows[0].id]
  )
  return { id: rows[0].id, name: rows[0].name, captain_id: rows[0].captain_id, members }
}

// Crée une équipe de 2 après acceptation mutuelle — annule toutes les autres invitations des deux
export async function formDuoTeam(db, gameId, aId, bId) {
  const existing = (await myTeam(db, gameId, aId)) || (await myTeam(db, gameId, bId))
  if (existing) return existing
  const { rows: names } = await db.query(
    `SELECT id, first_name, last_name FROM participants WHERE id = ANY($1)`, [[aId, bId]]
  )
  const cap = names.find((n) => n.id === aId) || names[0]
  const { rows: mate } = await db.query('SELECT first_name, last_name FROM participants WHERE id = $1', [bId])
  const teamName = `${cap.first_name} & ${mate[0]?.first_name || ''}`.trim()
  const { rows: [team] } = await db.query(
    'INSERT INTO teams(game_id, name, captain_id) VALUES ($1, $2, $3) RETURNING id',
    [gameId, teamName, aId]
  )
  await db.query('INSERT INTO team_members(team_id, participant_id, role) VALUES ($1, $2, $3), ($1, $4, $5)', [team.id, aId, 'captain', bId, 'member'])
  // toutes les invitations impliquant l'un des deux deviennent caduques
  await db.query(
    `UPDATE team_invitations SET status = 'cancelled', responded_at = NOW()
     WHERE game_id = $1 AND status = 'pending' AND (inviter_id = ANY($2) OR invitee_id = ANY($2))`,
    [gameId, [aId, bId]]
  )
  return myTeam(db, gameId, aId)
}

// Dissout l'équipe d'un participant (avant la date limite)
export async function leaveTeam(db, gameId, participantId) {
  const team = await myTeam(db, gameId, participantId)
  if (!team) throw new HttpError(404, 'Vous n’êtes dans aucune équipe')
  await db.query('DELETE FROM teams WHERE id = $1', [team.id])
  return { ok: true }
}

// État complet « coéquipier » pour l'espace participant
export async function teamState(db, gameId, participantId) {
  const team = await myTeam(db, gameId, participantId)
  const { rows: sent } = await db.query(
    `SELECT ti.id, ti.invitee_email, ti.status, ti.created_at,
            TRIM(p.first_name || ' ' || p.last_name) AS invitee_name
     FROM team_invitations ti LEFT JOIN participants p ON p.id = ti.invitee_id
     WHERE ti.game_id = $1 AND ti.inviter_id = $2 AND ti.status = 'pending'`,
    [gameId, participantId]
  )
  const { rows: received } = await db.query(
    `SELECT ti.id, ti.status, ti.created_at,
            TRIM(p.first_name || ' ' || p.last_name) AS inviter_name, p.email AS inviter_email
     FROM team_invitations ti JOIN participants p ON p.id = ti.inviter_id
     WHERE ti.game_id = $1 AND ti.status = 'pending' AND (ti.invitee_id = $2 OR ti.invitee_email = (SELECT email FROM participants WHERE id = $2))`,
    [gameId, participantId]
  )
  // participants disponibles : inscrits au jeu, sans équipe, sans invitation en cours avec moi, et pas moi
  const { rows: available } = await db.query(
    `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name
     FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id
     JOIN participants p ON p.id = r.participant_id
     WHERE rg.game_id = $1 AND NOT rg.forfeited AND p.id != $2
       AND NOT EXISTS (SELECT 1 FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.game_id = $1 AND tm.participant_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM team_invitations ti WHERE ti.game_id = $1 AND ti.status = 'pending'
                       AND ((ti.inviter_id = $2 AND ti.invitee_id = p.id) OR (ti.inviter_id = p.id AND ti.invitee_id = $2)))
     ORDER BY p.last_name, p.first_name`,
    [gameId, participantId]
  )
  return { team, sent, received, available }
}
