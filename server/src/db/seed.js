import pg from 'pg'
import { pool, tx } from '../db.js'
import { initDb } from './init.js'
import { hashSecret } from '../utils/helpers.js'

const TABLES = [
  'audit_logs', 'notifications', 'rewards', 'match_results', 'matches', 'pool_participants', 'pools',
  'tournament_phases', 'suggestions', 'registration_games', 'registrations', 'participants', 'games', 'settings', 'admin_users'
]

const FIRST = ['Awa', 'Koffi', 'Mariam', 'Yao', 'Fatou', 'Ibrahim', 'Aya', 'Serge', 'Nadia', 'Moussa', 'Esther', 'Didier', 'Salimata', 'Franck', 'Grace', 'Ousmane', 'Clarisse', 'Hervé', 'Aminata', 'Patrick']
const LAST = ['Kouassi', 'Traoré', 'Koné', 'Bamba', 'Yapi', 'Diallo', 'N’Guessan', 'Ouattara', 'Coulibaly', 'Kouamé', 'Touré', 'Aka', 'Sangaré', 'Brou', 'Konan', 'Cissé', 'Dosso', 'Gnagne', 'Fofana', 'Assi']

const reset = process.argv.includes('--reset')
const demo = process.argv.includes('--demo')

const url = new URL(process.env.DATABASE_URL || 'postgres://dsd:dsd_secret@localhost:5432/dsd2026')
const dbName = decodeURIComponent(url.pathname.slice(1))
const maintenance = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() })
await maintenance.connect()
const exists = await maintenance.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
if (!exists.rowCount) {
  await maintenance.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`)
  console.log(`[seed] Base « ${dbName} » créée`)
}
await maintenance.end()

if (reset) {
  await pool.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')} CASCADE`)
  console.log('[seed] Tables supprimées')
}
await initDb()

if (demo) {
  const { rows: games } = await pool.query('SELECT id FROM games ORDER BY sort_order')
  const password = 'demo2026!'
  const passwordHash = await hashSecret(password)
  await tx(async (db) => {
    for (let i = 0; i < 20; i++) {
      const email = `${FIRST[i]}.${LAST[i]}`.normalize('NFD').replace(/[^\w.]/g, '').toLowerCase() + '@gs2e.ci'
      const { rows } = await db.query(
        `INSERT INTO participants(email, first_name, last_name, phone, password_hash) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, FIRST[i], LAST[i].toUpperCase(), `07 0${i % 10} ${10 + i} ${20 + i} ${30 + i}`, passwordHash]
      )
      if (!rows[0]) continue
      const reg = await db.query('INSERT INTO registrations(participant_id) VALUES ($1) RETURNING id', [rows[0].id])
      const picks = games.filter((_, g) => (i + g) % 3 !== 0)
      for (const game of picks) await db.query('INSERT INTO registration_games(registration_id, game_id) VALUES ($1, $2)', [reg.rows[0].id, game.id])
      if (i % 4 === 0) await db.query('INSERT INTO suggestions(participant_id, content) VALUES ($1, $2)', [rows[0].id, 'Ajouter un tournoi de FIFA et un quiz culture générale !'])
    }
  })
  console.log(`[seed] 20 participants de démonstration créés (mot de passe commun : ${password})`)
}

console.log('[seed] Base prête')
await pool.end()
