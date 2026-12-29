// Bilan de fin d'édition — agrège tout ce que le diaporama de clôture affiche :
// participation, palmarès jeu par jeu (finalistes ou vainqueurs selon l'état réel),
// multi-compétiteurs, invisibilité (retardataires inclus) et médaillés DSD/DPEX.
import { pool } from '../db.js'
import { tablesBoard } from './gametables.js'

const NAME = `TRIM(p.first_name || ' ' || p.last_name)`

async function gameOutcome(db, game) {
  if (game.format === 'tables') {
    const board = await tablesBoard(db, game.id)
    if (!board?.final) return { state: 'pending', finalists: [], podium: null }
    const finalists = board.final.players.map((p) => ({ id: p.id, name: p.name }))
    if (board.final.status !== 'finished') return { state: 'finalists', finalists, podium: null }
    return {
      state: 'won',
      finalists,
      podium: {
        first: board.final.players.find((p) => p.rank === 1)?.name || null,
        second: board.final.players.find((p) => p.rank === 2)?.name || null,
        third: board.third?.status === 'finished' ? board.third.players.find((p) => p.rank === 1)?.name || null : null
      }
    }
  }
  // formats à matchs : la finale est le match de plus haut round sans sortant ;
  // la petite finale (si elle existe) est l'autre match sans sortant
  const { rows: finals } = await db.query(
    `SELECT m.id, m.round, m.status, m.participant1_id, m.participant2_id,
            mr.winner_id,
            p1.first_name || ' ' || p1.last_name AS name1,
            p2.first_name || ' ' || p2.last_name AS name2
     FROM matches m
     LEFT JOIN match_results mr ON mr.match_id = m.id
     LEFT JOIN participants p1 ON p1.id = m.participant1_id
     LEFT JOIN participants p2 ON p2.id = m.participant2_id
     WHERE m.game_id = $1 AND NOT m.is_bye AND m.next_match_id IS NULL
     ORDER BY m.round DESC`,
    [game.id]
  )
  const final = finals[0]
  if (!final) return { state: 'pending', finalists: [], podium: null }
  const finalists = [
    final.participant1_id ? { id: final.participant1_id, name: final.name1?.trim() } : null,
    final.participant2_id ? { id: final.participant2_id, name: final.name2?.trim() } : null
  ].filter(Boolean)
  if (final.status !== 'finished' || !final.winner_id) return { state: 'finalists', finalists, podium: null }
  const first = final.winner_id === final.participant1_id ? final.name1?.trim() : final.name2?.trim()
  const second = final.winner_id === final.participant1_id ? final.name2?.trim() : final.name1?.trim()
  // troisième : vainqueur de la petite finale si terminée
  const third = finals[1]
  let thirdName = null
  if (third?.status === 'finished' && third.winner_id) {
    thirdName = third.winner_id === third.participant1_id ? third.name1?.trim() : third.name2?.trim()
  }
  return { state: 'won', finalists, podium: { first, second, third: thirdName } }
}

export async function buildPresentation(db = pool) {
  const { rows: games } = await db.query(
    `SELECT g.id, g.slug, g.name, g.icon, g.format, COUNT(rg.registration_id)::int AS participant_count
     FROM games g LEFT JOIN registration_games rg ON rg.game_id = g.id
     WHERE g.active GROUP BY g.id ORDER BY g.sort_order, g.name`
  )

  // palmarès / finalistes par jeu
  const outcomes = []
  for (const g of games) {
    outcomes.push({ ...g, ...(await gameOutcome(db, g)) })
  }

  // finalistes présents dans la finale d'au moins 2 jeux
  const finalistMap = new Map()
  for (const o of outcomes) {
    for (const f of o.finalists) {
      if (!finalistMap.has(f.id)) finalistMap.set(f.id, { id: f.id, name: f.name, games: [] })
      finalistMap.get(f.id).games.push(o.name)
    }
  }
  const multiFinalists = [...finalistMap.values()].filter((f) => f.games.length >= 2).sort((a, b) => b.games.length - a.games.length)

  // participants inscrits à plusieurs jeux
  const { rows: [multi] } = await db.query(
    `SELECT COUNT(*)::int AS count FROM (
       SELECT r.participant_id FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id
       GROUP BY r.participant_id HAVING COUNT(*) >= 2) x`
  )
  const { rows: [maxGames] } = await db.query(
    `SELECT COUNT(*)::int AS n, TRIM(p.first_name || ' ' || p.last_name) AS name
     FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
     GROUP BY p.id, p.first_name, p.last_name ORDER BY n DESC LIMIT 1`
  )

  // totaux
  const { rows: [totals] } = await db.query(`SELECT COUNT(*)::int AS participants FROM registrations`)
  const { rows: [played] } = await db.query(
    `SELECT (SELECT COUNT(*) FROM matches WHERE status = 'finished' AND NOT is_bye) +
            (SELECT COUNT(*) FROM game_tables WHERE status = 'finished') AS encounters`
  )

  // invisibilité : participants principaux + retardataires (chaînes indépendantes)
  const { rows: [inv] } = await db.query('SELECT COUNT(*)::int AS n FROM invisibility_participants')
  const { rows: [late] } = await db.query('SELECT COUNT(*)::int AS n FROM invisibility_late_members').catch(() => [{ n: 0 }])

  // médaillés DSD/DPEX : tous les joueurs inscrits (match mixte, médaille pour chacun)
  const { rows: footballers } = await db.query(
    `SELECT TRIM(p.first_name || ' ' || p.last_name) AS name, fr.team, fr.sex
     FROM football_registrations fr JOIN participants p ON p.id = fr.participant_id
     ORDER BY fr.team, fr.sex, name`
  ).catch(() => ({ rows: [] }))

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      participants: totals.participants,
      encounters: played.encounters || 0,
      games: games.length,
      multiGame: multi.count,
      maxGames: maxGames ? { name: maxGames.name, count: maxGames.n } : null,
      invisibility: inv.n + (late?.n || 0)
    },
    perGame: outcomes.map((o) => ({ name: o.name, icon: o.icon, count: o.participant_count })).sort((a, b) => b.count - a.count),
    outcomes,
    multiFinalists,
    footballers
  }
}
