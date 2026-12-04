import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { publicRoutes } from './routes/public.js'
import { adminRoutes } from './routes/admin.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.resolve(__dirname, '../../client/dist')

export async function buildApp({ logger = true, rateLimiting = true } = {}) {
  const app = Fastify({ logger, trustProxy: true, bodyLimit: 1024 * 256 })

  if (process.env.CORS_ORIGIN) await app.register(cors, { origin: process.env.CORS_ORIGIN.split(','), credentials: true })
  await app.register(cookie)
  if (rateLimiting) await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'same-origin')
    return payload
  })

  app.setErrorHandler((err, request, reply) => {
    const status = err.statusCode || 500
    if (status >= 500) request.log.error(err)
    reply.code(status).send({ error: status >= 500 ? 'Erreur interne du serveur' : err.message })
  })

  app.get('/api/health', async () => ({ status: 'ok' }))

  // Déclencheur de planification externe (cron-job.org, Netlify scheduled functions…)
  // Utile en hébergement serverless/gratuit où le processus s'endort : un ping horaire suffit.
  // Protégé par la variable d'environnement CRON_SECRET — sans elle, l'endpoint est désactivé.
  app.get('/api/cron/tick', async (request, reply) => {
    const secret = process.env.CRON_SECRET
    if (!secret || request.query.key !== secret) {
      return reply.code(403).send({ error: 'Accès refusé' })
    }
    const { runSchedulerTick } = await import('./services/scheduler.js')
    return runSchedulerTick(request.log)
  })
  await app.register(publicRoutes, { prefix: '/api' })
  await app.register(adminRoutes, { prefix: '/api/admin' })

  if (fs.existsSync(DIST)) {
    await app.register(fastifyStatic, { root: DIST, wildcard: false })
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) return reply.code(404).send({ error: 'Ressource introuvable' })
      return reply.type('text/html').sendFile('index.html')
    })
  }

  return app
}
