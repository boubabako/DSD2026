import 'dotenv/config'
import assert from 'node:assert/strict'
import pg from 'pg'

const base = process.env.DATABASE_URL
if (!base && !process.env.TEST_DATABASE_URL) {
  console.error('DATABASE_URL (ou TEST_DATABASE_URL) doit être défini dans server/.env')
  process.exit(1)
}
const testUrl = process.env.TEST_DATABASE_URL || base.replace(/\/[^/?]+(\?|$)/, '/dsd2026_test$1')
const dbName = new URL(testUrl).pathname.slice(1)
if (!/test/i.test(dbName)) {
  console.error(`Refus d'exécuter les tests sur une base dont le nom ne contient pas "test" : ${dbName}`)
  process.exit(1)
}

const admin = new pg.Client({ connectionString: testUrl.replace(/\/[^/?]+(\?|$)/, '/postgres$1') })
await admin.connect()
const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
if (!rowCount) await admin.query(`CREATE DATABASE "${dbName}"`)
await admin.end()

process.env.DATABASE_URL = testUrl
process.env.ADMIN_USERNAME = 'admin'
process.env.ADMIN_PASSWORD = 'TestPassword2026!'
const { pool } = await import('../src/db.js')
await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
const { initDb } = await import('../src/db/init.js')
await initDb()
const { buildApp } = await import('../src/app.js')
const app = await buildApp({ logger: false, rateLimiting: false })

