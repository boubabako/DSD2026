import { pool } from '../db.js'

// ---------------------------------------------------------------------------
// Analyse de conformité des formats de compétition après la date limite.
// Pour chaque jeu : participants inscrits (non forfaits), anomalies détectées
// et proposition de structure ajustée. L'administrateur juge ensuite comment
// traiter les participants « hors format » avant de générer les compétitions.
// ---------------------------------------------------------------------------

// jeux se jouant par tables de 4 (les deux premiers de chaque table avancent)
const TABLE4_SLUGS = ['ludo', 'huit-americain', '8-americain']
export const isTable4Game = (game) =>
  TABLE4_SLUGS.includes(game.slug) || /ludo|8\s*am/i.test(game.name)

// répartition équilibrée de n joueurs en tables de 4 (max), en évitant les tables de 1
// ex. 10 → [4,3,3] · 7 → [4,3] · 6 → [3,3] · 9 → [4,4,1 impossible] → [3,3,3]
export function tableDistribution(n) {
  if (n < 2) return n === 1 ? [1] : []
  const k = Math.ceil(n / 4)
  const base = Math.floor(n / k)
  const extra = n % k
  const tables = Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0))
  // une table de 1 est injouable : on rééquilibre vers des tables de 3 maximum
  if (tables.includes(1) && k > 1) {
    // retirer un joueur des tables de 4 pour compléter la table de 1 (ex. 9 → [3,3,3])
    const fixed = tables.slice()
    while (fixed.includes(1)) {
      const lone = fixed.indexOf(1)
      const donor = fixed.findIndex((t, i) => i !== lone && t === 4)
      if (donor === -1) break
      fixed[donor] -= 1
      fixed[lone] += 1
    }
    return fixed.filter((t) => t > 0).sort((a, b) => b - a)
  }
  return tables.sort((a, b) => b - a)
}

// plus petite puissance de 2 ≥ n (taille du tableau 1v1) et nombre de byes
export function bracketShape(n) {
  let size = 2
  while (size < n) size *= 2
  return { size, byes: size - n }
}

async function gamePlayers(db, gameId) {
  const { rows } = await db.query(
    `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.email
     FROM registration_games rg
     JOIN registrations r ON r.id = rg.registration_id
     JOIN participants p ON p.id = r.participant_id
     WHERE rg.game_id = $1 AND NOT rg.forfeited
     ORDER BY p.last_name, p.first_name`,
    [gameId]
  )
  return rows
}

export async function formatReport(db = pool) {
  const { rows: games } = await db.query('SELECT * FROM games WHERE active ORDER BY sort_order, id')
  const out = []
  for (const game of games) {
    const players = await gamePlayers(db, game.id)
    const n = players.length
    const item = {
      gameId: game.id, slug: game.slug, name: game.name, mode: game.game_mode, participants: n,
      drawStatus: game.draw_status, issues: [], proposal: null
    }
    if (!n) { item.issues.push({ severity: 'info', label: 'Aucun inscrit' }); out.push(item); continue }

    if (game.game_mode === 'duo') {
      const { rows: teamRows } = await db.query(
        `SELECT tm.participant_id FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.game_id = $1`,
        [game.id]
      )
      const teamed = new Set(teamRows.map((r) => r.participant_id))
      const solos = players.filter((p) => !teamed.has(p.id))
      const { rows: [{ teams }] } = await db.query(
        'SELECT COUNT(*)::int AS teams FROM teams WHERE game_id = $1', [game.id]
      )
      for (const p of solos) {
        item.issues.push({ severity: 'error', label: 'Sans coéquipier — ne rentre pas dans le format duo', player: p })
      }
      const complete = n - solos.length
      item.proposal = {
        label: `${teams} équipe(s) complète(s)${solos.length ? `, ${solos.length} joueur(s) hors format` : ''}`,
        detail: complete ? `${complete} joueur(s) répartis en duos — tableau de ${bracketShape(teams).size} équipes avec ${bracketShape(teams).byes} bye(s)` : '',
        bracket: bracketShape(Math.max(teams, 2))
      }
    } else if (game.game_mode === 'teams') {
      const odd = n % 2 === 1
      if (odd) {
        item.issues.push({
          severity: 'warning',
          label: `Effectif impair (${n}) : les équipes du draft seront inégales (${Math.floor(n / 2)} contre ${Math.ceil(n / 2)}) — jouable, à votre appréciation`
        })
      }
      item.proposal = {
        label: `Draft en 2 équipes : ${Math.floor(n / 2)} contre ${n - Math.floor(n / 2)}`,
        detail: odd ? 'Un joueur sera en surnombre dans une équipe — vous pouvez le repositionner en remplaçant si vous préférez l’équité stricte.' : 'Équipes parfaitement équilibrées.'
      }
    } else if (isTable4Game(game)) {
      const tables = tableDistribution(n)
      const fullTables = tables.filter((t) => t === 4).length
      const partial = tables.filter((t) => t < 4)
      if (partial.length) {
        item.issues.push({
          severity: 'warning',
          label: `${n} joueurs = ${fullTables} table(s) complète(s) de 4 + ${partial.length} table(s) réduite(s) (${partial.join(', ')}) — top 2 qualifiés par table quand même possible`
        })
      }
      item.proposal = {
        label: `${tables.length} table(s) : ${tables.join(' + ')} joueurs`,
        detail: 'Les deux premiers de chaque table avancent. Les tables réduites restent jouables — vous pouvez aussi retirer des joueurs pour n’avoir que des tables complètes.',
        tables
      }
    } else {
      // 1v1 classique : le tableau gère les nombres impairs par des byes — rien de bloquant
      const shape = bracketShape(n)
      item.proposal = {
        label: `Tableau de ${shape.size} places${shape.byes ? ` — ${shape.byes} bye(s) au premier tour` : ''}`,
        detail: shape.byes ? 'Les byes sont attribués au tirage : aucun joueur n’est hors format.' : 'Aucun bye nécessaire.',
        bracket: shape
      }
    }
    out.push(item)
  }
  return { games: out }
}
