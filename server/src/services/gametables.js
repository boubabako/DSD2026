import crypto from 'node:crypto'
import { HttpError } from '../utils/helpers.js'

// ---------------------------------------------------------------------------
// Format « tables convergentes » (Ludo, 8 Américain).
// L'unité est une table de 4 joueurs (3 si nécessaire) : les 2 premiers avancent
// et forment de nouvelles tables au tour suivant. Chaque branche converge vers
// une finale de branche dont les 2 premiers rejoignent la table finale centrale
// (2 de A + 2 de B). Les 3es/4es des finales de branche jouent la petite finale
// pour la 3e place. Aucune éjection, aucun bye : tout le monde joue au tour 1.
// ---------------------------------------------------------------------------

export function tableDistribution(n) {
  if (n <= 4) return n > 0 ? [n] : []
  const k = Math.ceil(n / 4)
  const base = Math.floor(n / k)
  const extra = n % k
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0)).sort((a, b) => b - a)
}

// rounds successifs d'une branche jusqu'à la table finale de branche (4 joueurs)
export function tableRounds(players) {
  const rounds = []
  let p = players
  while (p > 4) {
    const tables = tableDistribution(p)
    rounds.push({ players: p, tables })
    p = tables.length * 2
  }
  rounds.push({ players: p, tables: [Math.max(p, 2)], branchFinal: true })
  return rounds
}

async function insertTable(db, gameId, round, position, branch, label) {
  const { rows } = await db.query(
    'INSERT INTO game_tables(game_id, round, position, branch, label) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [gameId, round, position, branch, label]
  )
  return rows[0].id
}

// Génération complète du tableau tables pour un jeu.
// orderedIds = participants triés par date d'inscription — le mélange seedé décide du placement.
export async function buildTablesDraw(db, game, orderedIds, seed) {
  const n = orderedIds.length
  if (n < 4) throw new HttpError(400, 'Au moins 4 joueurs inscrits sont nécessaires pour le format tables')
  // mélange impartial vérifié par la graine
  let h = 2166136261
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 1 | h)
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296
  }
  const shuffled = [...orderedIds]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  const playersA = Math.ceil(n / 2)
  const idsA = shuffled.slice(0, playersA)
  const idsB = shuffled.slice(playersA)

  // tables centrales créées en premier pour câbler les propagations
  const finalId = await insertTable(db, game.id, 1, 0, 'final', 'Finale — table de 4')
  const thirdId = await insertTable(db, game.id, 2, 0, 'third', 'Petite finale — 3e place')

  const buildBranch = async (branch, ids) => {
    const rounds = tableRounds(ids.length)
    const roundIds = []
    for (const [r, round] of rounds.entries()) {
      const idsRound = []
      for (const [p, size] of round.tables.entries()) {
        const label = round.branchFinal
          ? `Branche ${branch} — finale de branche`
          : `Branche ${branch} — tour ${r + 1} · table ${p + 1}`
        idsRound.push(await insertTable(db, game.id, r + 1, p, branch, label))
      }
      roundIds.push(idsRound)
    }
    // câblage : chaque table alimente la table cible proportionnelle du tour suivant
    for (let r = 0; r < roundIds.length - 1; r++) {
      const count = roundIds[r].length
      const nextCount = roundIds[r + 1].length
      for (const [i, tableId] of roundIds[r].entries()) {
        const target = roundIds[r + 1][Math.min(nextCount - 1, Math.floor((i * nextCount) / count))]
        await db.query('UPDATE game_tables SET next_table_id = $1 WHERE id = $2', [target, tableId])
      }
    }
    // finale de branche : top 2 → finale centrale, 3es/4es → petite finale
    const branchFinalId = roundIds[roundIds.length - 1][0]
    await db.query('UPDATE game_tables SET next_table_id = $1, loser_next_table_id = $2 WHERE id = $3', [finalId, thirdId, branchFinalId])
    // placement des joueurs du premier tour : distribution séquentielle après mélange
    let cursor = 0
    for (const [r, round] of rounds.entries()) {
      if (r > 0) break
      for (const [p, size] of round.tables.entries()) {
        for (let s = 0; s < size && cursor < ids.length; s++) {
          await db.query('INSERT INTO game_table_players(table_id, participant_id, slot) VALUES ($1, $2, $3)', [roundIds[0][p], ids[cursor], s])
          cursor++
        }
      }
    }
    return { rounds: rounds.length, branchFinalId }
  }

  const ra = await buildBranch('A', idsA)
  const rb = await buildBranch('B', idsB)
  return { retained: orderedIds, ejected: [], roundsA: ra.rounds, roundsB: rb.rounds }
}