let passed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  \u2713 ${name}`)
  } catch (err) {
    console.error(`  \u2717 ${name}\n`, err)
    await app.close()
    await pool.end()
    process.exit(1)
  }
}

let cookie = ''
async function call(method, url, body, headers = {}) {
  const res = await app.inject({ method, url: `/api${url}`, payload: body, headers: { cookie, ...headers } })
  const isJson = res.headers['content-type']?.includes('json')
  return { status: res.statusCode, body: isJson ? res.json() : res.body, headers: res.headers, raw: res }
}
const asAdmin = (method, url, body) => call(method, `/admin${url}`, body)

const people = Array.from({ length: 9 }, (_, i) => ({
  firstName: `Joueur${i + 1}`, lastName: `Test${i + 1}`, email: `joueur${i + 1}@gs2e.ci`, phone: `07 00 00 00 0${i}`
}))
const PASSWORD = 'motdepasse2026'
let games = {}

console.log('Tests API TORONTO 2026')

await test('overview publique : 10 jeux par défaut (dont SCRABBLE, 8 AMÉRICAIN, DAMES), inscriptions ouvertes', async () => {
  await pool.query("UPDATE settings SET value = '2099-01-01T00:00:00.000Z' WHERE key = 'registration_deadline'")
  const { status, body } = await call('GET', '/overview')
  assert.equal(status, 200)
  assert.equal(body.games.length, 10)
  assert.ok(body.games.some((g) => g.slug === 'scrabble'), 'SCRABBLE présent')
  assert.ok(body.games.some((g) => g.slug === 'cartes'), '8 AMÉRICAIN présent')
  assert.ok(body.games.some((g) => g.slug === 'dames'), 'JEU DE DAMES présent')
  assert.equal(body.registration.open, true)
  games = Object.fromEntries(body.games.map((g) => [g.slug, g]))
})

await test('validation du formulaire (e-mail pro, téléphone, jeux, mot de passe)', async () => {
  assert.equal((await call('POST', '/registration', { ...people[0], email: 'pas-un-email', password: PASSWORD, gameIds: [games.pes.id] })).status, 400)
  assert.equal((await call('POST', '/registration', { ...people[0], email: 'joueur@gmail.com', password: PASSWORD, gameIds: [games.pes.id] })).status, 400, 'e-mail hors @gs2e.ci refusé')
  assert.equal((await call('POST', '/registration', { ...people[0], password: 'court', gameIds: [games.pes.id] })).status, 400, 'mot de passe trop court refusé')
  assert.equal((await call('POST', '/registration', { ...people[0], password: PASSWORD, phone: 'abc', gameIds: [games.pes.id] })).status, 400)
  assert.equal((await call('POST', '/registration', { ...people[0], password: PASSWORD, gameIds: [] })).status, 400)
})

await test('inscriptions : création + mot de passe + e-mail normalisé', async () => {
  for (const [i, p] of people.entries()) {
    const gameIds = [games.pes.id, games.tekken.id]
    if (i < 4) gameIds.push(games.ludo.id)
    const res = await call('POST', '/registration', { ...p, email: `  ${p.email.toUpperCase()} `, password: PASSWORD, gameIds, suggestion: i === 0 ? 'Ajouter FIFA' : '' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.registration.email, p.email)
    assert.ok(res.body.token)
  }
  const { rows: mails } = await pool.query("SELECT recipient, subject, type, status FROM email_logs WHERE type = 'registration'")
  assert.equal(mails.length, 9, 'un e-mail de confirmation par inscription')
  // nouveau modèle : les e-mails non urgents attendent la validation de l'admin avant tout envoi
  assert.ok(mails.every((m) => m.status === 'approval'), 'e-mails en attente de validation admin (plus aucun envoi automatique)')
  assert.ok(mails[0].subject.includes('Inscription confirmée'))
})

await test('RG01/RG03 : doublon refusé (casse différente) et inscriptions simultanées', async () => {
  const dup = await call('POST', '/registration', { ...people[0], email: 'JOUEUR1@gs2e.ci', password: PASSWORD, gameIds: [games.pes.id] })
  assert.equal(dup.status, 409)
  const payload = { firstName: 'Race', lastName: 'Cond', email: 'race@gs2e.ci', phone: '0700000000', password: PASSWORD, gameIds: [games.awale.id] }
  const results = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/registration', payload)))
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409])
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM participants WHERE email = 'race@gs2e.ci'")
  assert.equal(rows[0].n, 1)
})

await test('vérification e-mail existant / inexistant / domaine non pro', async () => {
  assert.equal((await call('POST', '/registration/check', { email: 'Joueur2@GS2E.ci' })).body.exists, true)
  assert.equal((await call('POST', '/registration/check', { email: 'inconnu@gs2e.ci' })).body.exists, false)
  assert.equal((await call('POST', '/registration/check', { email: 'joueur2@gmail.com' })).status, 400)
})

let token = ''
await test('modification : mauvais mot de passe refusé, bon mot de passe accepté, fiche mise à jour sans doublon', async () => {
  assert.equal((await call('POST', '/registration/access', { email: people[1].email, password: 'mauvais-mot-de-passe' })).status, 401)
  const ok = await call('POST', '/registration/access', { email: people[1].email, password: PASSWORD })
  assert.equal(ok.status, 200)
  token = ok.body.token
  const upd = await call('PUT', '/registration/me', { firstName: 'Modifié', lastName: 'Test2', phone: '0102030405', gameIds: [games.pes.id, games.tekken.id, games.ludo.id], suggestion: 'Super idée' }, { authorization: `Bearer ${token}` })
  assert.equal(upd.status, 200)
  assert.equal(upd.body.registration.first_name, 'Modifié')
  assert.equal(upd.body.registration.update_count, 1)
  assert.equal(upd.body.registration.game_ids.length, 3)
  assert.equal((await call('PUT', '/registration/me', { firstName: 'x', lastName: 'y', phone: '0102030405', gameIds: [games.pes.id] })).status, 401)
})

await test('admin : login refusé puis accepté, routes protégées', async () => {
  assert.equal((await asAdmin('GET', '/dashboard')).status, 401)
  assert.equal((await asAdmin('POST', '/login', { username: 'admin', password: 'mauvais' })).status, 401)
  const res = await asAdmin('POST', '/login', { username: 'admin', password: 'TestPassword2026!' })
  assert.equal(res.status, 200)
  cookie = res.headers['set-cookie'].split(';')[0]
  assert.match(res.headers['set-cookie'], /HttpOnly/i)
})

await test('tableau de bord : indicateurs', async () => {
  const { body } = await asAdmin('GET', '/dashboard')
  assert.equal(body.participants, 10)
  assert.equal(body.multi_game, 9)
  assert.equal(body.suggestions, 2)
  assert.equal(body.modifications, 1)
  assert.equal(body.perGame.find((g) => g.name === 'PES').count, 9)
})

await test('participants : recherche, filtre, export CSV et Excel', async () => {
  assert.equal((await asAdmin('GET', '/participants?search=joueur3')).body.length, 1)
  assert.equal((await asAdmin('GET', `/participants?gameId=${games.ludo.id}`)).body.length, 4)
  const csv = await asAdmin('GET', '/participants/export?format=csv')
  assert.equal(csv.status, 200)
  assert.match(csv.raw.body, /Nom;Prénom;E-mail/)
  const xlsx = await asAdmin('GET', '/participants/export?format=xlsx')
  assert.equal(xlsx.status, 200)
  assert.equal(xlsx.raw.rawPayload.subarray(0, 2).toString(), 'PK')
})

await test('RG06 : fermeture manuelle puis échéance dépassée bloquent inscriptions et modifications', async () => {
  await asAdmin('PUT', '/settings', { registrations_closed: 'true' })
  assert.equal((await call('POST', '/registration', { firstName: 'A', lastName: 'B', email: 'late@gs2e.ci', phone: '0700000000', password: PASSWORD, gameIds: [games.pes.id] })).status, 403)
  assert.equal((await call('PUT', '/registration/me', { firstName: 'A', lastName: 'B', phone: '0700000000', gameIds: [games.pes.id] }, { authorization: `Bearer ${token}` })).status, 403)
  await asAdmin('PUT', '/settings', { registrations_closed: 'false', registration_deadline: '2000-01-01T00:00:00Z' })
  const ov = await call('GET', '/overview')
  assert.equal(ov.body.registration.open, false)
  assert.equal(ov.body.registration.reason, 'deadline')
  assert.equal((await call('POST', '/registration', { firstName: 'A', lastName: 'B', email: 'late@gs2e.ci', phone: '0700000000', password: PASSWORD, gameIds: [games.pes.id] })).status, 403)
  const pwdChange = await call('PUT', '/registration/password', { current: PASSWORD, next: 'encoreunmdp2026' }, { authorization: `Bearer ${token}` })
  assert.equal(pwdChange.status, 200, 'le mot de passe reste modifiable après la clôture')
  await call('PUT', '/registration/password', { current: 'encoreunmdp2026', next: PASSWORD }, { authorization: `Bearer ${token}` })
  await asAdmin('PUT', '/settings', { registration_deadline: '2099-01-01T00:00:00Z' })
  assert.equal((await call('GET', '/overview')).body.registration.open, true)
})

await test('RG07 : choix définitif NFS / BLUR', async () => {
  const res = await asAdmin('PUT', '/games/racing-choice', { choice: 'blur' })
  assert.equal(res.body.name, 'BLUR')
  assert.equal((await call('GET', '/overview')).body.games.find((g) => g.slug === 'racing').name, 'BLUR')
})

let pesBoard
await test('PES (poules + élimination) : tirage en brouillon, 2 poules, round-robin complet', async () => {
  // format historique explicitement configuré — le format « branches » a sa propre série de tests
  await asAdmin('PUT', `/games/${games.pes.id}`, { ...games.pes, format: 'pools_knockout', name: 'PES', pool_count: 2, qualifiers_per_pool: 2 })
  const res = await asAdmin('POST', `/games/${games.pes.id}/draw`, { poolCount: 2 })
  assert.equal(res.status, 200)
  pesBoard = (await asAdmin('GET', `/games/${games.pes.id}/board`)).body
  assert.equal(pesBoard.game.draw_status, 'draft')
  assert.equal(pesBoard.pools.length, 2)
  const sizes = pesBoard.pools.map((p) => p.standings.length).sort()
  assert.deepEqual(sizes, [4, 5])
  assert.equal(pesBoard.matches.length, 6 + 10)
})

await test('RG10/RG11 : rien de public avant publication', async () => {
  assert.equal((await call('GET', '/competitions/pes')).status, 403)
  assert.equal((await call('GET', '/schedule')).body.matches.length, 0)
})

await test('ajustement manuel : déplacement d’un participant, rencontres régénérées', async () => {
  const from = pesBoard.pools.find((p) => p.standings.length === 5)
  const to = pesBoard.pools.find((p) => p !== from)
  const res = await asAdmin('POST', `/games/${games.pes.id}/draw/move`, { participantId: from.standings[0].participant_id, toPoolId: to.id })
  assert.equal(res.status, 200)
  const board = (await asAdmin('GET', `/games/${games.pes.id}/board`)).body
  assert.deepEqual(board.pools.map((p) => p.standings.length).sort(), [4, 5])
  assert.equal(board.matches.length, 16)
})

await test('RG09 : transitions de statut (publication impossible sans validation)', async () => {
  assert.equal((await asAdmin('POST', `/games/${games.pes.id}/draw/status`, { status: 'published' })).status, 409)
  assert.equal((await asAdmin('POST', `/games/${games.pes.id}/draw/status`, { status: 'validated' })).status, 200)
  assert.equal((await asAdmin('POST', `/games/${games.pes.id}/draw/move`, { participantId: 1, toPoolId: 1 })).status, 409)
  assert.equal((await asAdmin('POST', `/games/${games.pes.id}/draw/status`, { status: 'published' })).status, 200)
  const { rows: drawMails } = await pool.query("SELECT type FROM email_logs WHERE type = 'draw'")
  assert.equal(drawMails.length, 9, 'e-mail de tirage envoyé aux 9 participants du PES')
})

await test('RG12 : page publique sans e-mail ni téléphone', async () => {
  const res = await call('GET', '/competitions/pes')
  assert.equal(res.status, 200)
  const json = JSON.stringify(res.body)
  assert.ok(!json.includes('@gs2e.ci'), 'les e-mails ne doivent pas être publics')
  assert.ok(!json.includes('07 00 00'), 'les téléphones ne doivent pas être publics')
  assert.equal(res.body.participants.length, 9)
  assert.equal(res.body.pools.length, 2)
  const news = await call('GET', '/notifications')
  assert.ok(news.body.some((n) => n.type === 'draw'))
})

await test('modification d’un jeu déjà tiré refusée', async () => {
  const acc = await call('POST', '/registration/access', { email: people[2].email, password: PASSWORD })
  assert.equal(acc.status, 200)
  const res = await call('PUT', '/registration/me', { firstName: 'J', lastName: 'T', phone: '0700000000', gameIds: [games.tekken.id] }, { authorization: `Bearer ${acc.body.token}` })
  assert.equal(res.status, 409)
})

await test('calendrier : programmation, filtres public par jeu/date/phase', async () => {
  const matches = (await asAdmin('GET', `/matches?gameId=${games.pes.id}`)).body
  const res = await asAdmin('PUT', `/matches/${matches[0].id}`, { ...matches[0], scheduled_at: '2026-12-28T10:00:00Z', location: 'Salle A' })
  assert.equal(res.status, 200)
  const sched = await call('GET', `/schedule?game=pes&date=2026-12-28&phase=${encodeURIComponent('Phase de poules')}`)
  // avec la programmation automatique d'autres matchs peuvent tomber ce jour-là — on vérifie le nôtre
  const mine = sched.body.matches.find((m) => m.id === matches[0].id)
  assert.ok(mine, 'le match programmé manuellement apparaît dans le filtre')
  assert.equal(mine.location, 'Salle A')
  assert.ok(sched.body.filters.days.includes('2026-12-28'))
})

await test('résultats : validation des scores et classement des poules', async () => {
  const matches = (await asAdmin('GET', `/matches?gameId=${games.pes.id}`)).body
  assert.equal((await asAdmin('PUT', `/matches/${matches[0].id}/result`, { score1: -1, score2: 2 })).status, 400)
  for (const m of matches) {
    const res = await asAdmin('PUT', `/matches/${m.id}/result`, { score1: m.participant1_id % 4, score2: (m.participant2_id + 1) % 4 })
    assert.equal(res.status, 200, JSON.stringify(res.body))
  }
  const standings = (await asAdmin('GET', `/games/${games.pes.id}/standings`)).body
  for (const pool of standings) {
    const played = pool.standings.reduce((n, r) => n + r.played, 0)
    assert.equal(played, pool.standings.length * (pool.standings.length - 1))
    const pts = pool.standings.map((r) => r.points)
    assert.deepEqual(pts, [...pts].sort((a, b) => b - a))
    assert.equal(pool.standings.filter((r) => r.qualified).length, 2)
  }
})

await test('qualifications : génération du tableau final (demi-finales puis finale)', async () => {
  const res = await asAdmin('POST', `/games/${games.pes.id}/knockout`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.qualified, 4)
  const board = (await asAdmin('GET', `/games/${games.pes.id}/board`)).body
  assert.deepEqual(board.bracket.map((p) => p.name), ['Demi-finales', 'Finale'])
  const [semi1, semi2] = board.bracket[0].matches
  const standings = (await asAdmin('GET', `/games/${games.pes.id}/standings`)).body
  const firsts = standings.map((p) => p.standings[0].participant_id)
  assert.ok(firsts.includes(semi1.participant1_id) && firsts.includes(semi2.participant1_id), 'les premiers de poule sont têtes de série')
  assert.equal((await asAdmin('PUT', `/matches/${semi1.id}/result`, { score1: 1, score2: 1 })).status, 400, 'match nul interdit en élimination')
  assert.equal((await asAdmin('PUT', `/matches/${semi1.id}/result`, { score1: 3, score2: 1 })).status, 200)
  assert.equal((await asAdmin('PUT', `/matches/${semi2.id}/result`, { score1: 0, score2: 2 })).status, 200)
  let final = (await asAdmin('GET', `/games/${games.pes.id}/board`)).body.bracket[1].matches[0]
  assert.equal(final.participant1_id, semi1.participant1_id)
  assert.equal(final.participant2_id, semi2.participant2_id)
  assert.equal((await asAdmin('PUT', `/matches/${final.id}/result`, { score1: 2, score2: 4 })).status, 200)
  assert.equal((await asAdmin('PUT', `/matches/${semi1.id}/result`, { score1: 0, score2: 1 })).status, 409, 'impossible de changer un vainqueur si le match suivant est terminé')
  const pub = (await call('GET', '/competitions/pes')).body
  final = pub.bracket[1].matches[0]
  assert.equal(pub.podium.first, final.participant2_name)
  assert.equal(pub.podium.second, final.participant1_name)
})

await test('espace participant : tableau de bord (jeux, rencontres, résultats, situation)', async () => {
  assert.equal((await call('GET', '/registration/dashboard')).status, 401, 'authentification requise')
  const acc = await call('POST', '/registration/access', { email: people[1].email, password: PASSWORD })
  const res = await call('GET', '/registration/dashboard', undefined, { authorization: `Bearer ${acc.body.token}` })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.participant.email, people[1].email)
  assert.equal(res.body.stats.games, 3)
  const pes = res.body.games.find((g) => g.slug === 'pes')
  assert.ok(pes.published)
  assert.ok(pes.matches.length > 0, 'rencontres listées')
  assert.ok(pes.matches.every((m) => m.opponent || m.awaiting_opponent || m.is_bye), 'adversaires renseignés')
  assert.ok(pes.progress.total > 0)
  const finished = pes.matches.filter((m) => m.outcome)
  assert.ok(finished.length > 0, 'résultats présents')
  assert.ok(finished.every((m) => m.score_for != null), 'scores présents')
  assert.ok(pes.pool, 'poule du participant')
  assert.equal(typeof pes.pool.rank, 'number')
  assert.ok(['champion', 'finalist', 'eliminated', 'knockout', 'pool'].includes(pes.situation), `situation valide : ${pes.situation}`)
  const tekken = res.body.games.find((g) => g.slug === 'tekken')
  assert.equal(tekken.published, false, 'tirage TEKKEN non publié à ce stade')
  assert.equal(tekken.situation, 'unpublished')
})

await test('TEKKEN (élimination directe, 9 joueurs) : exemptions et propagation automatique', async () => {
  await asAdmin('PUT', `/games/${games.tekken.id}`, { ...games.tekken, name: 'TEKKEN', format: 'knockout' })
  const res = await asAdmin('POST', `/games/${games.tekken.id}/draw`)
  assert.equal(res.status, 200)
  const board = (await asAdmin('GET', `/games/${games.tekken.id}/board`)).body
  assert.deepEqual(board.bracket.map((p) => p.name), ['Huitièmes de finale', 'Quarts de finale', 'Demi-finales', 'Finale'])
  const first = board.bracket[0].matches
  assert.equal(first.length, 8)
  assert.equal(first.filter((m) => m.is_bye).length, 7)
  const quarters = board.bracket[1].matches
  assert.equal(quarters.filter((m) => m.participant1_id && m.participant2_id).length, 3)
  const ids = board.bracket.flatMap((p) => p.matches).flatMap((m) => [m.participant1_id, m.participant2_id]).filter(Boolean)
  assert.equal(new Set(board.bracket[0].matches.flatMap((m) => [m.participant1_id, m.participant2_id]).filter(Boolean)).size, 9)
  assert.ok(ids.length > 0)
})

await test('LUDO (championnat) : une seule poule, tous contre tous', async () => {
  await asAdmin('PUT', `/games/${games.ludo.id}`, { ...games.ludo, name: 'LUDO', format: 'league' })
  await asAdmin('POST', `/games/${games.ludo.id}/draw`)
  const board = (await asAdmin('GET', `/games/${games.ludo.id}/board`)).body
  assert.equal(board.pools.length, 1)
  assert.equal(board.pools[0].name, 'Championnat')
  assert.equal(board.pools[0].standings.length, 4)
  assert.equal(board.matches.length, 6)
})

await test('rencontre manuelle + phase personnalisée + notification de calendrier', async () => {
  const phase = (await asAdmin('POST', `/games/${games.pes.id}/phases`, { name: 'Match pour la 3e place' })).body
  const [a, b] = (await asAdmin('GET', `/games/${games.pes.id}/board`)).body.participants
  const res = await asAdmin('POST', '/matches', { game_id: games.pes.id, phase_id: phase.id, participant1_id: a.id, participant2_id: b.id, scheduled_at: '2026-12-30T09:00:00Z' })
  assert.equal(res.status, 200)
  assert.equal((await asAdmin('POST', '/matches', { game_id: games.pes.id, participant1_id: a.id, participant2_id: a.id })).status, 400)
  const upd = await asAdmin('PUT', `/matches/${res.body.id}`, { participant1_id: a.id, participant2_id: b.id, phase_id: phase.id, status: 'postponed', scheduled_at: '2026-12-30T11:00:00Z' })
  assert.equal(upd.status, 200)
  const news = (await call('GET', '/notifications')).body
  assert.ok(news.some((n) => n.title.startsWith('Rencontre reportée')))
})

await test('réinitialisation du tirage et journal d’audit', async () => {
  assert.equal((await asAdmin('DELETE', `/games/${games.ludo.id}/draw`)).status, 200)
  const board = (await asAdmin('GET', `/games/${games.ludo.id}/board`)).body
  assert.equal(board.game.draw_status, 'none')
  assert.equal(board.matches.length, 0)
  const audit = (await asAdmin('GET', '/audit')).body
  assert.ok(audit.some((l) => l.action === 'draw.published'))
  assert.ok(audit.some((l) => l.action === 'registration.update'))
})

await test('suppression de compte : possible avant la deadline, réinscription possible ensuite', async () => {
  const mk = { firstName: 'Partant', lastName: 'Test', email: 'adieu@gs2e.ci', phone: '0700000099', password: PASSWORD, gameIds: [games.awale.id] }
  assert.equal((await call('POST', '/registration', mk)).status, 201)
  const acc = await call('POST', '/registration/access', { email: mk.email, password: PASSWORD })
  const del = await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${acc.body.token}` })
  assert.equal(del.status, 200, JSON.stringify(del.body))
  assert.equal((await call('POST', '/registration/access', { email: mk.email, password: PASSWORD })).status, 404, 'compte supprimé')
  assert.equal((await call('POST', '/registration/check', { email: mk.email })).body.exists, false)
  assert.equal((await call('POST', '/registration', mk)).status, 201, 'réinscription possible avec le même e-mail')
  const acc2 = await call('POST', '/registration/access', { email: mk.email, password: PASSWORD })
  await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${acc2.body.token}` })
})

await test('forfait : interdit avant la clôture, matchs perdus automatiquement après, compte conservé', async () => {
  const players = []
  for (let i = 1; i <= 4; i++) {
    const p = { firstName: `Forfait${i}`, lastName: 'Test', email: `forfait${i}@gs2e.ci`, phone: `07000001${i}0`, password: PASSWORD, gameIds: [games.scrabble.id] }
    const res = await call('POST', '/registration', p)
    assert.equal(res.status, 201)
    players.push({ ...p, token: res.body.token })
  }
  const p5 = { firstName: 'Forfait5', lastName: 'Test', email: 'forfait5@gs2e.ci', phone: '0700000150', password: PASSWORD, gameIds: [games.ludo.id] }
  const r5 = await call('POST', '/registration', p5)
  assert.equal(r5.status, 201)
  // forfait refusé tant que les inscriptions sont ouvertes
  assert.equal((await call('POST', '/registration/forfeit', { gameId: games.ludo.id }, { authorization: `Bearer ${r5.body.token}` })).status, 403, 'forfait impossible avant la date limite')
  assert.equal((await asAdmin('POST', `/games/${games.scrabble.id}/draw`)).status, 200)
  // suppression impossible une fois engagé dans un tirage (inscriptions encore ouvertes)
  const delBlocked = await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${players[0].token}` })
  assert.equal(delBlocked.status, 409, 'suppression refusée : matchs existants')
  // clôture des inscriptions
  await asAdmin('PUT', '/settings', { registration_deadline: '2000-01-01T00:00:00Z' })
  // forfait du joueur 1
  const fw = await call('POST', '/registration/forfeit', { gameId: games.scrabble.id }, { authorization: `Bearer ${players[0].token}` })
  assert.equal(fw.status, 200, JSON.stringify(fw.body))
  assert.ok(fw.body.walkovers > 0, 'des matchs sont perdus par forfait')
  // le compte existe toujours et le dashboard indique le forfait
  const dash = await call('GET', '/registration/dashboard', undefined, { authorization: `Bearer ${players[0].token}` })
  assert.equal(dash.status, 200, 'compte toujours actif')
  const scrabble = dash.body.games.find((g) => g.slug === 'scrabble')
  assert.equal(scrabble.situation, 'forfeited')
  assert.equal(scrabble.forfeited, true)
  // annulation impossible car le tirage a eu lieu
  assert.equal((await call('POST', '/registration/forfeit/cancel', { gameId: games.scrabble.id }, { authorization: `Bearer ${players[0].token}` })).status, 409)
  // forfait annulable avant tirage : joueur 5 inscrit sur ludo (tirage réinitialisé plus tôt)
  assert.equal((await call('POST', '/registration/forfeit', { gameId: games.ludo.id }, { authorization: `Bearer ${r5.body.token}` })).status, 200)
  assert.equal((await call('POST', '/registration/forfeit/cancel', { gameId: games.ludo.id }, { authorization: `Bearer ${r5.body.token}` })).status, 200, 'annulation possible avant tirage')
  // forfait général (tous jeux) — on choisit un joueur ayant une rencontre ouverte avec adversaire connu
  // qui n'implique PAS le joueur 1 : sinon le résultat dépendrait du tirage au sort (test non déterministe)
  const { rows: ids } = await pool.query("SELECT id, email FROM participants WHERE email LIKE 'forfait%@gs2e.ci'")
  const idOf = new Map(ids.map((r) => [r.email, r.id]))
  const ourIds = players.map((p) => idOf.get(p.email))
  const { rows: openMatches } = await pool.query(
    `SELECT participant1_id, participant2_id FROM matches
     WHERE game_id = $1 AND status IN ('scheduled', 'live') AND NOT is_bye
       AND participant1_id IS NOT NULL AND participant2_id IS NOT NULL`,
    [games.scrabble.id]
  )
  const p1 = idOf.get(players[0].email)
  const candidates = ourIds.filter((id) => id !== p1 && openMatches.some((m) => (m.participant1_id === id || m.participant2_id === id) && m.participant1_id !== p1 && m.participant2_id !== p1))
  assert.ok(candidates.length, 'un joueur avec rencontre ouverte indépendante existe')
  const candidate = players.find((p) => idOf.get(p.email) === candidates[0])
  const all = await call('POST', '/registration/forfeit', {}, { authorization: `Bearer ${candidate.token}` })
  assert.equal(all.status, 200)
  assert.ok(all.body.walkovers > 0)
  // suppression bloquée après la deadline même sans match
  const delAfter = await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${r5.body.token}` })
  assert.equal(delAfter.status, 403, 'suppression impossible après la date limite')
  await asAdmin('PUT', '/settings', { registration_deadline: '2099-01-01T00:00:00Z' })
  await asAdmin('DELETE', `/games/${games.scrabble.id}/draw`)
  for (const p of players) {
    const t = (await call('POST', '/registration/access', { email: p.email, password: PASSWORD })).body.token
    await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${t}` })
  }
  const r5t = (await call('POST', '/registration/access', { email: p5.email, password: PASSWORD })).body.token
  await call('DELETE', '/registration/me', undefined, { authorization: `Bearer ${r5t}` })
})

