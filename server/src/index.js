import 'dotenv/config'
import { buildApp } from './app.js'
import { initDb } from './db/init.js'
import { startScheduler } from './services/scheduler.js'

await initDb()
const app = await buildApp()
await app.listen({ port: Number(process.env.PORT) || 3000, host: process.env.HOST || '0.0.0.0' })
startScheduler(app.log)
