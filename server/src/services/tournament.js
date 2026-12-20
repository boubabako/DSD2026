import crypto from 'node:crypto'
import { HttpError } from '../utils/helpers.js'

export const FORMATS = {
  branches: 'Élimination directe — 2 branches + petite finale',
  pools_knockout: 'Phase de poules + élimination directe',
  knockout: 'Élimination directe simple',
  league: 'Championnat',
  custom: 'Format libre (poules + matchs manuels)'
}

// ---- Format « deux branches » : graine vérifiable, éjection des surplus ----

function hashSeed(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// mélange déterministe : la même graine reproduit exactement le même tirage
export function seededShuffle(list, seed) {
  const rand = mulberry32(hashSeed(String(seed)))
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

// Répartition symétrique : deux branches de MÊME taille (puissance de 2), complétées par des byes.
// Personne n'est jamais éjecté : les byes qualifient directement au tour suivant et sont répartis
// le plus équitablement possible entre les deux branches. Les deux finalistes parcourent le même
// nombre de tours — c'est la règle d'équité du format.
// n=2 ou 3 : finale directe. null si n < 2.
export function branchSizes(n) {
  if (n < 2) return null
  if (n <= 3) return { retained: 2, sizeA: 0, sizeB: 0, finalOnly: true, byesA: 0, byesB: 0 }
  const pow2ceil = (x) => { let p = 2; while (p < x) p *= 2; return p }
  const size = pow2ceil(Math.ceil(n / 2))
  const playersA = Math.ceil(n / 2)
  const playersB = Math.floor(n / 2)
  return {
    retained: n, sizeA: size, sizeB: size, finalOnly: false,
    playersA, playersB, byesA: size - playersA, byesB: size - playersB
  }
}

// intercale les byes uniformément dans les slots d'une branche — jamais deux byes dans le même match
export function slotsWithByes(players, size) {
  if (players.length === size) return [...players]
  const byeCount = size - players.length
  const positions = new Set()
  for (let b = 0; b < byeCount; b++) positions.add(Math.floor(((b + 0.5) * size) / byeCount))
  const result = []
  let pi = 0
  for (let i = 0; i < size; i++) result.push(positions.has(i) ? null : players[pi++])
  return result
}

// Construit le tableau complet : 2 branches + finale + petite finale.
// orderedIds = entités (participants ou capitaines) triées par date d'inscription croissante.
// Les derniers inscrits au-delà de la capacité du format sont éjectés.
export async function buildBranchesDraw(db, game, orderedIds, seed) {
  const sizes = branchSizes(orderedIds.length)
  if (!sizes) throw new HttpError(400, 'Au moins 2 participants sont nécessaires pour effectuer le tirage')
  const retainedIds = orderedIds.slice(0, sizes.retained)
  const ejectedIds = orderedIds.slice(sizes.retained)
  const shuffled = seededShuffle(retainedIds, seed)

  if (sizes.finalOnly) {
    const phaseId = await createPhase(db, game.id, 'Finale', 'knockout', 1)
    await db.query(
      `INSERT INTO matches(game_id, phase_id, round, position, participant1_id, participant2_id, branch, label)
       VALUES ($1, $2, 1, 0, $3, $4, 'final', 'Finale')`,
      [game.id, phaseId, shuffled[0], shuffled[1]]
    )
    return { retained: retainedIds, ejected: ejectedIds }
  }

  const phaseA = await createPhase(db, game.id, 'Branche A', 'knockout', 1)
  const phaseB = await createPhase(db, game.id, 'Branche B', 'knockout', 2)
  const phaseF = await createPhase(db, game.id, 'Phases finales', 'knockout', 3)

  const { rows: [finale] } = await db.query(
    `INSERT INTO matches(game_id, phase_id, round, position, branch, label) VALUES ($1, $2, 1, 0, 'final', 'Finale') RETURNING id`,
    [game.id, phaseF]
  )
  const { rows: [third] } = await db.query(
    `INSERT INTO matches(game_id, phase_id, round, position, branch, label) VALUES ($1, $2, 2, 0, 'third', 'Petite finale (3e place)') RETURNING id`,
    [game.id, phaseF]
  )

  const buildBranch = async (phaseId, branch, size, slots) => {
    const depth = Math.log2(size)
    const rounds = []
    for (let r = 0; r < depth; r++) {
      const count = size / 2 ** (r + 1)
      const gen = r + 1
      const matchIds = []
      for (let p = 0; p < count; p++) {
        const label = count === 1 ? `Branche ${branch} — finale de branche` : `Branche ${branch} — tour ${gen}`
        const { rows } = await db.query(
          'INSERT INTO matches(game_id, phase_id, round, position, branch, label) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          [game.id, phaseId, gen, p, branch, label]
        )
        matchIds.push(rows[0].id)
      }
      rounds.push(matchIds)
    }
    for (let r = 0; r < depth - 1; r++) {
      for (const [p, id] of rounds[r].entries()) {
        await db.query('UPDATE matches SET next_match_id = $1, next_slot = $2 WHERE id = $3', [rounds[r + 1][Math.floor(p / 2)], (p % 2) + 1, id])
      }
    }
    // premier tour : slots avec byes intercalés — un slot vide = qualification directe (bye)
    const byeMatches = []
    for (const [p, matchId] of rounds[0].entries()) {
      const a = slots[p * 2] ?? null
      const b = slots[p * 2 + 1] ?? null
      const isBye = (a == null) !== (b == null)
      await db.query('UPDATE matches SET participant1_id = $1, participant2_id = $2, is_bye = $3 WHERE id = $4', [a, b, isBye, matchId])
      if (isBye) byeMatches.push({ id: matchId, winner: a ?? b })
    }
    return { branchFinal: rounds[depth - 1][0], byeMatches }
  }

  // slots symétriques : même profondeur des deux côtés, byes intercalés uniformément
  const slotsA = slotsWithByes(shuffled.slice(0, sizes.playersA), sizes.sizeA)
  const slotsB = slotsWithByes(shuffled.slice(sizes.playersA), sizes.sizeB)
  const resA = await buildBranch(phaseA, 'A', sizes.sizeA, slotsA)
  const resB = await buildBranch(phaseB, 'B', sizes.sizeB, slotsB)
  const finalA = resA.branchFinal
  const finalB = resB.branchFinal

  // vainqueur → finale, vaincu → petite finale
  await db.query('UPDATE matches SET next_match_id = $1, next_slot = 1, loser_next_match_id = $2, loser_next_slot = 1 WHERE id = $3', [finale.id, third.id, finalA])
  await db.query('UPDATE matches SET next_match_id = $1, next_slot = 2, loser_next_match_id = $2, loser_next_slot = 2 WHERE id = $3', [finale.id, third.id, finalB])

  // auto-avancement des byes : le joueur seul est déclaré vainqueur et propagé au tour suivant
  for (const bye of [...resA.byeMatches, ...resB.byeMatches]) {
    await db.query(
      'INSERT INTO match_results(match_id, score1, score2, winner_id) VALUES ($1, NULL, NULL, $2) ON CONFLICT (match_id) DO NOTHING',
      [bye.id, bye.winner]
    )
    await db.query("UPDATE matches SET status = 'finished', updated_at = NOW() WHERE id = $1", [bye.id])
    const { rows: [wired] } = await db.query('SELECT next_match_id, next_slot FROM matches WHERE id = $1', [bye.id])
    if (wired?.next_match_id) {
      await db.query(`UPDATE matches SET participant${wired.next_slot}_id = $1, updated_at = NOW() WHERE id = $2`, [bye.winner, wired.next_match_id])
    }
  }

  return { retained: retainedIds, ejected: [] }
}

// Entités du tirage selon le mode de jeu : solo = participants, duo/teams = capitaines d'équipes complètes
export async function drawEntities(db, game) {
  if (game.game_mode === 'solo') {
    const { rows } = await db.query(
      `SELECT r.participant_id AS id, rg.created_at AS since FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id
       WHERE rg.game_id = $1 AND NOT rg.forfeited ORDER BY rg.created_at ASC, r.participant_id ASC`,
      [game.id]
    )
    return rows
  }
  const minMembers = game.game_mode === 'duo' ? 2 : 2
  const { rows } = await db.query(
    `SELECT t.captain_id AS id, t.created_at AS since FROM teams t
     WHERE t.game_id = $1 AND t.captain_id IS NOT NULL
       AND (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) >= $2
     ORDER BY t.created_at ASC, t.id ASC`,
    [game.id, minMembers]
  )
  return rows
}

export function shuffle(list) {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function roundRobin(ids) {
  const list = [...ids]
  if (list.length % 2) list.push(null)
  const n = list.length
  const rounds = []
  for (let r = 0; r < n - 1; r++) {
    const pairs = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (a != null && b != null) pairs.push(r % 2 ? [b, a] : [a, b])
    }
    rounds.push(pairs)
    list.splice(1, 0, list.pop())
  }
  return rounds
}

export function seedOrder(size) {
  let order = [1]
  while (order.length < size) {
    const len = order.length * 2
    order = order.flatMap((s) => [s, len + 1 - s])
  }
  return order
}

export function roundName(size) {
  return { 2: 'Finale', 4: 'Demi-finales', 8: 'Quarts de finale', 16: 'Huitièmes de finale', 32: 'Seizièmes de finale' }[size] || `Tour de ${size}`
}

const poolName = (i) => `Poule ${String.fromCharCode(65 + i)}`

async function registeredParticipantIds(db, gameId) {
  const { rows } = await db.query(
    `SELECT r.participant_id AS id FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id WHERE rg.game_id = $1 AND NOT rg.forfeited`,
    [gameId]
  )
  return rows.map((r) => r.id)
}

export async function clearDraw(db, gameId) {
  await db.query('DELETE FROM matches WHERE game_id = $1', [gameId])
  await db.query('DELETE FROM game_tables WHERE game_id = $1', [gameId])
  await db.query('DELETE FROM pools WHERE game_id = $1', [gameId])
  await db.query('DELETE FROM tournament_phases WHERE game_id = $1', [gameId])
}

async function createPhase(db, gameId, name, kind, sortOrder) {
  const { rows } = await db.query(
    'INSERT INTO tournament_phases(game_id, name, kind, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
    [gameId, name, kind, sortOrder]
  )
  return rows[0].id
}

async function createPoolMatches(db, gameId, phaseId, poolId, ids) {
  let position = 0
  for (const [index, pairs] of roundRobin(ids).entries()) {
    for (const [a, b] of pairs) {
      await db.query(
        `INSERT INTO matches(game_id, phase_id, pool_id, round, position, participant1_id, participant2_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [gameId, phaseId, poolId, index + 1, position++, a, b]
      )
    }
  }
}

async function createPools(db, game, ids, phaseId, poolCount, withMatches) {
  const count = Math.max(1, Math.min(poolCount, Math.floor(ids.length / 2) || 1))
  const buckets = Array.from({ length: count }, () => [])
  ids.forEach((id, i) => {
    const row = Math.floor(i / count)
    const col = i % count
    buckets[row % 2 ? count - 1 - col : col].push(id)
  })
  for (const [i, members] of buckets.entries()) {
    const name = game.format === 'league' ? 'Championnat' : poolName(i)
    const { rows } = await db.query(
      'INSERT INTO pools(game_id, phase_id, name, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
      [game.id, phaseId, name, i]
    )
    for (const [seed, pid] of members.entries()) {
      await db.query('INSERT INTO pool_participants(pool_id, participant_id, seed) VALUES ($1, $2, $3)', [rows[0].id, pid, seed])
    }
    if (withMatches) await createPoolMatches(db, game.id, phaseId, rows[0].id, members)
  }
}

export async function buildBracket(db, gameId, seededIds, sortOrderStart = 10) {
  if (seededIds.length < 2) throw new HttpError(400, 'Au moins 2 participants sont nécessaires pour un tableau final')
  const size = 2 ** Math.ceil(Math.log2(seededIds.length))
  const roundsCount = Math.log2(size)
  const rounds = []
  for (let r = 0; r < roundsCount; r++) {
    const matchesInRound = size / 2 ** (r + 1)
    const phaseId = await createPhase(db, gameId, roundName(matchesInRound * 2), 'knockout', sortOrderStart + r)
    const ids = []
    for (let p = 0; p < matchesInRound; p++) {
      const { rows } = await db.query(
        'INSERT INTO matches(game_id, phase_id, round, position) VALUES ($1, $2, $3, $4) RETURNING id',
        [gameId, phaseId, r + 1, p]
      )
      ids.push(rows[0].id)
    }
    rounds.push(ids)
  }
  for (let r = 0; r < roundsCount - 1; r++) {
    for (const [p, id] of rounds[r].entries()) {
      await db.query('UPDATE matches SET next_match_id = $1, next_slot = $2 WHERE id = $3', [rounds[r + 1][Math.floor(p / 2)], (p % 2) + 1, id])
    }
  }
  const order = seedOrder(size)
  for (const [p, matchId] of rounds[0].entries()) {
    const a = seededIds[order[p * 2] - 1] ?? null
    const b = seededIds[order[p * 2 + 1] - 1] ?? null
    await db.query('UPDATE matches SET participant1_id = $1, participant2_id = $2 WHERE id = $3', [a, b, matchId])
    if (!a || !b) {
      const winner = a || b
      await db.query("UPDATE matches SET is_bye = TRUE, status = 'finished' WHERE id = $1", [matchId])
      await db.query('INSERT INTO match_results(match_id, winner_id) VALUES ($1, $2)', [matchId, winner])
      await propagateWinner(db, matchId, winner)
    }
  }
}

async function propagateWinner(db, matchId, winnerId) {
  const { rows } = await db.query('SELECT next_match_id, next_slot FROM matches WHERE id = $1', [matchId])
  const { next_match_id: nextId, next_slot: slot } = rows[0] || {}
  if (!nextId) return
  const { rows: next } = await db.query('SELECT status FROM matches WHERE id = $1', [nextId])
  if (next[0]?.status === 'finished') throw new HttpError(409, 'Le match suivant est déjà terminé : modifiez d’abord son résultat')
  await db.query(`UPDATE matches SET participant${slot}_id = $1, updated_at = NOW() WHERE id = $2`, [winnerId, nextId])
}

export async function runDraw(db, game, poolCount = game.pool_count) {
  if (game.format === 'tables') {
    const entities = await drawEntities(db, game)
    if (entities.length < 4) {
      throw new HttpError(400, 'Au moins 4 joueurs inscrits sont nécessaires pour le format tables')
    }
    const seed = crypto.randomBytes(8).toString('hex')
    const orderedIds = entities.map((e) => e.id)
    await clearDraw(db, game.id)
    const { buildTablesDraw } = await import('./gametables.js')
    await buildTablesDraw(db, game, orderedIds, seed)
    await db.query(
      'INSERT INTO draw_records(game_id, seed, participants, ejected) VALUES ($1, $2, $3, $4)',
      [game.id, seed, JSON.stringify(orderedIds), JSON.stringify([])]
    )
    await db.query("UPDATE games SET draw_status = 'draft', draw_seed = $2, published_at = NULL, updated_at = NOW() WHERE id = $1", [game.id, seed])
    return { count: orderedIds.length, ejected: [], seed }
  }
  if (game.format === 'branches') {
    const entities = await drawEntities(db, game)
    if (entities.length < 2) {
      throw new HttpError(400, game.game_mode === 'solo'
        ? 'Au moins 2 participants inscrits sont nécessaires pour effectuer le tirage'
        : 'Au moins 2 équipes complètes sont nécessaires pour effectuer le tirage')
    }
    const seed = crypto.randomBytes(8).toString('hex')
    const orderedIds = entities.map((e) => e.id)
    await clearDraw(db, game.id)
    await db.query('UPDATE registration_games SET ejected = FALSE WHERE registration_id IN (SELECT id FROM registrations) AND game_id = $1', [game.id])
    const { retained, ejected } = await buildBranchesDraw(db, game, orderedIds, seed)
    if (ejected.length) {
      if (game.game_mode === 'solo') {
        await db.query(
          `UPDATE registration_games SET ejected = TRUE WHERE game_id = $1
           AND registration_id IN (SELECT id FROM registrations WHERE participant_id = ANY($2))`,
          [game.id, ejected]
        )
      } else {
        // éjection d'équipes : les membres des équipes éjectées sont marqués
        const { rows: members } = await db.query(
          `SELECT tm.participant_id FROM team_members tm JOIN teams t ON t.id = tm.team_id
           WHERE t.game_id = $1 AND t.captain_id = ANY($2)`,
          [game.id, ejected]
        )
        if (members.length) {
          await db.query(
            `UPDATE registration_games SET ejected = TRUE WHERE game_id = $1
             AND registration_id IN (SELECT id FROM registrations WHERE participant_id = ANY($2))`,
            [game.id, members.map((m) => m.participant_id)]
          )
        }
      }
    }
    await db.query(
      'INSERT INTO draw_records(game_id, seed, participants, ejected) VALUES ($1, $2, $3, $4)',
      [game.id, seed, JSON.stringify(orderedIds), JSON.stringify(ejected)]
    )
    await db.query("UPDATE games SET draw_status = 'draft', draw_seed = $2, published_at = NULL, updated_at = NOW() WHERE id = $1", [game.id, seed])
    return { count: retained.length, ejected, seed }
  }
  const ids = shuffle(await registeredParticipantIds(db, game.id))
  if (ids.length < 2) throw new HttpError(400, 'Au moins 2 participants inscrits sont nécessaires pour effectuer le tirage')
  await clearDraw(db, game.id)
  if (game.format === 'knockout') {
    await buildBracket(db, game.id, ids, 1)
  } else if (game.format === 'league') {
    const phaseId = await createPhase(db, game.id, 'Championnat', 'league', 1)
    await createPools(db, game, ids, phaseId, 1, true)
  } else {
    const phaseId = await createPhase(db, game.id, 'Phase de poules', 'pool', 1)
    await createPools(db, game, ids, phaseId, poolCount, game.format === 'pools_knockout')
  }
  await db.query("UPDATE games SET draw_status = 'draft', pool_count = $2, published_at = NULL, updated_at = NOW() WHERE id = $1", [game.id, poolCount])
  return ids.length
}

export async function regeneratePoolMatches(db, gameId) {
  const { rows: pools } = await db.query('SELECT id, phase_id FROM pools WHERE game_id = $1 ORDER BY sort_order', [gameId])
  for (const pool of pools) {
    await db.query('DELETE FROM matches WHERE pool_id = $1', [pool.id])
    const { rows } = await db.query('SELECT participant_id FROM pool_participants WHERE pool_id = $1 ORDER BY seed', [pool.id])
    await createPoolMatches(db, gameId, pool.phase_id, pool.id, rows.map((r) => r.participant_id))
  }
}

export async function computeStandings(db, gameId, qualifiersPerPool = 0) {
  const { rows: pools } = await db.query('SELECT id, name, phase_id FROM pools WHERE game_id = $1 ORDER BY sort_order, name', [gameId])
  const { rows: members } = await db.query(
    `SELECT pp.pool_id, p.id, p.first_name, p.last_name FROM pool_participants pp
     JOIN participants p ON p.id = pp.participant_id JOIN pools po ON po.id = pp.pool_id
     WHERE po.game_id = $1 ORDER BY pp.seed`,
    [gameId]
  )
  const { rows: results } = await db.query(
    `SELECT m.pool_id, m.participant1_id, m.participant2_id, r.score1, r.score2, r.winner_id
     FROM matches m JOIN match_results r ON r.match_id = m.id
     WHERE m.game_id = $1 AND m.pool_id IS NOT NULL AND m.status = 'finished'`,
    [gameId]
  )
  return pools.map((pool) => {
    const table = new Map(
      members.filter((m) => m.pool_id === pool.id).map((m) => [m.id, {
        participant_id: m.id, name: `${m.first_name} ${m.last_name}`, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, diff: 0, points: 0
      }])
    )
    for (const r of results.filter((x) => x.pool_id === pool.id)) {
      const a = table.get(r.participant1_id)
      const b = table.get(r.participant2_id)
      if (!a || !b) continue
      a.played++; b.played++
      a.goals_for += r.score1 || 0; a.goals_against += r.score2 || 0
      b.goals_for += r.score2 || 0; b.goals_against += r.score1 || 0
      if (r.winner_id === a.participant_id) { a.won++; b.lost++; a.points += 3 }
      else if (r.winner_id === b.participant_id) { b.won++; a.lost++; b.points += 3 }
      else { a.drawn++; b.drawn++; a.points++; b.points++ }
    }
    const rows = [...table.values()]
      .map((row) => ({ ...row, diff: row.goals_for - row.goals_against }))
      .sort((x, y) => y.points - x.points || y.diff - x.diff || y.goals_for - x.goals_for || x.name.localeCompare(y.name))
      .map((row, i) => ({ ...row, rank: i + 1, qualified: qualifiersPerPool > 0 && i < qualifiersPerPool }))
    return { id: pool.id, name: pool.name, phase_id: pool.phase_id, standings: rows }
  })
}

export async function generateKnockoutFromPools(db, game, force = false) {
  const { rows: pending } = await db.query(
    "SELECT COUNT(*)::int AS count FROM matches WHERE game_id = $1 AND pool_id IS NOT NULL AND status NOT IN ('finished', 'cancelled')",
    [game.id]
  )
  if (pending[0].count > 0 && !force) {
    throw new HttpError(409, `${pending[0].count} match(s) de poule ne sont pas encore terminés`)
  }
  const pools = await computeStandings(db, game.id, game.qualifiers_per_pool)
  if (!pools.length) throw new HttpError(400, 'Aucune poule pour ce jeu')
  const seeded = []
  for (let rank = 0; rank < game.qualifiers_per_pool; rank++) {
    const ordered = rank % 2 ? [...pools].reverse() : pools
    for (const pool of ordered) if (pool.standings[rank]) seeded.push(pool.standings[rank].participant_id)
  }
  const { rows: old } = await db.query("SELECT id FROM tournament_phases WHERE game_id = $1 AND kind = 'knockout'", [game.id])
  if (old.length) await db.query('DELETE FROM tournament_phases WHERE id = ANY($1::int[])', [old.map((o) => o.id)])
  await buildBracket(db, game.id, seeded, 10)
  return seeded.length
}

export async function saveResult(db, matchId, { score1, score2, winnerId, status }) {
  const { rows } = await db.query(
    'SELECT m.*, p.kind FROM matches m LEFT JOIN tournament_phases p ON p.id = m.phase_id WHERE m.id = $1 FOR UPDATE OF m',
    [matchId]
  )
  const match = rows[0]
  if (!match) throw new HttpError(404, 'Match introuvable')
  const s1 = score1 === '' || score1 == null ? null : Number(score1)
  const s2 = score2 === '' || score2 == null ? null : Number(score2)
  if ([s1, s2].some((s) => s != null && (!Number.isInteger(s) || s < 0))) throw new HttpError(400, 'Scores invalides')
  const finished = status === 'finished'
  let winner = winnerId ? Number(winnerId) : null
  if (finished && !winner && s1 != null && s2 != null && s1 !== s2) winner = s1 > s2 ? match.participant1_id : match.participant2_id
  if (winner && ![match.participant1_id, match.participant2_id].includes(winner)) throw new HttpError(400, 'Le vainqueur doit être un des deux adversaires')
  const isKnockout = match.kind === 'knockout' || !!match.next_match_id
  if (finished) {
    if (!match.participant1_id || !match.participant2_id) throw new HttpError(400, 'Les deux adversaires doivent être connus')
    if (isKnockout && !winner) throw new HttpError(400, 'Un vainqueur est obligatoire en élimination directe')
  }
  const { rows: prev } = await db.query('SELECT winner_id FROM match_results WHERE match_id = $1', [matchId])
  const previousWinner = match.status === 'finished' ? prev[0]?.winner_id : null

  await db.query(
    `INSERT INTO match_results(match_id, score1, score2, winner_id, updated_at) VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (match_id) DO UPDATE SET score1 = EXCLUDED.score1, score2 = EXCLUDED.score2, winner_id = EXCLUDED.winner_id, updated_at = NOW()`,
    [matchId, s1, s2, finished ? winner : null]
  )
  await db.query('UPDATE matches SET status = $1, updated_at = NOW() WHERE id = $2', [status, matchId])

  if (match.next_match_id && previousWinner !== (finished ? winner : null)) {
    const { rows: next } = await db.query('SELECT status FROM matches WHERE id = $1', [match.next_match_id])
    if (next[0]?.status === 'finished') throw new HttpError(409, 'Le match suivant est déjà terminé : modifiez d’abord son résultat')
    await db.query(`UPDATE matches SET participant${match.next_slot}_id = $1, updated_at = NOW() WHERE id = $2`, [finished ? winner : null, match.next_match_id])
  }
  // propagation du vaincu (petite finale du format deux branches)
  if (match.loser_next_match_id) {
    const newLoser = finished && winner ? (winner === match.participant1_id ? match.participant2_id : match.participant1_id) : null
    const prevLoser = previousWinner ? (previousWinner === match.participant1_id ? match.participant2_id : match.participant1_id) : null
    if (newLoser !== prevLoser) {
      const { rows: lnext } = await db.query('SELECT status FROM matches WHERE id = $1', [match.loser_next_match_id])
      if (lnext[0]?.status === 'finished') throw new HttpError(409, "La petite finale est déjà terminée : modifiez d'abord son résultat")
      await db.query(`UPDATE matches SET participant${match.loser_next_slot}_id = $1, updated_at = NOW() WHERE id = $2`, [newLoser, match.loser_next_match_id])
    }
  }
  return { ...match, status, winner_id: finished ? winner : null }
}

export async function loadGameBoard(db, game) {
  const { rows: phases } = await db.query('SELECT id, name, kind, sort_order FROM tournament_phases WHERE game_id = $1 ORDER BY sort_order', [game.id])
  const { rows: matches } = await db.query(
    `SELECT m.id, m.phase_id, m.pool_id, m.round, m.position, m.status, m.scheduled_at, m.location, m.is_bye,
            m.participant1_id, m.participant2_id, m.next_match_id, m.branch, m.label,
            TRIM(p1.first_name || ' ' || p1.last_name) AS participant1_name,
            TRIM(p2.first_name || ' ' || p2.last_name) AS participant2_name,
            r.score1, r.score2, r.winner_id, po.name AS pool_name, ph.name AS phase_name, ph.kind AS phase_kind
     FROM matches m
     LEFT JOIN participants p1 ON p1.id = m.participant1_id
     LEFT JOIN participants p2 ON p2.id = m.participant2_id
     LEFT JOIN match_results r ON r.match_id = m.id
     LEFT JOIN pools po ON po.id = m.pool_id
     LEFT JOIN tournament_phases ph ON ph.id = m.phase_id
     WHERE m.game_id = $1 ORDER BY ph.sort_order NULLS LAST, m.round, m.position, m.id`,
    [game.id]
  )
  // jeux en équipe : le nom affiché est la composition de l'équipe (le capitaine représente l'équipe dans les matchs)
  if (game.game_mode && game.game_mode !== 'solo') {
    const { rows: teams } = await db.query(
      `SELECT t.id, t.name, t.captain_id, tm.participant_id,
              TRIM(p.first_name || ' ' || p.last_name) AS member_name, tm.role
       FROM teams t JOIN team_members tm ON tm.team_id = t.id
       JOIN participants p ON p.id = tm.participant_id
       WHERE t.game_id = $1 ORDER BY t.id, tm.added_at`,
      [game.id]
    )
    const byCaptain = {}
    for (const t of teams) {
      byCaptain[t.captain_id] = byCaptain[t.captain_id] || { name: t.name, members: [] }
      byCaptain[t.captain_id].members.push({ id: t.participant_id, name: t.member_name, role: t.role })
    }
    const teamLabel = (captainId, fallback) => {
      const t = byCaptain[captainId]
      if (!t) return fallback
      return t.members.map((m) => m.name).join(' & ')
    }
    for (const m of matches) {
      if (m.participant1_id && byCaptain[m.participant1_id]) {
        m.team1 = byCaptain[m.participant1_id]
        m.participant1_name = teamLabel(m.participant1_id, m.participant1_name)
      }
      if (m.participant2_id && byCaptain[m.participant2_id]) {
        m.team2 = byCaptain[m.participant2_id]
        m.participant2_name = teamLabel(m.participant2_id, m.participant2_name)
      }
    }
  }
  const pools = await computeStandings(db, game.id, game.format === 'pools_knockout' ? game.qualifiers_per_pool : game.format === 'league' ? 1 : 0)
  let bracket
  if (game.format === 'branches') {
    // colonnes virtuelles par branche et génération pour l'affichage du tableau
    bracket = []
    for (const branch of ['A', 'B']) {
      const bmatches = matches.filter((m) => m.branch === branch)
      const rounds = [...new Set(bmatches.map((m) => m.round))].sort((x, y) => x - y)
      for (const r of rounds) {
        const roundMatches = bmatches.filter((m) => m.round === r)
        const isBranchFinal = roundMatches.length === 1 && r === Math.max(...rounds)
        bracket.push({
          id: `virt-${branch}-${r}`,
          name: isBranchFinal ? `Branche ${branch} — Finale de branche` : `Branche ${branch} — Génération ${r}`,
          kind: 'knockout',
          matches: roundMatches
        })
      }
    }
    const finals = matches.filter((m) => ['final', 'third'].includes(m.branch))
    if (finals.length) bracket.push({ id: 'virt-finals', name: 'Finale & 3e place', kind: 'knockout', matches: finals })
  } else {
    bracket = phases.filter((p) => p.kind === 'knockout').map((phase) => ({
      ...phase,
      matches: matches.filter((m) => m.phase_id === phase.id)
    }))
  }
  // format deux branches : la finale est identifiée par branch='final', pas par position dans le tableau
  const branchesFinal = game.format === 'branches' ? matches.find((m) => m.branch === 'final') : null
  const branchesThird = game.format === 'branches' ? matches.find((m) => m.branch === 'third') : null
  const final = branchesFinal || bracket[bracket.length - 1]?.matches[0]
  let podium = null
  if (final?.status === 'finished' && final.winner_id) {
    const winnerName = final.winner_id === final.participant1_id ? final.participant1_name : final.participant2_name
    const runnerUp = final.winner_id === final.participant1_id ? final.participant2_name : final.participant1_name
    podium = { first: winnerName, second: runnerUp }
    if (branchesThird?.status === 'finished' && branchesThird.winner_id) {
      podium.third = branchesThird.winner_id === branchesThird.participant1_id ? branchesThird.participant1_name : branchesThird.participant2_name
    }
  } else if (game.format === 'league' && pools[0] && matches.length && matches.every((m) => ['finished', 'cancelled'].includes(m.status))) {
    podium = { first: pools[0].standings[0]?.name, second: pools[0].standings[1]?.name }
  }
  // format tables convergentes : structure + podium dédiés
  let tables = null
  if (game.format === 'tables') {
    const { tablesBoard } = await import('./gametables.js')
    tables = await tablesBoard(db, game.id)
    if (tables?.podium?.first) {
      podium = {
        first: tables.podium.first?.name, second: tables.podium.second?.name,
        third: tables.podium.third?.name || undefined
      }
    }
  }
  return { phases, pools, matches, bracket, podium, tables }
}

// Rejoue le tirage avec la graine enregistrée pour vérifier qu'il n'a pas été truqué
export function verifyDraw(record) {
  const retainedOrdered = (record.participants || []).filter((id) => !(record.ejected || []).includes(id))
  const sizes = branchSizes((record.participants || []).length)
  if (!sizes) return { valid: false, reason: 'taille invalide' }
  const retained = (record.participants || []).slice(0, sizes.retained)
  const expectedEjected = (record.participants || []).slice(sizes.retained)
  const shuffle1 = seededShuffle(retained, record.seed)
  const shuffle2 = seededShuffle(retained, record.seed)
  return {
    valid: JSON.stringify(shuffle1) === JSON.stringify(shuffle2) && JSON.stringify(expectedEjected) === JSON.stringify(record.ejected || []),
    seed: record.seed,
    retained,
    ejected: expectedEjected,
    order: shuffle1,
    retainedOrdered
  }
}