await test('réinitialisation du mot de passe par l’admin puis changement par le participant', async () => {
  const p = (await asAdmin('GET', '/participants?search=joueur5')).body[0]
  const { password: generated } = (await asAdmin('POST', `/participants/${p.id}/reset-password`)).body
  assert.ok(generated.length >= 8)
  const { rows: pwdMails } = await pool.query("SELECT body FROM email_logs WHERE type = 'password' AND recipient = $1", [p.email])
  assert.equal(pwdMails.length, 1, 'e-mail de réinitialisation envoyé')
  assert.ok(pwdMails[0].body.includes(generated), 'le mot de passe temporaire est dans l’e-mail')
  assert.equal((await call('POST', '/registration/access', { email: p.email, password: PASSWORD })).status, 401, 'ancien mot de passe invalidé')
  const session = await call('POST', '/registration/access', { email: p.email, password: generated })
  assert.equal(session.status, 200, 'connexion avec le mot de passe généré')
  const t = session.body.token
  assert.equal((await call('PUT', '/registration/password', { current: 'mauvais', next: 'nouveaumdp2026' }, { authorization: `Bearer ${t}` })).status, 400)
  assert.equal((await call('PUT', '/registration/password', { current: generated, next: 'nouveaumdp2026' }, { authorization: `Bearer ${t}` })).status, 200)
  assert.equal((await call('POST', '/registration/access', { email: p.email, password: 'nouveaumdp2026' })).status, 200, 'connexion avec le nouveau mot de passe')
})

