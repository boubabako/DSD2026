import { pool } from '../db.js'
import { HttpError } from '../utils/helpers.js'
import { randomInt } from 'node:crypto'

// mélange impartial (Fisher-Yates crypto) pour l'appariement aléatoire des solos
function secureShuffle(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// un participant est-il inscrit (non forfait) à un jeu ?
async function playsGame(db, gameId, participantId) {
  const { rows } = await db.query(
    `SELECT 1 FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id
     WHERE rg.game_id = $1 AND r.participant_id = $2 AND NOT rg.forfeited LIMIT 1`,
    [gameId, participantId]
  )
  return !!rows[0]
}

// ---------------------------------------------------------------------------
// Appariement automatique des duos après la date limite des inscriptions
// 1. invitations internes en attente (les deux inscrits au jeu) → duo automatique
// 2. invitations vers externes / non inscrits au jeu → annulées
// 3. solos restants → duos aléatoires ; l'éventuel restant (impair) est exclu
// notify(event) reçoit { kind: 'auto'|'random'|'excluded', members|participant, gameName }
// ---------------------------------------------------------------------------
export async function autoPairDuoGames(db, notify = async () => {}) {
  const report = []
  const { rows: games } = await db.query("SELECT id, name FROM games WHERE game_mode = 'duo' AND active")
  for (const game of games) {
    const rep = { gameId: game.id, gameName: game.name, autoAccepted: [], cancelledInvitations: 0, randomPairs: [], excluded: null }

    // 1. auto-acceptation des invitations internes en attente, dans l'ordre d'envoi
    const { rows: pendings } = await db.query(
      `SELECT id, inviter_id, invitee_id FROM team_invitations
       WHERE game_id = $1 AND status = 'pending' AND invitee_id IS NOT NULL ORDER BY created_at`,
      [game.id]
    )
    for (const inv of pendings) {
      // l'invitation a pu être annulée en cascade par un duo formé juste avant
      const { rows: [still] } = await db.query("SELECT 1 FROM team_invitations WHERE id = $1 AND status = 'pending'", [inv.id])
      if (!still) continue
      // les deux doivent être inscrits au jeu et sans équipe — sinon l'invitation tombe à l'étape 2
      if (!(await playsGame(db, game.id, inv.inviter_id)) || !(await playsGame(db, game.id, inv.invitee_id))) continue
      if ((await myTeam(db, game.id, inv.inviter_id)) || (await myTeam(db, game.id, inv.invitee_id))) continue
      const team = await formDuoTeam(db, game.id, inv.inviter_id, inv.invitee_id)
      rep.autoAccepted.push(team.members.map((m) => ({ id: m.id, name: m.name })))
      await notify({ kind: 'auto', members: team.members, gameName: game.name })
    }

    // 2. toutes les invitations encore en attente visent des externes ou des non-inscrits : ignorées
    const { rowCount: cancelled } = await db.query(
      "UPDATE team_invitations SET status = 'cancelled', responded_at = NOW() WHERE game_id = $1 AND status = 'pending'",
      [game.id]
    )
    rep.cancelledInvitations = cancelled

    // 3. solos restants : duos aléatoires, le restant impair est exclu de la compétition
    const { rows: solos } = await db.query(
      `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.first_name, p.email
       FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id
       JOIN participants p ON p.id = r.participant_id
       WHERE rg.game_id = $1 AND NOT rg.forfeited
         AND NOT EXISTS (SELECT 1 FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.game_id = $1 AND tm.participant_id = p.id)
       ORDER BY p.id`,
      [game.id]
    )
    const shuffled = secureShuffle(solos)
    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      const team = await formDuoTeam(db, game.id, shuffled[i].id, shuffled[i + 1].id)
      rep.randomPairs.push(team.members.map((m) => ({ id: m.id, name: m.name })))
      await notify({ kind: 'random', members: team.members, gameName: game.name })
    }
    if (shuffled.length % 2 === 1) {
      rep.excluded = shuffled[shuffled.length - 1]
      await notify({ kind: 'excluded', participant: rep.excluded, gameName: game.name })
    }
    report.push(rep)
  }
  return report
}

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
