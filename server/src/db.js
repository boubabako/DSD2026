import 'dotenv/config'
import pg from 'pg'

pg.types.setTypeParser(20, Number)

const connectionString = process.env.DATABASE_URL || 'postgres://dsd:dsd_secret@localhost:5432/dsd2026'
// Neon et la plupart des hébergeurs cloud exigent SSL — activé automatiquement hors localhost
const sslRequired = /sslmode=require|neon\.tech|render\.com|supabase|railway/i.test(connectionString)

export const pool = new pg.Pool({
  connectionString,
  ...(sslRequired ? { ssl: { rejectUnauthorized: false } } : {})
})

export async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