await test('suppression d’un participant', async () => {
  const p = (await asAdmin('GET', '/participants?search=race@')).body[0]
  assert.equal((await asAdmin('DELETE', `/participants/${p.id}`)).status, 200)
  assert.equal((await call('POST', '/registration/check', { email: 'race@gs2e.ci' })).body.exists, false)
})

// ---------- Format deux branches ----------

const branchPlayers = []
await test('branches symétriques : 9 inscrits → 9 retenus, zéro éjection, byes auto-qualifiés, graine vérifiable', async () => {
  for (let i = 1; i <= 9; i++) {
    const p = { firstName: `Branche${i}`, lastName: 'Test', email: `branche${i}@gs2e.ci`, phone: `07000010${i}0`, password: PASSWORD, gameIds: [games.dames.id] }
    const res = await call('POST', '/registration', p)
    assert.equal(res.status, 201)
    branchPlayers.push({ ...p, token: res.body.token })
  }
  const res = await asAdmin('POST', `/games/${games.dames.id}/draw`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.participants, 9, '9 retenus sur 9 — personne n est éjecté avec le format symétrique')
  assert.equal(res.body.ejected.length, 0, 'zéro éjection')
  assert.ok(res.body.seed, 'graine enregistrée')
  // preuve publique de tirage
  const proof = (await asAdmin('GET', `/games/${games.dames.id}/draw/proof`)).body
  assert.equal(proof.valid, true, 'rejeu de la graine valide')
  assert.equal(proof.ejected.length, 0)
  // publication + structure du tableau
  await asAdmin('POST', `/games/${games.dames.id}/draw/status`, { status: 'validated' })
  await asAdmin('POST', `/games/${games.dames.id}/draw/status`, { status: 'published' })
  const pub = (await call('GET', '/competitions/dames')).body
  const matches = pub.matches
  assert.ok(matches.some((m) => m.branch === 'final'), 'finale présente')
  assert.ok(matches.some((m) => m.branch === 'third'), 'petite finale présente')
  // branches symétriques : 8 slots chacune → 4+2+1 = 7 matchs par branche, même profondeur
  const roundsA = [...new Set(matches.filter((m) => m.branch === 'A').map((m) => m.round))]
  const roundsB = [...new Set(matches.filter((m) => m.branch === 'B').map((m) => m.round))]
  assert.deepEqual(roundsA, roundsB, 'les deux branches ont exactement la même profondeur — équité des finalistes')
  assert.equal(matches.filter((m) => m.branch === 'A').length, matches.filter((m) => m.branch === 'B').length, 'branches strictement symétriques')
  // les byes sont auto-qualifiés : terminés, vainqueur propagé
  const byes = matches.filter((m) => m.is_bye)
  assert.ok(byes.length > 0, '9 joueurs en 16 slots → des byes existent')
  for (const b of byes) {
    assert.equal(b.status, 'finished', 'le bye est terminé automatiquement')
    assert.ok(b.winner_id, 'le joueur seul du bye est déclaré vainqueur')
  }
  assert.ok(!matches.some((m) => m.is_bye && !m.winner_id), 'aucun bye pendant')
  assert.ok(pub.game.draw_seed, 'graine visible publiquement')
  // le dernier inscrit N EST PAS éjecté — il joue comme tout le monde
  const dash = await call('GET', '/registration/dashboard', undefined, { authorization: `Bearer ${branchPlayers[8].token}` })
  assert.notEqual(dash.body.games.find((g) => g.slug === 'dames').situation, 'ejected', 'le 9e inscrit n est plus éjecté')
})

