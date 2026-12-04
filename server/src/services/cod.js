import { pool } from '../db.js'
import { HttpError } from '../utils/helpers.js'

// Calcule le nombre d'hôtes : équipes de 3 à 5, division exacte préférée, puis maximum d'hôtes.
// 12 → 4 hôtes (équipes de 3) · 16 → 4 hôtes (équipes de 4) · 20 → 5 hôtes (équipes de 4)
export function computeHosts(n) {
  if (n < 6) throw new HttpError(400, 'Au moins 6 participants sont nécessaires pour le dispatching Call of Duty')
  let best = null
  for (let h = Math.floor(n / 3); h >= 2; h--) {
    const size = n / h
    if (size < 3 || size > 5) continue
    const exact = n % h === 0
    if (!best || (exact && !best.exact) || (exact === best.exact && h > best.hosts)) {
      best = { hosts: h, size, exact }
    }
  }
  if (!best) {
    const h = Math.max(2, Math.ceil(n / 5))
    best = { hosts: h, size: n / h, exact: n % h === 0 }
  }
  return best
}

export async function getDraft(db, gameId) {
  const { rows: [draft] } = await db.query('SELECT * FROM cod_drafts WHERE game_id = $1 ORDER BY id DESC LIMIT 1', [gameId])
  if (!draft) return null
  const { rows: picks } = await db.query(
    `SELECT p.id, p.host_id, p.picked_id, p.pick_order,
            TRIM(h.first_name || ' ' || h.last_name) AS host_name,
            TRIM(pp.first_name || ' ' || pp.last_name) AS picked_name
     FROM cod_draft_picks p
     JOIN participants h ON h.id = p.host_id
     JOIN participants pp ON pp.id = p.picked_id
     WHERE p.draft_id = $1 ORDER BY p.pick_order`,
    [draft.id]
  )
  const { rows: people } = await db.query(
    `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name FROM participants p WHERE p.id = ANY($1)`,
    [draft.ranking.length ? draft.ranking : [0]]
  )
  const byId = Object.fromEntries(people.map((p) => [p.id, p.name]))
  const ranking = draft.ranking.map((id, i) => ({ id, name: byId[id] || `#${id}`, rank: i + 1 }))
  const hosts = draft.hosts.map((id, i) => ({ id, name: byId[id] || `#${id}`, rank: i + 1 }))
  const totalPicks = draft.ranking.length - draft.hosts.length
  const currentHost = draft.status === 'drafting' && draft.current_turn < totalPicks
    ? draft.hosts[draft.current_turn % draft.hosts.length]
    : null
  const pickedIds = picks.map((p) => p.picked_id)
  const available = ranking.filter((r) => !draft.hosts.includes(r.id) && !pickedIds.includes(r.id))
  return { ...draft, picks, ranking, hosts, available, totalPicks, currentHost, currentHostName: currentHost ? byId[currentHost] : null }
}

// l'admin saisit le classement de la partie de dispatching (du 1er au dernier)
export async function setRanking(db, game, ranking, hostsCount = null) {
  const unique = [...new Set(ranking.map(Number))]
  if (unique.length !== ranking.length) throw new HttpError(400, 'Le classement contient des doublons')
  const { rows: registered } = await db.query(
    `SELECT r.participant_id AS id FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id WHERE rg.game_id = $1 AND NOT rg.forfeited`,
    [game.id]
  )
  const regIds = new Set(registered.map((r) => r.id))
  const invalid = unique.filter((id) => !regIds.has(id))
  if (invalid.length) throw new HttpError(400, 'Certains participants du classement ne sont pas inscrits à cette discipline')
  const missing = registered.filter((r) => !unique.includes(r.id))
  // les inscrits absents du classement sont ajoutés à la fin (déclassés)
  const full = [...unique, ...missing.map((m) => m.id)]
  const calc = computeHosts(full.length)
  const hCount = hostsCount ? Math.min(Math.max(2, hostsCount), Math.floor(full.length / 3)) : calc.hosts
  const hosts = full.slice(0, hCount)
  await db.query('DELETE FROM cod_draft_picks WHERE draft_id IN (SELECT id FROM cod_drafts WHERE game_id = $1)', [game.id])
  await db.query('DELETE FROM cod_drafts WHERE game_id = $1', [game.id])
  const { rows: [draft] } = await db.query(
    `INSERT INTO cod_drafts(game_id, status, ranking, hosts) VALUES ($1, 'ranking', $2, $3) RETURNING id`,
    [game.id, JSON.stringify(full), JSON.stringify(hosts)]
  )
  return { draft_id: draft.id, participants: full.length, hosts: hosts.length, team_size: Math.ceil(full.length / hosts.length) }
}

export async function startDraft(db, game) {
  const draft = await getDraft(db, game.id)
  if (!draft) throw new HttpError(404, 'Saisissez d’abord le classement du dispatching')
  if (draft.status !== 'ranking') throw new HttpError(409, 'La draft a déjà commencé')
  await db.query("UPDATE cod_drafts SET status = 'drafting', current_turn = 0, updated_at = NOW() WHERE id = $1", [draft.id])
  return getDraft(db, game.id)
}

// un hôte choisit un coéquipier — uniquement à son tour
export async function draftPick(db, game, hostId, pickedId) {
  const draft = await getDraft(db, game.id)
  if (!draft || draft.status !== 'drafting') throw new HttpError(409, 'Aucune draft en cours')
  if (draft.currentHost !== hostId) throw new HttpError(403, 'Ce n’est pas à vous de choisir')
  if (!draft.available.some((a) => a.id === pickedId)) throw new HttpError(400, 'Ce participant n’est pas disponible')
  await db.query(
    'INSERT INTO cod_draft_picks(draft_id, host_id, picked_id, pick_order) VALUES ($1, $2, $3, $4)',
    [draft.id, hostId, pickedId, draft.current_turn]
  )
  const nextTurn = draft.current_turn + 1
  const done = nextTurn >= draft.totalPicks
  await db.query('UPDATE cod_drafts SET current_turn = $1, status = $2, updated_at = NOW() WHERE id = $3',
    [nextTurn, done ? 'done' : 'drafting', draft.id])
  if (done) await formTeams(db, game, draft.id)
  return { done, state: await getDraft(db, game.id) }
}

// formation des équipes à la fin de la draft
async function formTeams(db, game, draftId) {
  const draft = await getDraft(db, game.id)
  for (const hostEntry of draft.hosts) {
    const hostId = hostEntry.id ?? hostEntry // getDraft renvoie des objets {id, name, rank}
    const members = draft.picks.filter((p) => p.host_id === hostId).map((p) => p.picked_id)
    const { rows: [h] } = await db.query('SELECT first_name, last_name FROM participants WHERE id = $1', [hostId])
    const { rows: [team] } = await db.query(
      'INSERT INTO teams(game_id, name, captain_id) VALUES ($1, $2, $3) RETURNING id',
      [game.id, `Équipe ${h.first_name}`, hostId]
    )
    await db.query('INSERT INTO team_members(team_id, participant_id, role) VALUES ($1, $2, $3)', [team.id, hostId, 'host'])
    for (const mid of members) {
      await db.query('INSERT INTO team_members(team_id, participant_id, role) VALUES ($1, $2, $3)', [team.id, mid, 'member'])
    }
  }
}
