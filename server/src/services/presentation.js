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
    // podium issu de la FINALE elle-même : le 3e est le rang 3 de la finale,
    // pas le vainqueur de la petite finale (qui ne concerne que les éliminés des demi-finales)
    return {
      state: 'won',
      finalists,
      podium: {
        first: board.final.players.find((p) => p.rank === 1)?.name || null,
        second: board.final.players.find((p) => p.rank === 2)?.name || null,
        third: board.final.players.find((p) => p.rank === 3)?.name || null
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

  // composition des équipes du jeu : indexée par CHAQUE membre (pas seulement le
  // capitaine — les équipes auto-formées n'ont pas toujours de capitaine renseigné)
  const teamByMember = new Map()
  if (game.game_mode && game.game_mode !== 'solo') {
    const { rows: teamRows } = await db.query(
      `SELECT t.id, t.name AS team_name, tm.participant_id, tm.role,
              TRIM(p.first_name || ' ' || p.last_name) AS member_name
       FROM teams t JOIN team_members tm ON tm.team_id = t.id
       JOIN participants p ON p.id = tm.participant_id
       WHERE t.game_id = $1 ORDER BY t.id, tm.added_at`,
      [game.id]
    )
    const teams = new Map()
    for (const r of teamRows) {
      if (!teams.has(r.id)) teams.set(r.id, { name: r.team_name, members: [] })
      teams.get(r.id).members.push({ id: r.participant_id, name: r.member_name, role: r.role })
    }
    for (const r of teamRows) teamByMember.set(r.participant_id, teams.get(r.id))
  }

  // finalistes avec composition d'équipe pour les jeux en duo/équipes :
  // le capitaine représente l'équipe, mais on affiche tous les membres
  const side = (n) => {
    const id = n === 1 ? final.participant1_id : final.participant2_id
    if (!id) return null
    const team = teamByMember.get(id) || (n === 1 ? final.team1 : final.team2)
    const name = n === 1 ? final.participant1_name : final.participant2_name
    const members = team?.members?.length
      ? team.members.map((m) => ({ id: m.id, name: m.name, captain: m.id === id || m.role === 'captain' || m.role === 'host' }))
      : null
    return { id, name: name || 'À déterminer', members }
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
    `SELECT g.id, g.slug, g.name, g.icon, g.format, g.game_mode, COUNT(rg.registration_id)::int AS participant_count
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
  // participants inscrits à au moins 5 jeux — les plus polyvalents de l'édition
  const { rows: polyvalents } = await db.query(
    `SELECT COUNT(*)::int AS count, TRIM(p.first_name || ' ' || p.last_name) AS name, p.id
     FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
     GROUP BY p.id, p.first_name, p.last_name HAVING COUNT(*) >= 5 ORDER BY count DESC, name`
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
  // — ceux qui ont réellement joué (marqués par l'admin) sont mis en avant
  const { rows: footballers } = await db.query(
    `SELECT TRIM(p.first_name || ' ' || p.last_name) AS name, fr.team, fr.sex, fr.played
     FROM football_registrations fr JOIN participants p ON p.id = fr.participant_id
     ORDER BY fr.played DESC, fr.team, fr.sex, name`
  ).catch(() => ({ rows: [] }))

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      participants: totals.participants,
      encounters: played.encounters || 0,
      games: games.length,
      multiGame: multi.count,
      invisibility: inv.n + (late?.n || 0)
    },
    polyvalents,
    perGame: outcomes.map((o) => ({ name: o.name, icon: o.icon, count: o.participant_count })).sort((a, b) => b.count - a.count),
    outcomes,
    multiFinalists,
    footballers
  }
}