await test('branches : propagation vainqueur ET vaincu, podium complet avec 3e place', async () => {
  let board = (await asAdmin('GET', `/games/${games.dames.id}/board`)).body
  // jouer toutes les rencontres de branches dans l'ordre des générations
  for (const round of [1, 2, 3]) {
    board = (await asAdmin('GET', `/games/${games.dames.id}/board`)).body
    for (const m of board.matches.filter((x) => ['A', 'B'].includes(x.branch) && x.round === round)) {
      if (!m.participant1_id || !m.participant2_id) continue
      const res = await asAdmin('PUT', `/matches/${m.id}/result`, { score1: 2, score2: 0 })
      assert.equal(res.status, 200, JSON.stringify(res.body))
    }
  }
  board = (await asAdmin('GET', `/games/${games.dames.id}/board`)).body
  const finale = board.matches.find((m) => m.branch === 'final')
  const third = board.matches.find((m) => m.branch === 'third')
  assert.ok(finale.participant1_id && finale.participant2_id, 'finale alimentée par les vainqueurs de branches')
  assert.ok(third.participant1_id && third.participant2_id, 'petite finale alimentée par les vaincus de branches')
  assert.ok(![finale.participant1_id, finale.participant2_id].includes(third.participant1_id), 'vainqueur et vaincu distincts')
  await asAdmin('PUT', `/matches/${finale.id}/result`, { score1: 1, score2: 0 })
  await asAdmin('PUT', `/matches/${third.id}/result`, { score1: 2, score2: 1 })
  const pub = (await call('GET', '/competitions/dames')).body
  assert.ok(pub.podium?.first, 'champion désigné')
  assert.ok(pub.podium?.second, 'finaliste désigné')
  assert.ok(pub.podium?.third, '3e place désignée grâce à la petite finale')
})