// Saisie du classement d'une table par l'admin : rankings = [{ participantId, rank }] complet.
// Les 2 premiers avancent, les 3es/4es rejoignent la petite finale le cas échéant.
export async function saveTableResult(db, tableId, rankings) {
  const { rows: [table] } = await db.query('SELECT * FROM game_tables WHERE id = $1 FOR UPDATE', [tableId])
  if (!table) throw new HttpError(404, 'Table introuvable')
  const { rows: players } = await db.query('SELECT * FROM game_table_players WHERE table_id = $1 ORDER BY slot', [tableId])
  if (!players.length) throw new HttpError(400, 'Aucun joueur à cette table')
  const size = players.length
  const ids = players.map((p) => p.participant_id)
  const ranks = new Map(rankings.map((r) => [Number(r.participantId), Number(r.rank)]))
  if (ranks.size !== size) throw new HttpError(400, `Le classement complet des ${size} joueurs est requis`)
  const seen = new Set(ranks.values())
  if (seen.size !== size || Math.min(...seen) !== 1 || Math.max(...seen) !== size) {
    throw new HttpError(400, 'Chaque joueur doit avoir un rang unique de 1 à ' + size)
  }
  for (const pid of ranks.keys()) {
    if (!ids.includes(pid)) throw new HttpError(400, 'Un joueur classé ne participe pas à cette table')
  }
  // blocage si une table cible est déjà terminée (même logique que les matchs)
  for (const target of [table.next_table_id, table.loser_next_table_id]) {
    if (!target) continue
    const { rows: [t] } = await db.query('SELECT status FROM game_tables WHERE id = $1', [target])
    if (t?.status === 'finished') throw new HttpError(409, 'La table suivante est déjà terminée : modifiez d’abord son classement')
  }
  // enregistrement des rangs
  for (const p of players) {
    await db.query('UPDATE game_table_players SET rank = $1 WHERE id = $2', [ranks.get(p.participant_id), p.id])
  }
  await db.query("UPDATE game_tables SET status = 'finished', updated_at = NOW() WHERE id = $1", [tableId])
  // re-propagation propre : on retire les anciennes propagations issues de cette table
  for (const target of [table.next_table_id, table.loser_next_table_id]) {
    if (target) await db.query('DELETE FROM game_table_players WHERE table_id = $1 AND source_table_id = $2', [target, tableId])
  }
  const ranked = players.map((p) => ({ pid: p.participant_id, rank: ranks.get(p.participant_id) }))
  const advance = async (target, group) => {
    if (!target) return
    for (const { pid } of group) {
      const { rows: [{ c }] } = await db.query('SELECT COUNT(*)::int AS c FROM game_table_players WHERE table_id = $1', [target])
      await db.query('INSERT INTO game_table_players(table_id, participant_id, slot, source_table_id) VALUES ($1, $2, $3, $4) ON CONFLICT (table_id, participant_id) DO NOTHING', [target, pid, c, tableId])
    }
  }
  await advance(table.next_table_id, ranked.filter((r) => r.rank <= 2))
  await advance(table.loser_next_table_id, ranked.filter((r) => r.rank > 2))
  return { ok: true }
}

// Tableau structuré pour l'affichage convergent + podium dérivé de la finale et de la petite finale
// remise a zero d'une table : efface les rangs, rouvre la table et retire les joueurs
// qu'elle avait propages vers les tables suivantes (bloque si une table cible est deja terminee)
export async function resetTableResult(db, tableId) {
  const { rows: [table] } = await db.query('SELECT * FROM game_tables WHERE id = $1 FOR UPDATE', [tableId])
  if (!table) throw new HttpError(404, 'Table introuvable')
  for (const target of [table.next_table_id, table.loser_next_table_id]) {
    if (!target) continue
    const { rows: [t] } = await db.query('SELECT status FROM game_tables WHERE id = $1', [target])
    if (t?.status === 'finished') throw new HttpError(409, 'La table suivante est d�j� termin�e : remettez d�abord son classement � z�ro')
  }
  await db.query('UPDATE game_table_players SET rank = NULL WHERE table_id = $1', [tableId])
  await db.query("UPDATE game_tables SET status = 'pending', updated_at = NOW() WHERE id = $1", [tableId])
  for (const target of [table.next_table_id, table.loser_next_table_id]) {
    if (target) await db.query('DELETE FROM game_table_players WHERE table_id = $1 AND source_table_id = $2', [target, tableId])
  }
  return { ok: true }
}

export async function tablesBoard(db, gameId) {
  const { rows: tables } = await db.query(
    'SELECT * FROM game_tables WHERE game_id = $1 ORDER BY round, position', [gameId]
  )
  if (!tables.length) return null
  const { rows: players } = await db.query(
    `SELECT gtp.table_id, gtp.participant_id, gtp.slot, gtp.rank,
            TRIM(p.first_name || ' ' || p.last_name) AS name
     FROM game_table_players gtp JOIN participants p ON p.id = gtp.participant_id
     WHERE gtp.table_id = ANY($1::int[]) ORDER BY gtp.slot`,
    [tables.map((t) => t.id)]
  )
  const decorate = (t) => ({
    id: t.id, round: t.round, position: t.position, label: t.label, status: t.status,
    scheduled_at: t.scheduled_at, location: t.location,
    players: players.filter((p) => p.table_id === t.id).map((p) => ({
      id: p.participant_id, name: p.name, rank: p.rank,
      advanced: p.rank != null && p.rank <= 2
    }))
  })
  const byBranch = (b) => {
    const list = tables.filter((t) => t.branch === b).map(decorate)
    const rounds = new Map()
    for (const t of list) {
      if (!rounds.has(t.round)) rounds.set(t.round, [])
      rounds.get(t.round).push(t)
    }
    return [...rounds.entries()].sort((a, b) => a[0] - b[0]).map(([, ts]) => ts)
  }
  const finalT = tables.find((t) => t.branch === 'final')
  const thirdT = tables.find((t) => t.branch === 'third')
  const final = finalT ? decorate(finalT) : null
  const third = thirdT ? decorate(thirdT) : null
  // podium : vainqueur de la finale = champion, 2e de la finale = vice, vainqueur petite finale = 3e
  let podium = null
  if (final?.status === 'finished') {
    const byRank = (t, r) => t.players.find((p) => p.rank === r) || null
    podium = {
      first: byRank(final, 1), second: byRank(final, 2),
      third: third?.status === 'finished' ? byRank(third, 1) : null
    }
  }
  return { branches: { A: byBranch('A'), B: byBranch('B') }, final, third, podium }
}
