// Bilan de fin d'édition — agrège tout ce que le diaporama de clôture affiche :
// participation, palmarès jeu par jeu (finalistes ou vainqueurs selon l'état réel),
// multi-compétiteurs, invisibilité (retardataires inclus) et médaillés DSD/DPEX.
import { pool } from '../db.js'
import { tablesBoard } from './gametables.js'
import { loadGameBoard } from './tournament.js'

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
  // formats à matchs : on réutilise la logique officielle du tableau public —
  // la finale est le match marqué branch='final' (format deux branches) ou le match
  // du dernier tour du bracket. On ne déduit RIEN par next_match_id.
  const board = await loadGameBoard(db, game)
  const matches = (board.matches || []).filter((m) => !m.is_bye)
  if (!matches.length) return { state: 'pending', finalists: [], podium: null }
  let final = game.format === 'branches' ? matches.find((m) => m.branch === 'final') : null
  if (!final) {
    const lastRound = board.bracket?.[board.bracket.length - 1]
    final = lastRound?.matches?.[0] || null
  }
  if (!final) return { state: 'pending', finalists: [], podium: null }

  // finalistes avec composition d'équipe pour les jeux en duo/équipes :
  // le capitaine représente l'équipe, mais on affiche tous les membres
  const side = (n) => {
    const id = n === 1 ? final.participant1_id : final.participant2_id
    if (!id) return null
    const team = n === 1 ? final.team1 : final.team2
    const name = n === 1 ? final.participant1_name : final.participant2_name
    return { id, name: name || 'À déterminer', members: team?.members?.length ? team.members.map((m) => ({ id: m.id, name: m.name })) : null }
  }
  const finalists = [side(1), side(2)].filter(Boolean)
  if (final.status !== 'finished' || !final.winner_id) return { state: 'finalists', finalists, podium: null }
  // podium officiel calculé par loadGameBoard (gère aussi la petite finale et la ligue)
  return {
    state: 'won',
    finalists,
    podium: board.podium
      ? { first: board.podium.first, second: board.podium.second || null, third: board.podium.third || null }
      : null
  }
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

  // finalistes présents dans la finale d'au moins 2 jeux — pour les jeux en équipe,
  // chaque membre de l'équipe finaliste compte comme finaliste individuel
  const finalistMap = new Map()
  for (const o of outcomes) {
    for (const f of o.finalists) {
      const persons = f.members?.length ? f.members : [{ id: f.id, name: f.name }]
      for (const person of persons) {
        if (!finalistMap.has(person.id)) finalistMap.set(person.id, { id: person.id, name: person.name, games: [] })
        if (!finalistMap.get(person.id).games.includes(o.name)) finalistMap.get(person.id).games.push(o.name)
      }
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