// ---------- Équipes babifoot ----------

await test('babifoot : invitations, choix mutuel automatique, exigence d équipe complète', async () => {
  const duo = []
  for (let i = 1; i <= 4; i++) {
    const p = { firstName: `Duo${i}`, lastName: 'Test', email: `duo${i}@gs2e.ci`, phone: `07000020${i}0`, password: PASSWORD, gameIds: [games.babifoot.id] }
    const res = await call('POST', '/registration', p)
    assert.equal(res.status, 201)
    const { rows: [row] } = await pool.query('SELECT id FROM participants WHERE email = $1', [p.email])
    duo.push({ ...p, id: row.id, token: res.body.token })
  }
  const auth = (t) => ({ authorization: `Bearer ${t}` })
  // duo1 invite duo2 → en attente
  const inv = await call('POST', '/registration/team/invite', { gameId: games.babifoot.id, participantId: duo[1].id }, auth(duo[0].token))
  assert.equal(inv.status, 200, JSON.stringify(inv.body))
  assert.equal(inv.body.autoformed, false)
  // duo2 voit l'invitation reçue
  const state2 = await call('GET', `/registration/team/${games.babifoot.id}`, undefined, auth(duo[1].token))
  assert.equal(state2.body.received.length, 1)
  assert.equal(state2.body.received[0].inviter_name.includes('Duo1'), true)
  // choix mutuel : duo2 invite duo1 à son tour → équipe formée automatiquement
  const mutual = await call('POST', '/registration/team/invite', { gameId: games.babifoot.id, participantId: duo[0].id }, auth(duo[1].token))
  assert.equal(mutual.body.autoformed, true, 'acceptation automatique par choix mutuel')
  // les deux ne sont plus disponibles
  const state3 = await call('GET', `/registration/team/${games.babifoot.id}`, undefined, auth(duo[2].token))
  assert.ok(state3.body.team === null, 'duo3 sans équipe')
  assert.ok(!state3.body.available.some((p) => p.name.includes('Duo1')), 'duo1 plus sélectionnable')
  assert.ok(!state3.body.available.some((p) => p.name.includes('Duo2')), 'duo2 plus sélectionnable')
  // duo3 invite duo4, duo4 accepte explicitement
  await call('POST', '/registration/team/invite', { gameId: games.babifoot.id, participantId: duo[3].id }, auth(duo[2].token))
  const state4 = await call('GET', `/registration/team/${games.babifoot.id}`, undefined, auth(duo[3].token))
  const acc = await call('POST', '/registration/team/accept', { invitationId: state4.body.received[0].id }, auth(duo[3].token))
  assert.equal(acc.status, 200)
  assert.ok(acc.body.team, 'équipe formée après acceptation')
  // impossible de réinviter quand on a déjà une équipe
  assert.equal((await call('POST', '/registration/team/invite', { gameId: games.babifoot.id, participantId: duo[2].id }, auth(duo[0].token))).status, 409)
  // duo1 quitte son équipe → duo2 se retrouve seul mais duo1 peut reformer
  assert.equal((await call('POST', '/registration/team/leave', { gameId: games.babifoot.id }, auth(duo[0].token))).status, 200)
  const orphan = await call('GET', `/registration/team/${games.babifoot.id}`, undefined, auth(duo[1].token))
  assert.equal(orphan.body.team, null, 'équipe dissoute pour les deux')
  // re-formation pour le tirage
  await call('POST', '/registration/team/invite', { gameId: games.babifoot.id, participantId: duo[0].id }, auth(duo[1].token))
  const re = await call('GET', `/registration/team/${games.babifoot.id}`, undefined, auth(duo[0].token))
  await call('POST', '/registration/team/accept', { invitationId: re.body.received[0].id }, auth(duo[0].token))
  // tirage : 2 équipes complètes → finale directe
  const draw = await asAdmin('POST', `/games/${games.babifoot.id}/draw`)
  assert.equal(draw.status, 200, JSON.stringify(draw.body))
  assert.equal(draw.body.participants, 2, '2 équipes (capitaines) retenues')
  // le match affiche la composition des équipes
  await asAdmin('POST', `/games/${games.babifoot.id}/draw/status`, { status: 'validated' })
  await asAdmin('POST', `/games/${games.babifoot.id}/draw/status`, { status: 'published' })
  const pub = (await call('GET', '/competitions/babifoot')).body
  const finale = pub.matches.find((m) => m.branch === 'final')
  assert.ok(finale.participant1_name.includes('&'), 'noms d équipe affichés (joueur & coéquipier)')
})

// ---------- Draft Call of Duty ----------

await test('call of duty : dispatching, draft à tour de rôle, équipes formées', async () => {
  const cod = []
  for (let i = 1; i <= 12; i++) {
    const p = { firstName: `Cod${i}`, lastName: 'Test', email: `cod${i}@gs2e.ci`, phone: `07000030${i}0`, password: PASSWORD, gameIds: [games['call-of-duty'].id] }
    const res = await call('POST', '/registration', p)
    assert.equal(res.status, 201)
    const { rows: [row] } = await pool.query('SELECT id FROM participants WHERE email = $1', [p.email])
    cod.push({ ...p, id: row.id, token: res.body.token })
  }
  const gameId = games['call-of-duty'].id
  // classement du dispatching : ordre d'inscription inversé (cod12 premier)
  const ranking = [...cod].reverse().map((p) => p.id)
  const rank = await asAdmin('POST', `/games/${gameId}/cod/ranking`, { ranking })
  assert.equal(rank.status, 200, JSON.stringify(rank.body))
  assert.equal(rank.body.hosts, 4, '4 hôtes pour 12 participants')
  assert.equal(rank.body.team_size, 3, 'équipes de 3')
  // démarrage de la draft
  assert.equal((await asAdmin('POST', `/games/${gameId}/cod/start`)).status, 200)
  // vue participant : le premier du classement est hôte et c'est son tour
  const firstHost = cod[11] // cod12 = 1er du dispatching
  const view = await call('GET', `/registration/cod/${gameId}`, undefined, { authorization: `Bearer ${firstHost.token}` })
  assert.equal(view.body.draft.isHost, true)
  assert.equal(view.body.draft.myTurn, true, 'le premier hôte commence')
  assert.ok(view.body.draft.available.length > 0, 'joueurs disponibles visibles à son tour')
  // un autre participant ne peut pas choisir
  const other = cod[0]
  assert.equal((await call('POST', '/registration/cod/pick', { gameId, participantId: other.id }, { authorization: `Bearer ${other.token}` })).status, 403, 'pas son tour')
  // déroulement complet : chaque hôte choisit le premier disponible à son tour
  for (let turn = 0; turn < 8; turn++) {
    const { rows: [draft] } = await pool.query('SELECT * FROM cod_drafts WHERE game_id = $1', [gameId])
    if (draft.status === 'done') break
    const { rows: [st] } = await pool.query('SELECT current_turn FROM cod_drafts WHERE id = $1', [draft.id])
    const hosts = draft.hosts
    const currentHost = hosts[st.current_turn % hosts.length]
    const { rows: [tok] } = await pool.query('SELECT id FROM participants WHERE id = $1', [currentHost])
    const player = cod.find((p) => p.id === tok.id)
    const v = await call('GET', `/registration/cod/${gameId}`, undefined, { authorization: `Bearer ${player.token}` })
    const target = v.body.draft.available[0]
    const pick = await call('POST', '/registration/cod/pick', { gameId, participantId: target.id }, { authorization: `Bearer ${player.token}` })
    assert.equal(pick.status, 200, JSON.stringify(pick.body))
  }
  const { rows: [finalDraft] } = await pool.query('SELECT status FROM cod_drafts WHERE game_id = $1', [gameId])
  assert.equal(finalDraft.status, 'done', 'draft terminée')
  const { rows: teams } = await pool.query(
    'SELECT t.id, COUNT(tm.participant_id)::int AS size FROM teams t JOIN team_members tm ON tm.team_id = t.id WHERE t.game_id = $1 GROUP BY t.id',
    [gameId]
  )
  assert.equal(teams.length, 4, '4 équipes formées')
  assert.ok(teams.every((t) => t.size === 3), '3 joueurs par équipe')
  // le tirage utilise les capitaines d'équipe
  const draw = await asAdmin('POST', `/games/${gameId}/draw`)
  assert.equal(draw.status, 200, JSON.stringify(draw.body))
  assert.equal(draw.body.participants, 4, '4 équipes en compétition')
})

// ---------- Format tables convergentes (8 AMÉRICAIN) ----------
await test('tables convergentes : tirage, propagation top-2, finale et petite finale, podium', async () => {
  // 12 joueurs → 6/6 par branche → tour 1 : 2 tables de 3 par branche
  for (let i = 1; i <= 12; i++) {
    const p = { firstName: `Table${i}`, lastName: 'Test', email: `table${i}@gs2e.ci`, phone: `07000030${i}0`, password: PASSWORD, gameIds: [games.cartes.id] }
    const res = await call('POST', '/registration', p)
    assert.equal(res.status, 201)
  }
  const res = await asAdmin('POST', `/games/${games.cartes.id}/draw`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.ejected.length, 0, 'aucune éjection en format tables')
  const board = (await asAdmin('GET', `/games/${games.cartes.id}/board`)).body
  assert.ok(board.tables, 'structure tables présente')
  assert.equal(board.tables.branches.A.length, board.tables.branches.B.length, 'branches de même profondeur')
  const round1A = board.tables.branches.A[0]
  assert.equal(round1A.length, 2, '2 tables au premier tour de la branche A')
  assert.ok(round1A.every((t) => t.players.length === 3), 'tables de 3 pour 6 joueurs')
  assert.ok(board.tables.final, 'table finale présente')
  assert.ok(board.tables.third, 'petite finale présente')

  // classement complet des 4 tables du premier tour (deux branches)
  const allRound1 = [...board.tables.branches.A[0], ...board.tables.branches.B[0]]
  for (const t of allRound1) {
    const rankings = t.players.map((p, i) => ({ participantId: p.id, rank: i + 1 }))
    const rr = await asAdmin('PUT', `/tables/${t.id}/result`, { rankings })
    assert.equal(rr.status, 200, JSON.stringify(rr.body))
  }
  // propagation : les finales de branche ont chacune 4 joueurs (2 par table × 2 tables)
  const board2 = (await asAdmin('GET', `/games/${games.cartes.id}/board`)).body
  const finalRoundA = board2.tables.branches.A[board2.tables.branches.A.length - 1]
  const finalRoundB = board2.tables.branches.B[board2.tables.branches.B.length - 1]
  assert.equal(finalRoundA[0].players.length, 4, 'finale de branche A alimentée par les 2+2 qualifiés')
  assert.equal(finalRoundB[0].players.length, 4, 'finale de branche B alimentée')
  // aucun joueur propagé deux fois
  const allFinalPlayers = [...finalRoundA[0].players, ...finalRoundB[0].players].map((p) => p.id)
  assert.equal(new Set(allFinalPlayers).size, allFinalPlayers.length, 'pas de doublon dans les propagations')

  // finales de branche → finale centrale (2+2) et petite finale (3es/4es)
  for (const t of [finalRoundA[0], finalRoundB[0]]) {
    const rankings = t.players.map((p, i) => ({ participantId: p.id, rank: i + 1 }))
    await asAdmin('PUT', `/tables/${t.id}/result`, { rankings })
  }
  const board3 = (await asAdmin('GET', `/games/${games.cartes.id}/board`)).body
  assert.equal(board3.tables.final.players.length, 4, 'finale centrale : 2 de A + 2 de B')
  assert.equal(board3.tables.third.players.length, 4, 'petite finale : les 3es/4es des deux branches')
  // finale et petite finale classées → podium complet
  await asAdmin('PUT', `/tables/${board3.tables.final.id}/result`, { rankings: board3.tables.final.players.map((p, i) => ({ participantId: p.id, rank: i + 1 })) })
  await asAdmin('PUT', `/tables/${board3.tables.third.id}/result`, { rankings: board3.tables.third.players.map((p, i) => ({ participantId: p.id, rank: i + 1 })) })
  await asAdmin('POST', `/games/${games.cartes.id}/draw/status`, { status: 'validated' })
  await asAdmin('POST', `/games/${games.cartes.id}/draw/status`, { status: 'published' })
  const pub = (await call('GET', '/competitions/cartes')).body
  assert.ok(pub.podium?.first, 'champion de table désigné')
  assert.ok(pub.podium?.second, 'vice-champion désigné')
  assert.ok(pub.podium?.third, '3e place via la petite finale')
  assert.ok(pub.tables, 'structure tables visible publiquement')
})

await app.close()
await pool.end()
console.log(`\n${passed} tests réussis`)
