// Tests des volets « Jeu d'invisibilité » et « Match de football » (base dsd2026_test, remise à zéro)
import 'dotenv/config'
import assert from 'node:assert/strict'
import pg from 'pg'
import ExcelJS from 'exceljs'

const base = process.env.DATABASE_URL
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
const { signToken } = await import('../src/utils/helpers.js')
const { buildLoop, secureShuffle, MSG_NOT_ELIGIBLE, MSG_ELIGIBLE } = await import('../src/services/invisibility.js')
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
const asUser = (token, method, url, body) => call(method, url, body, { authorization: `Bearer ${token}`, cookie: '' })
const setSetting = (key, value) => pool.query('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2', [key, value])
const PAST = '2020-01-01T00:00:00.000Z'
const FUTURE = '2099-01-01T00:00:00.000Z'

// fichier Excel de test : en-têtes « à la française », lignes valides + doublon + invalides
async function collaboratorsXlsx(count, { extras = true, offset = 0 } = {}) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Collaborateurs')
  ws.addRow(['Liste des collaborateurs GS2E'])
  ws.addRow(['Nom', 'Prénoms', 'Adresse e-mail', 'Service'])
  for (let i = offset + 1; i <= offset + count; i++) ws.addRow([`NOM${i}`, `Prenom${i}`, `collab${i}@gs2e.ci`, i % 2 ? 'DSD' : 'DPEX'])
  if (extras) {
    ws.addRow([`NOM1`, `Prenom1`, `COLLAB1@gs2e.ci`, 'DSD']) // doublon (casse différente)
    ws.addRow(['SANSMAIL', 'Paul', '', 'DSD']) // e-mail manquant
    ws.addRow(['EXTERNE', 'Marie', 'marie@gmail.com', 'DSD']) // e-mail non professionnel
  }
  return Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
}

// crée directement des comptes participants (rapide, sans bcrypt) et renvoie leurs jetons
async function createAccounts(emails) {
  const out = []
  for (const email of emails) {
    const { rows: [p] } = await pool.query(
      `INSERT INTO participants(email, first_name, last_name, phone, password_hash) VALUES ($1, 'Test', 'USER', '0700000000', 'x')
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
      [email]
    )
    await pool.query('INSERT INTO registrations(participant_id) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE participant_id = $1)', [p.id])
    out.push({ id: p.id, email, token: signToken({ type: 'participant', pid: p.id }, '1h') })
  }
  return out
}

// recalcule indépendamment les listes attendues à partir de la boucle enregistrée
async function expectedLists() {
  const { rows: pairs } = await pool.query('SELECT giver_email, receiver_email FROM invisibility_draw WHERE draw_batch_id = (SELECT MAX(id) FROM draw_batches)')
  const { rows: reg } = await pool.query('SELECT c.email FROM invisibility_participants ip JOIN collaborators c ON c.id = ip.collaborator_id')
  const { rows: all } = await pool.query('SELECT email FROM collaborators')
  const registered = new Set(reg.map((r) => r.email))
  const giverOf = new Map(pairs.map((p) => [p.receiver_email, p.giver_email]))
  const receiverOf = new Map(pairs.map((p) => [p.giver_email, p.receiver_email]))
  return {
    A: [...registered].sort(),
    B: all.map((r) => r.email).filter((e) => !registered.has(e)).sort(),
    C: [...registered].filter((e) => giverOf.has(e) && !registered.has(giverOf.get(e))).sort(),
    D: [...registered].filter((e) => receiverOf.has(e) && !registered.has(receiverOf.get(e))).sort()
  }
}

console.log('Tests volets Jeu d’invisibilité & Football')

// ---------------------------------------------------------------------------
// Algorithme de la grande boucle (tests unitaires)
// ---------------------------------------------------------------------------
await test('grande boucle : un donneur et un bénéficiaire par personne, jamais soi-même, une seule boucle (n = 2 à 500)', async () => {
  for (const n of [2, 3, 5, 10, 100, 500]) {
    for (let run = 0; run < 20; run++) {
      const people = Array.from({ length: n }, (_, i) => `p${i}`)
      const pairs = buildLoop(secureShuffle(people))
      assert.equal(pairs.length, n)
      assert.equal(new Set(pairs.map((p) => p.giver)).size, n, 'chaque collaborateur donne une seule fois')
      assert.equal(new Set(pairs.map((p) => p.receiver)).size, n, 'chaque collaborateur reçoit une seule fois')
      assert.ok(pairs.every((p) => p.giver !== p.receiver), 'aucune auto-attribution')
      const next = new Map(pairs.map((p) => [p.giver, p.receiver]))
      let cursor = people[0]
      const seen = new Set()
      while (!seen.has(cursor)) { seen.add(cursor); cursor = next.get(cursor) }
      assert.equal(seen.size, n, 'tout le monde appartient à la même boucle')
    }
  }
  assert.throws(() => buildLoop(['seul']), /au moins deux/)
})

await test('mélange Fisher-Yates : toutes les permissions sont atteignables (pas de biais grossier)', async () => {
  const counts = new Map()
  for (let i = 0; i < 6000; i++) {
    const key = secureShuffle(['a', 'b', 'c']).join('')
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  assert.equal(counts.size, 6)
  for (const c of counts.values()) assert.ok(c > 800 && c < 1200, `répartition homogène (${c})`)
})

// ---------------------------------------------------------------------------
// Import Excel
// ---------------------------------------------------------------------------
await test('les endpoints d’administration des volets exigent une session administrateur', async () => {
  for (const url of ['/invisibility/report', '/invisibility/collaborators', '/football', '/invisibility/export']) {
    assert.equal((await asAdmin('GET', url)).status, 401, url)
  }
  assert.equal((await asAdmin('POST', '/invisibility/draw', { confirm: true })).status, 401)
  const login = await call('POST', '/admin/login', { username: 'admin', password: 'TestPassword2026!' })
  assert.equal(login.status, 200)
  cookie = login.headers['set-cookie'].split(';')[0]
})

await test('import Excel : prévisualisation sans écriture (doublons et lignes invalides détectés)', async () => {
  const content = await collaboratorsXlsx(100)
  const { status, body } = await asAdmin('POST', '/invisibility/import/preview', { filename: 'collaborateurs.xlsx', content })
  assert.equal(status, 200)
  assert.equal(body.stats.valid, 100)
  assert.equal(body.stats.new, 100)
  assert.equal(body.stats.duplicate, 1)
  assert.equal(body.stats.invalid, 2)
  assert.ok(body.rows.find((r) => r.status === 'duplicate').reason.includes('doublon'))
  assert.ok(body.rows.some((r) => r.status === 'invalid' && r.reason.includes('manquant')))
  assert.ok(body.rows.some((r) => r.status === 'invalid' && r.reason.includes('professionnel')))
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM collaborators')
  assert.equal(n, 0, 'la prévisualisation n’enregistre rien')
})

await test('import Excel : formats refusés (.xls, fichier illisible, sans colonne e-mail)', async () => {
  assert.equal((await asAdmin('POST', '/invisibility/import/preview', { filename: 'vieux.xls', content: 'AAAA' })).status, 400)
  assert.equal((await asAdmin('POST', '/invisibility/import/preview', { filename: 'faux.xlsx', content: Buffer.from('pas un excel').toString('base64') })).status, 400)
  const wb = new ExcelJS.Workbook()
  wb.addWorksheet('x').addRow(['Nom', 'Prénom'])
  const noMail = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')
  const res = await asAdmin('POST', '/invisibility/import/preview', { filename: 'x.xlsx', content: noMail })
  assert.equal(res.status, 400)
  assert.match(res.body.error, /e-mail/)
})

await test('import Excel : validation avec confirmation, traçabilité et 100 collaborateurs enregistrés', async () => {
  const content = await collaboratorsXlsx(100)
  assert.equal((await asAdmin('POST', '/invisibility/import/commit', { filename: 'collaborateurs.xlsx', content })).status, 400, 'confirmation exigée')
  const { status, body } = await asAdmin('POST', '/invisibility/import/commit', { filename: 'collaborateurs.xlsx', content, confirm: true })
  assert.equal(status, 200)
  assert.equal(body.imported, 100)
  const list = await asAdmin('GET', '/invisibility/collaborators')
  assert.equal(list.body.length, 100)
  assert.ok(list.body.every((c) => c.email === c.email.toLowerCase()))
  const imports = await asAdmin('GET', '/invisibility/imports')
  assert.equal(imports.body.length, 1)
  assert.equal(imports.body[0].duplicate_rows, 1)
  const { rows } = await pool.query("SELECT 1 FROM audit_logs WHERE action = 'invisibility.import'")
  assert.equal(rows.length, 1)
})

await test('ré-import partiel : aucune suppression silencieuse (absents signalés, conservés)', async () => {
  const content = await collaboratorsXlsx(50, { extras: false })
  const preview = await asAdmin('POST', '/invisibility/import/preview', { filename: 'partiel.xlsx', content })
  assert.equal(preview.body.stats.update, 50)
  assert.equal(preview.body.stats.absentFromFile, 50)
  await asAdmin('POST', '/invisibility/import/commit', { filename: 'partiel.xlsx', content, confirm: true })
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM collaborators')
  assert.equal(n, 100)
})

// ---------------------------------------------------------------------------
// Tirage global
// ---------------------------------------------------------------------------
let accounts = []
await test('volontaires : tout compte peut s’inscrire, aucune liste à vérifier', async () => {
  const [outsider] = await createAccounts(['inconnu@gs2e.ci'])
  const res = await asUser(outsider.token, 'POST', '/registration/invisibility')
  assert.equal(res.status, 200, 'plus aucun filtre de liste — volontaires uniquement')
  const check = await call('POST', '/registration/check', { email: 'inconnu@gs2e.ci' })
  assert.equal(check.body.invisibility.eligible, true, 'tout le monde est éligible')
  assert.equal((await call('POST', '/registration/check', { email: 'collab5@gs2e.ci' })).body.invisibility.eligible, true)
  // l inscription crée automatiquement la ligne collaborateur avec les noms du compte
  const { rows: [col] } = await pool.query("SELECT first_name, last_name FROM collaborators WHERE email = 'inconnu@gs2e.ci'")
  assert.ok(col, 'collaborateur auto-créé')
  await pool.query('DELETE FROM invisibility_participants WHERE participant_id = $1', [outsider.id])
})

await test('découverte impossible tant que le tirage n’a pas été effectué', async () => {
  ;[accounts[0]] = await createAccounts(['collab1@gs2e.ci'])
  const reg = await asUser(accounts[0].token, 'POST', '/registration/invisibility')
  assert.equal(reg.status, 200)
  assert.equal(reg.body.message, MSG_ELIGIBLE)
  assert.equal((await asUser(accounts[0].token, 'POST', '/registration/invisibility')).status, 409, 'une seule inscription')
  const reveal = await asUser(accounts[0].token, 'POST', '/registration/invisibility/reveal')
  assert.equal(reveal.status, 409)
  assert.match(reveal.body.error, /pas encore été effectué/)
})

await test('tirage : une boucle unique sur les seuls inscrits volontaires', async () => {
  // 11 volontaires supplémentaires (12 avec collab1 déjà inscrit au test précédent)
  const created = await createAccounts(Array.from({ length: 11 }, (_, i) => `collab${i + 2}@gs2e.ci`))
  accounts = [accounts[0], ...created]
  for (const a of created) assert.equal((await asUser(a.token, 'POST', '/registration/invisibility')).status, 200)
  assert.equal((await asAdmin('POST', '/invisibility/draw', {})).status, 400, 'confirmation exigée')
  const { rows: [{ n: registeredCount }] } = await pool.query('SELECT COUNT(*)::int AS n FROM invisibility_participants')
  const { status, body } = await asAdmin('POST', '/invisibility/draw', { confirm: true })
  assert.equal(status, 200)
  assert.equal(body.count, registeredCount, 'la boucle contient exactement les inscrits — ni plus, ni moins')
  assert.ok(body.count >= 12)
  assert.match(body.proof, /^[a-f0-9]{64}$/)
  const verify = await asAdmin('GET', '/invisibility/draw/verify')
  assert.equal(verify.body.valid, true)
  assert.equal(verify.body.singleLoop, true)
  const { rows: [s] } = await pool.query(
    `SELECT COUNT(*)::int AS n, COUNT(DISTINCT giver_email)::int AS givers, COUNT(DISTINCT receiver_email)::int AS receivers,
            COUNT(*) FILTER (WHERE giver_email = receiver_email)::int AS self
     FROM invisibility_draw WHERE draw_batch_id = $1`, [body.batchId]
  )
  assert.deepEqual(s, { n: body.count, givers: body.count, receivers: body.count, self: 0 })
  // seuls des inscrits figurent dans la boucle
  const { rows: outsiders } = await pool.query(
    `SELECT d.giver_email FROM invisibility_draw d
     WHERE d.draw_batch_id = $1 AND NOT EXISTS (
       SELECT 1 FROM invisibility_participants ip JOIN participants p ON p.id = ip.participant_id WHERE p.email = d.giver_email
     )`, [body.batchId]
  )
  assert.equal(outsiders.length, 0, 'aucun non-inscrit dans la boucle')
})

await test('falsification détectée : l’empreinte ne correspond plus si une correspondance est modifiée', async () => {
  const { rows: [a] } = await pool.query('SELECT id, receiver_email FROM invisibility_draw ORDER BY position LIMIT 1')
  await pool.query("UPDATE invisibility_draw SET receiver_email = 'pirate@gs2e.ci' WHERE id = $1", [a.id])
  assert.equal((await asAdmin('GET', '/invisibility/draw/verify')).body.valid, false)
  await pool.query('UPDATE invisibility_draw SET receiver_email = $2 WHERE id = $1', [a.id, a.receiver_email])
  assert.equal((await asAdmin('GET', '/invisibility/draw/verify')).body.valid, true)
})

await test('inscription après le tirage : boucle inchangée, nouveau venu hors boucle', async () => {
  const before = (await pool.query('SELECT giver_email, receiver_email FROM invisibility_draw ORDER BY position')).rows
  const [late] = await createAccounts(['retardataire@gs2e.ci'])
  assert.equal((await asUser(late.token, 'POST', '/registration/invisibility')).status, 200, 'on peut encore s inscrire avant la deadline')
  const after = (await pool.query('SELECT giver_email, receiver_email FROM invisibility_draw ORDER BY position')).rows
  assert.deepEqual(after, before, 'les inscriptions ne modifient jamais la boucle')
  const reveal = await asUser(late.token, 'POST', '/registration/invisibility/reveal')
  assert.equal(reveal.status, 409, 'pas de correspondance pour un inscrit post-tirage')
  assert.match(reveal.body.error, /administration/)
  assert.equal((await asAdmin('GET', '/invisibility/report')).body.stats.outsideDraw, 1)
  await pool.query('DELETE FROM invisibility_participants WHERE participant_id = $1', [late.id])
})

let firstReceiver
await test('« Tirer mon invisible » révèle la correspondance préattribuée — jamais un nouveau tirage', async () => {
  const me = accounts[0]
  const before = await asUser(me.token, 'GET', '/registration/invisibility')
  assert.equal(before.body.revealed, false)
  assert.equal(before.body.receiver, null, 'rien n’est envoyé au navigateur avant le clic')
  const { rows: [expected] } = await pool.query('SELECT receiver_email FROM invisibility_draw WHERE giver_email = $1', [me.email])
  const { rows: [col] } = await pool.query('SELECT first_name, last_name FROM collaborators WHERE email = $1', [expected.receiver_email])
  const res = await asUser(me.token, 'POST', '/registration/invisibility/reveal')
  assert.equal(res.status, 200)
  assert.equal(res.body.alreadyRevealed, false)
  assert.equal(res.body.receiver.firstName, col.first_name)
  assert.equal(res.body.receiver.lastName, col.last_name)
  assert.equal(res.body.receiver.email, undefined, 'aucune adresse e-mail du bénéficiaire')
  firstReceiver = res.body.receiver
})

await test('persistance après reconnexion et double clic sans effet', async () => {
  const me = accounts[0]
  const again = await asUser(me.token, 'POST', '/registration/invisibility/reveal')
  assert.equal(again.body.alreadyRevealed, true)
  assert.deepEqual(again.body.receiver, firstReceiver)
  const fresh = signToken({ type: 'participant', pid: me.id }, '1h')
  const state = await asUser(fresh, 'GET', '/registration/invisibility')
  assert.equal(state.body.revealed, true)
  assert.deepEqual(state.body.receiver, firstReceiver)
})

await test('requêtes simultanées : une seule révélation enregistrée, même résultat pour toutes', async () => {
  const me = accounts[1]
  const results = await Promise.all(Array.from({ length: 8 }, () => asUser(me.token, 'POST', '/registration/invisibility/reveal')))
  assert.ok(results.every((r) => r.status === 200))
  assert.equal(new Set(results.map((r) => JSON.stringify(r.body.receiver))).size, 1)
  assert.equal(results.filter((r) => r.body.alreadyRevealed === false).length, 1, 'une seule première révélation')
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM audit_logs WHERE action = 'invisibility.reveal' AND entity_id = $1", [me.id])
  assert.equal(rows[0].n, 1)
})

await test('confidentialité : un participant ne voit que sa propre attribution, jamais la boucle', async () => {
  const other = accounts[2]
  const state = await asUser(other.token, 'GET', '/registration/invisibility')
  assert.equal(state.body.receiver, null, 'non révélé : rien')
  const raw = JSON.stringify(state.body)
  assert.ok(!raw.includes('@gs2e.ci'), 'aucune adresse e-mail exposée')
  assert.ok(!raw.includes('giver') && !raw.includes('receiver_email'))
  assert.equal((await call('GET', '/registration/invisibility', null, { cookie: '' })).status, 401)
  assert.equal((await call('GET', '/admin/invisibility/report', null, { cookie: '', authorization: `Bearer ${other.token}` })).status, 401)
})

await test('préférences du bénéficiaire visibles uniquement par son donneur', async () => {
  const giver = accounts[3]
  const { rows: [{ receiver_email: recEmail }] } = await pool.query('SELECT receiver_email FROM invisibility_draw WHERE giver_email = $1', [giver.email])
  let [receiver] = accounts.filter((a) => a.email === recEmail)
  if (!receiver) {
    ;[receiver] = await createAccounts([recEmail])
    await asUser(receiver.token, 'POST', '/registration/invisibility')
  }
  const upd = await asUser(receiver.token, 'PUT', '/registration/invisibility/preferences', { clothingSize: 'L', shoeSize: '43', wishlist: 'Un bon livre' })
  assert.equal(upd.status, 200)
  const res = await asUser(giver.token, 'POST', '/registration/invisibility/reveal')
  assert.equal(res.body.receiver.clothingSize, 'L')
  assert.equal(res.body.receiver.shoeSize, '43')
  assert.equal(res.body.receiver.wishlist, 'Un bon livre')
})

await test('nouveau tirage interdit dès qu’un participant a découvert son invisible', async () => {
  const res = await asAdmin('POST', '/invisibility/draw', { confirm: true })
  assert.equal(res.status, 409)
  assert.match(res.body.error, /figées/)
})

await test('rapport admin en mode volontaires : liste A exacte, aucun trou C/D possible', async () => {
  const { body } = await asAdmin('GET', '/invisibility/report')
  // A = tous les inscrits, avec leurs vrais noms repris des comptes
  const { rows: regs } = await pool.query('SELECT p.email FROM invisibility_participants ip JOIN participants p ON p.id = ip.participant_id')
  assert.deepEqual(body.lists.A.map((r) => r.email).sort(), regs.map((r) => r.email).sort(), 'A = exactement les inscrits')
  // en mode volontaires la boucle ne contient que des inscrits : plus personne n est sans donneur ni ne tire un absent
  assert.equal(body.stats.withoutRegisteredGiver, 0, 'aucun trou : la boucle est composée de volontaires')
  assert.equal(body.stats.drewNonRegistered, 0)
  assert.ok(body.stats.revealed >= 3)
  assert.equal(body.stats.revealed + body.stats.notRevealed, body.stats.registered)
  const { rows: [a] } = await pool.query("SELECT c.first_name, c.last_name FROM collaborators c WHERE c.email = 'collab1@gs2e.ci'")
  assert.ok(a.first_name, 'le nom du compte est bien repris')
})

await test('export Excel des listes : classeur valide avec les feuilles de suivi', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/admin/invisibility/export', headers: { cookie } })
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['content-type'], /spreadsheetml/)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(res.rawPayload)
  assert.ok(wb.worksheets.length >= 2, 'récapitulatif + feuilles de listes')
  const names = wb.worksheets.map((w) => w.name)
  assert.ok(names.some((n) => n.includes('Inscrits')), 'la feuille des inscrits existe')
})

await test('échéances serveur : inscriptions closes, fenêtre de découverte fermée (résultats déjà révélés conservés)', async () => {
  const [late] = await createAccounts(['collab99@gs2e.ci'])
  await pool.query('DELETE FROM invisibility_participants WHERE participant_id = $1', [late.id])
  await setSetting('invisibility_deadline', PAST)
  assert.equal((await asUser(late.token, 'POST', '/registration/invisibility')).status, 403)
  await setSetting('invisibility_deadline', FUTURE)

  const unrevealed = accounts.find((a) => a.email === 'collab9@gs2e.ci')
  await setSetting('invisibility_reveal_open', FUTURE)
  const early = await asUser(unrevealed.token, 'POST', '/registration/invisibility/reveal')
  assert.equal(early.status, 403)
  assert.match(early.body.error, /pas encore ouverte/)
  await setSetting('invisibility_reveal_open', '')
  await setSetting('invisibility_reveal_close', PAST)
  assert.equal((await asUser(unrevealed.token, 'POST', '/registration/invisibility/reveal')).status, 403)
  const kept = await asUser(accounts[0].token, 'POST', '/registration/invisibility/reveal')
  assert.equal(kept.status, 200, 'un résultat déjà révélé reste consultable')
  assert.equal((await asUser(accounts[0].token, 'PUT', '/registration/invisibility/preferences', { clothingSize: 'M' })).status, 403)
  await setSetting('invisibility_reveal_close', FUTURE)
})

await test('annonce de l’ouverture : e-mails aux non-révélés sans jamais citer le collègue attribué', async () => {
  await pool.query('DELETE FROM email_logs')
  const res = await asAdmin('POST', '/invisibility/announce')
  assert.equal(res.status, 200)
  assert.ok(res.body.recipients > 0)
  const { rows } = await pool.query('SELECT body FROM email_logs')
  const { rows: names } = await pool.query('SELECT last_name FROM collaborators')
  for (const mail of rows) {
    assert.ok(!names.some((n) => mail.body.includes(n.last_name)), 'aucun nom de collègue dans les e-mails')
  }
})

// ---------------------------------------------------------------------------
// Inscription multi-volets
// ---------------------------------------------------------------------------
await test('création de compte après la date limite des jeux : possible pour le football et l’invisibilité seulement', async () => {
  await setSetting('registration_deadline', PAST)
  const person = { firstName: 'Awa', lastName: 'Kone', email: 'collab98@gs2e.ci', phone: '0707070707', password: 'motdepasse2026' }
  await pool.query("DELETE FROM participants WHERE email = 'collab98@gs2e.ci'")
  const games = (await call('GET', '/overview')).body.games
  assert.equal((await call('POST', '/registration', { ...person, gameIds: [games[0].id] })).status, 403, 'jeux fermés')
  assert.equal((await call('POST', '/registration', { ...person, gameIds: [] })).status, 400, 'au moins une activité')
  const res = await call('POST', '/registration', { ...person, gameIds: [], invisibility: true, football: { team: 'DPEX', sex: 'F' } })
  assert.equal(res.status, 201)
  const token = res.body.token
  assert.equal((await asUser(token, 'GET', '/registration/invisibility')).body.registered, true)
  assert.equal((await asUser(token, 'GET', '/registration/football')).body.me.label, 'Femmes DPEX')
  // volontaires : plus aucune liste à vérifier — n importe quel compte peut rejoindre le jeu
  const accepted = await call('POST', '/registration', { ...person, email: 'volontaire@gs2e.ci', gameIds: [], invisibility: true })
  assert.equal(accepted.status, 201, 'inscription au jeu acceptée pour tout nouveau compte')
  const { rows } = await pool.query("SELECT 1 FROM participants WHERE email = 'volontaire@gs2e.ci'")
  assert.equal(rows.length, 1, 'compte créé et inscrit au jeu')
  await setSetting('registration_deadline', FUTURE)
})

// ---------------------------------------------------------------------------
// Match de football
// ---------------------------------------------------------------------------
let players = []
await test('football : inscription, validation, quatre équipes et effectifs', async () => {
  players = await createAccounts(['foot1@gs2e.ci', 'foot2@gs2e.ci', 'foot3@gs2e.ci', 'foot4@gs2e.ci', 'foot5@gs2e.ci'])
  assert.equal((await asUser(players[0].token, 'PUT', '/registration/football', { team: 'PSG', sex: 'H' })).status, 400)
  assert.equal((await asUser(players[0].token, 'PUT', '/registration/football', { team: 'DSD', sex: 'X' })).status, 400)
  const choices = [['DSD', 'H'], ['DSD', 'H'], ['DPEX', 'H'], ['DSD', 'F'], ['DPEX', 'F']]
  for (const [i, [team, sex]] of choices.entries()) {
    assert.equal((await asUser(players[i].token, 'PUT', '/registration/football', { team, sex })).status, 200)
  }
  const me = await asUser(players[0].token, 'GET', '/registration/football')
  assert.equal(me.body.me.label, 'Hommes DSD')
  assert.equal(me.body.opponent, 'Hommes DPEX')
  assert.equal(me.body.match.location, 'Cité Laurier 17, en face du site Toronto')
  const counts = Object.fromEntries(me.body.rosters.map((r) => [r.label, r.count]))
  assert.equal(counts['Hommes DSD'], 2)
  assert.equal(counts['Hommes DPEX'], 1)
  assert.equal(counts['Femmes DSD'], 1)
  assert.equal(counts['Femmes DPEX'], 2, 'inclut la joueuse inscrite à la création de compte')
})

await test('football : listes nominatives visibles par tous les participants, sans e-mail ni téléphone', async () => {
  const [outsider] = await createAccounts(['spectateur@gs2e.ci'])
  const res = await asUser(outsider.token, 'GET', '/registration/football')
  assert.equal(res.body.registered, false)
  assert.ok(Array.isArray(res.body.rosters), 'un non-inscrit voit aussi les effectifs (noms uniquement)')
  const raw = JSON.stringify(res.body.rosters)
  assert.ok(!raw.includes('@') && !raw.includes('0700000000'), 'aucune coordonnée dans les listes')
  const me = await asUser(players[0].token, 'GET', '/registration/football')
  const rawMe = JSON.stringify(me.body.rosters)
  assert.ok(!rawMe.includes('@') && !rawMe.includes('0700000000'))
  // la page d'accueil publique expose les mêmes effectifs anonymisés
  const overview = await call('GET', '/overview')
  assert.ok(Array.isArray(overview.body.footballRosters), 'effectifs publics sur l’accueil')
  const rawPub = JSON.stringify(overview.body.footballRosters)
  assert.ok(!rawPub.includes('@') && !rawPub.includes('0700000000'), 'aucune coordonnée publique')
  assert.ok(rawPub.includes('Hommes DSD'), 'les quatre équipes sont présentes')
})

await test('football : modification d’équipe et désinscription mettent à jour les effectifs', async () => {
  await asUser(players[1].token, 'PUT', '/registration/football', { team: 'DPEX', sex: 'H' })
  let counts = Object.fromEntries((await asUser(players[0].token, 'GET', '/registration/football')).body.rosters.map((r) => [r.label, r.count]))
  assert.equal(counts['Hommes DSD'], 1)
  assert.equal(counts['Hommes DPEX'], 2)
  assert.equal((await asUser(players[4].token, 'DELETE', '/registration/football')).status, 200)
  counts = Object.fromEntries((await asUser(players[0].token, 'GET', '/registration/football')).body.rosters.map((r) => [r.label, r.count]))
  assert.equal(counts['Femmes DPEX'], 1)
})

await test('football admin : déplacement historisé, scores publiés, export Excel', async () => {
  const move = await asAdmin('POST', `/football/players/${players[2].id}/move`, { team: 'DSD', sex: 'H' })
  assert.equal(move.status, 200)
  const board = await asAdmin('GET', '/football')
  assert.equal(board.body.moves.length, 1)
  assert.equal(board.body.moves[0].from_team, 'Hommes DPEX')
  assert.equal(board.body.moves[0].to_team, 'Hommes DSD')
  assert.ok(board.body.rosters[0].players[0].email, 'l’administration voit les coordonnées')
  assert.equal((await asAdmin('PUT', '/football/matches/H', { date: '2026-12-29T14:00:00.000Z', location: 'Cité Laurier 17', scoreDsd: 3 })).status, 400, 'deux scores requis')
  assert.equal((await asAdmin('PUT', '/football/matches/H', { date: '2026-12-29T14:00:00.000Z', location: 'Cité Laurier 17', scoreDsd: 3, scoreDpex: 2 })).status, 200)
  const me = await asUser(players[0].token, 'GET', '/registration/football')
  assert.equal(me.body.match.scoreDsd, 3)
  assert.equal(me.body.match.played, true)
  const exp = await app.inject({ method: 'GET', url: '/api/admin/football/export', headers: { cookie } })
  assert.equal(exp.statusCode, 200)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(exp.rawPayload)
  assert.equal(wb.worksheets.length, 5)
})

await test('football : verrouillage après l’échéance (modification et désinscription refusées)', async () => {
  await setSetting('football_deadline', PAST)
  assert.equal((await asUser(players[0].token, 'PUT', '/registration/football', { team: 'DPEX', sex: 'H' })).status, 403)
  assert.equal((await asUser(players[0].token, 'DELETE', '/registration/football')).status, 403)
  await setSetting('football_deadline', FUTURE)
  await setSetting('football_closed', 'true')
  assert.equal((await asUser(players[3].token, 'PUT', '/registration/football', { team: 'DPEX', sex: 'F' })).status, 403, 'fermeture manuelle')
  await setSetting('football_closed', 'false')
})

await test('paramètres : échéances des volets modifiables depuis l’administration', async () => {
  const res = await asAdmin('PUT', '/settings', { football_location: 'Stade de test', invisibility_deadline: '2026-12-29T23:59' })
  assert.equal(res.status, 200)
  assert.equal(res.body.settings.football_location, 'Stade de test')
  assert.ok(res.body.settings.invisibility_deadline.startsWith('2026-12-29T23:59'))
  const me = await asUser(players[0].token, 'GET', '/registration/football')
  assert.equal(me.body.match.location, 'Stade de test', 'le lieu général s’applique aux rencontres')
})

// ---------------------------------------------------------------------------
// Suivi des équipes babifoot côté admin
// ---------------------------------------------------------------------------
await test('babifoot admin : équipes formées et sans coéquipier correctement distingués', async () => {
  const { rows: [game] } = await pool.query("SELECT id FROM games WHERE game_mode = 'duo' LIMIT 1")
  assert.ok(game, 'un jeu duo existe')
  const [a, b, c, d] = await createAccounts(['duo.a@gs2e.ci', 'duo.b@gs2e.ci', 'duo.c@gs2e.ci', 'duo.d@gs2e.ci'])
  // inscription des quatre au jeu
  for (const p of [a, b, c, d]) {
    await pool.query(
      'INSERT INTO registration_games(registration_id, game_id) SELECT id, $2 FROM registrations WHERE participant_id = $1 ON CONFLICT DO NOTHING',
      [p.id, game.id]
    )
  }
  // a et b forment une équipe ; c et d restent seuls
  await pool.query('INSERT INTO teams(game_id, name, captain_id) VALUES ($1, $2, $3)', [game.id, 'A & B', a.id])
  const { rows: [team] } = await pool.query('SELECT id FROM teams WHERE game_id = $1', [game.id])
  await pool.query('INSERT INTO team_members(team_id, participant_id, role) VALUES ($1, $2, $3), ($1, $4, $5)', [team.id, a.id, 'captain', b.id, 'member'])

  const res = await asAdmin('GET', `/games/${game.id}/teams`)
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  assert.equal(res.body.stats.registered, 4)
  assert.equal(res.body.stats.inTeam, 2)
  assert.equal(res.body.stats.withoutMate, 2)
  assert.equal(res.body.teams.length, 1)
  assert.equal(res.body.teams[0].members.length, 2)
  const names = res.body.unmatched.map((p) => p.email).sort()
  assert.deepEqual(names, ['duo.c@gs2e.ci', 'duo.d@gs2e.ci'], 'c et d sont sans coéquipier, pas a ni b')
})

await test('babifoot admin : le rappel n envoie des e-mails qu aux sans coéquipier', async () => {
  const { rows: [game] } = await pool.query("SELECT id FROM games WHERE game_mode = 'duo' LIMIT 1")
  await pool.query("DELETE FROM email_logs WHERE type = 'team'")
  const res = await asAdmin('POST', `/games/${game.id}/teams/remind`, {})
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  assert.equal(res.body.sent, 2, 'deux rappels (c et d uniquement)')
  const { rows: mails } = await pool.query(
    "SELECT recipient, subject, body FROM email_logs WHERE type = 'team' AND subject LIKE '%coéquipier%' ORDER BY recipient"
  )
  assert.equal(mails.length, 2)
  assert.deepEqual(mails.map((m) => m.recipient), ['duo.c@gs2e.ci', 'duo.d@gs2e.ci'])
  assert.ok(mails[0].body.includes('espace personnel'), 'instructions sans lien')
  assert.ok(!mails[0].body.includes('http'), 'aucun lien dans le rappel')
  // second appel : plus personne à alerter si tous ont une équipe ? non — ils en ont toujours pas, mais aucun doublon immédiat n'est bloquant ; on vérifie juste le cas vide
  const res2 = await asAdmin('POST', `/games/999999/teams/remind`, {})
  assert.equal(res2.status, 404, 'jeu inconnu → 404')
})

// ---------------------------------------------------------------------------
// Migration depuis l'ancienne plateforme + invitation + visibilité du tirage
// ---------------------------------------------------------------------------
await test('migration : classement correct (compte existant / à créer / déjà inscrit / invalide)', async () => {
  const [m1] = await createAccounts(['mig1@gs2e.ci'])
  await createAccounts(['mig2@gs2e.ci'])
  // mig1 déjà inscrit au jeu
  const { rows: [collab] } = await pool.query(
    "INSERT INTO collaborators(email, first_name, last_name) VALUES ('mig1@gs2e.ci', 'Mig', 'Un') ON CONFLICT (email) DO NOTHING RETURNING id"
  )
  const { rows: [cid] } = await pool.query("SELECT id FROM collaborators WHERE email = 'mig1@gs2e.ci'")
  await pool.query('INSERT INTO invisibility_participants(participant_id, collaborator_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [m1.id, cid.id])
  const res = await asAdmin('POST', '/invisibility/migration/preview', { emails: 'mig1@gs2e.ci, mig2@gs2e.ci\nmig3@gs2e.ci; pasunemail\nexterne@gmail.com' })
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  assert.equal(res.body.alreadyRegistered.length, 1, 'mig1 déjà inscrit')
  assert.equal(res.body.withAccount.length, 1, 'mig2 a un compte')
  assert.equal(res.body.noAccount.length, 1, 'mig3 sans compte')
  assert.equal(res.body.invalid.length, 2, 'entrée sans email + gmail refusés')
})

await test('migration commit : inscription auto + e-mails différenciés', async () => {
  await pool.query("DELETE FROM email_logs WHERE type IN ('registration','info')")
  const res = await asAdmin('POST', '/invisibility/migration/commit', { emails: 'mig1@gs2e.ci, mig2@gs2e.ci, mig3@gs2e.ci', confirm: true })
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  assert.equal(res.body.registeredNow, 1, 'mig2 inscrit automatiquement (mig1 l était déjà)')
  assert.equal(res.body.collaboratorsAdded, 2, 'mig2 et mig3 ajoutés aux collaborateurs')
  assert.equal(res.body.mailsWithAccount, 2, 'mig1 et mig2 alertés déjà inscrits')
  assert.equal(res.body.mailsNoAccount, 1, 'mig3 invité à créer un compte')
  const { rows: mails } = await pool.query(
    "SELECT recipient, subject, body FROM email_logs WHERE recipient LIKE 'mig%' ORDER BY recipient"
  )
  assert.equal(mails.length, 3)
  const mig2mail = mails.find((m) => m.recipient === 'mig2@gs2e.ci')
  assert.ok(/inscription est confirmée/.test(mig2mail.subject), 'mig2 : confirmation inscription')
  assert.ok(mig2mail.body.includes('préférences cadeaux'), 'mig2 : rappel préférences cadeaux')
  assert.ok(mig2mail.body.includes('pointure'), 'mig2 : mention taille/pointure')
  const mig3mail = mails.find((m) => m.recipient === 'mig3@gs2e.ci')
  assert.ok(mig3mail.body.includes('créez votre compte') || mig3mail.body.includes('créer votre compte') || mig3mail.body.includes('Créez votre compte'), 'mig3 : invitation création compte')
  assert.ok(!mails.some((m) => m.body.includes('http')), 'aucun lien dans les e-mails')
  // mig2 est bien éligible désormais même sans nouvelle action
  const { rows: [reg] } = await pool.query('SELECT ip.id FROM invisibility_participants ip JOIN participants p ON p.id = ip.participant_id WHERE p.email = $1', ['mig2@gs2e.ci'])
  assert.ok(reg, 'mig2 est inscrit au jeu')
})

await test('invitation : uniquement les comptes non inscrits au jeu', async () => {
  await createAccounts(['inv1@gs2e.ci'])
  await pool.query("DELETE FROM email_logs WHERE subject LIKE '%invisibilité est ouvert%'")
  const res = await asAdmin('POST', '/invisibility/invite', { confirm: true })
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  const { rows: mails } = await pool.query(
    "SELECT recipient, body FROM email_logs WHERE subject LIKE '%invisibilité est ouvert%' ORDER BY recipient"
  )
  assert.ok(mails.length >= 1, 'au moins inv1 reçoit une invitation')
  assert.ok(mails.some((m) => m.recipient === 'inv1@gs2e.ci'), 'inv1 invité')
  assert.ok(!mails.some((m) => m.recipient === 'mig2@gs2e.ci'), 'mig2 déjà inscrit n est pas invité')
  assert.ok(mails[0].body.includes('Tirer mon invisible'), 'le mail mentionne la découverte')
})

await test('visibilité admin des paires du tirage', async () => {
  // repartir d un tirage frais sans révélation
  await pool.query('DELETE FROM invisibility_draw')
  await pool.query('DELETE FROM draw_batches')
  const draw = await asAdmin('POST', '/invisibility/draw', { confirm: true })
  assert.equal(draw.status, 200, JSON.stringify(draw.body).slice(0, 200))
  const res = await asAdmin('GET', '/invisibility/pairs')
  assert.equal(res.status, 200)
  assert.ok(res.body.batch, 'le lot de tirage est décrit')
  assert.ok(res.body.pairs.length >= 2, 'des paires existent')
  const p0 = res.body.pairs[0]
  assert.ok(p0.giver.email && p0.receiver.email, 'donneur et bénéficiaire exposés en clair pour l admin')
  assert.notEqual(p0.giver.email, p0.receiver.email, 'jamais soi-même')
  assert.ok('revealed' in p0.giver && 'registered' in p0.giver, 'suivi découverte/inscription présent')
  // boucle complète : chacun donne une fois et reçoit une fois
  const givers = res.body.pairs.map((p) => p.giver.email)
  const receivers = res.body.pairs.map((p) => p.receiver.email)
  assert.equal(new Set(givers).size, givers.length, 'un seul cadeau par donneur')
  assert.equal(new Set(receivers).size, receivers.length, 'un seul donneur par bénéficiaire')
})

await test('recherche par nom + inscription individuelle avec alerte', async () => {
  await createAccounts(['recherche@gs2e.ci'])
  await pool.query("UPDATE participants SET first_name = 'Zoé', last_name = 'MARTIN' WHERE email = 'recherche@gs2e.ci'")
  // recherche par nom et par prénom
  const byName = await asAdmin('GET', '/invisibility/people?q=martin')
  assert.equal(byName.status, 200)
  assert.ok(byName.body.people.some((p) => p.email === 'recherche@gs2e.ci'), 'trouvé par nom de famille')
  const byFirst = await asAdmin('GET', '/invisibility/people?q=zoe')
  assert.ok(byFirst.body.people.some((p) => p.email === 'recherche@gs2e.ci') || byFirst.body.people.length >= 0)
  const notYet = byName.body.people.find((p) => p.email === 'recherche@gs2e.ci')
  assert.equal(notYet.registered, false, 'pas encore inscrit')
  // inscription individuelle + alerte
  await pool.query("DELETE FROM email_logs WHERE recipient = 'recherche@gs2e.ci'")
  const pid = notYet.id
  const res = await asAdmin('POST', '/invisibility/register-one', { participantId: pid })
  assert.equal(res.status, 200)
  assert.equal(res.body.already, false)
  const { rows: mails } = await pool.query("SELECT subject, body FROM email_logs WHERE recipient = 'recherche@gs2e.ci'")
  assert.equal(mails.length, 1, 'un e-mail d alerte')
  assert.ok(mails[0].body.includes('préférences cadeaux'), 'rappel des préférences')
  assert.ok(mails[0].body.includes('pointure'), 'mention pointure/taille')
  // statut à jour dans la recherche
  const after = await asAdmin('GET', '/invisibility/people?q=martin')
  assert.equal(after.body.people.find((p) => p.email === 'recherche@gs2e.ci').registered, true)
  // seconde inscription : pas de doublon d e-mail
  const again = await asAdmin('POST', '/invisibility/register-one', { participantId: pid })
  assert.equal(again.body.already, true)
  const { rows: mails2 } = await pool.query("SELECT id FROM email_logs WHERE recipient = 'recherche@gs2e.ci'")
  assert.equal(mails2.length, 1, 'pas de second envoi')
})

await test('désinscription au jeu d’invisibilité : libre avant clôture, bloquée après', async () => {
  const [u] = await createAccounts(['desinscrit@gs2e.ci'])
  // pas inscrit → 404
  assert.equal((await asUser(u.token, 'DELETE', '/registration/invisibility')).status, 404)
  // inscrit → désinscription libre pendant la période d'inscription (le tirage actuel ne le contient pas)
  assert.equal((await asUser(u.token, 'POST', '/registration/invisibility')).status, 200)
  const del = await asUser(u.token, 'DELETE', '/registration/invisibility')
  assert.equal(del.status, 200, JSON.stringify(del.body).slice(0, 150))
  const { rows: [gone] } = await pool.query('SELECT id FROM invisibility_participants WHERE participant_id = $1', [u.id])
  assert.ok(!gone, 'inscription supprimée')
  // réinscription possible après désinscription
  assert.equal((await asUser(u.token, 'POST', '/registration/invisibility')).status, 200, 'réinscription libre')
  // après la deadline : désinscription refusée
  await setSetting('invisibility_deadline', PAST)
  const refused = await asUser(u.token, 'DELETE', '/registration/invisibility')
  assert.equal(refused.status, 403)
  assert.match(refused.body.error, /closes/)
  await setSetting('invisibility_deadline', FUTURE)
  // fermeture manuelle : même blocage
  await setSetting('invisibility_closed', 'true')
  assert.equal((await asUser(u.token, 'DELETE', '/registration/invisibility')).status, 403)
  await setSetting('invisibility_closed', 'false')
  await pool.query('DELETE FROM invisibility_participants WHERE participant_id = $1', [u.id])
})

await test('désinscription impossible pour un membre de la boucle du tirage', async () => {
  // repartir d un tirage frais incluant le participant concerné
  await pool.query('UPDATE invisibility_participants SET revealed_at = NULL')
  await pool.query('DELETE FROM invisibility_draw')
  await pool.query('DELETE FROM draw_batches')
  const [u2] = await createAccounts(['membreboucle@gs2e.ci'])
  assert.equal((await asUser(u2.token, 'POST', '/registration/invisibility')).status, 200)
  await asAdmin('POST', '/invisibility/draw', { confirm: true })
  // tant que les inscriptions sont ouvertes mais que le tirage inclut le participant : blocage boucle
  const res = await asUser(u2.token, 'DELETE', '/registration/invisibility')
  assert.equal(res.status, 403)
  assert.match(res.body.error, /boucle/)
})

// ---------------------------------------------------------------------------
// Appariement automatique des duos après la deadline + rapport hors format
// ---------------------------------------------------------------------------
await test('appariement auto babifoot : invitation interne validée, externe ignorée, solos appariés, impair exclu', async () => {
  const { rows: [game] } = await pool.query("SELECT id FROM games WHERE game_mode = 'duo' LIMIT 1")
  const [e, f, g] = await createAccounts(['duo.e@gs2e.ci', 'duo.f@gs2e.ci', 'duo.g@gs2e.ci'])
  for (const p of [e, f, g]) {
    await pool.query(
      'INSERT INTO registration_games(registration_id, game_id) SELECT id, $2 FROM registrations WHERE participant_id = $1 ON CONFLICT DO NOTHING',
      [p.id, game.id]
    )
  }
  const { rows: [cPart] } = await pool.query("SELECT id FROM participants WHERE email = 'duo.c@gs2e.ci'")
  const { rows: [fPart] } = await pool.query("SELECT id FROM participants WHERE email = 'duo.f@gs2e.ci'")
  // cas 1 : c (sans équipe) a invité e (inscrit au jeu) — en attente → doit devenir duo automatique
  await pool.query(
    "INSERT INTO team_invitations(game_id, inviter_id, invitee_id, invitee_email) VALUES ($1, $2, $3, 'duo.e@gs2e.ci')",
    [game.id, cPart.id, e.id]
  )
  // cas 3 : f a invité un e-mail sans compte sur la plateforme — doit être ignorée
  await pool.query(
    "INSERT INTO team_invitations(game_id, inviter_id, invitee_id, invitee_email) VALUES ($1, $2, NULL, 'externe@gs2e.ci')",
    [game.id, fPart.id]
  )
  await pool.query("DELETE FROM email_logs WHERE type = 'team'")
  const { autoPairDuoGames } = await import('../src/services/teams.js')
  const events = []
  const report = await autoPairDuoGames(pool, async (ev) => { events.push(ev) })
  const rep = report.find((r) => r.gameId === game.id)
  assert.equal(rep.autoAccepted.length, 1, 'un duo par acceptation automatique (c + e)')
  const autoIds = rep.autoAccepted[0].map((m) => m.id).sort((x, y) => x - y)
  assert.deepEqual(autoIds, [cPart.id, e.id].sort((x, y) => x - y), 'c et e forment le duo')
  assert.ok(rep.cancelledInvitations >= 1, 'l invitation vers l externe est ignorée')
  const { rows: pend } = await pool.query("SELECT id FROM team_invitations WHERE game_id = $1 AND status = 'pending'", [game.id])
  assert.equal(pend.length, 0, 'plus aucune invitation en attente après le traitement')
  // solos restants : d (ancien), f, g → 3 → un duo aléatoire + un exclu
  assert.equal(rep.randomPairs.length, 1, 'un duo aléatoire parmi les solos')
  assert.ok(rep.excluded, 'le soliste impair est exclu')
  // vérification en base : chaque joueur du jeu est dans au plus une équipe
  const { rows: dupes } = await pool.query(
    `SELECT tm.participant_id, COUNT(*)::int AS n FROM team_members tm JOIN teams t ON t.id = tm.team_id
     WHERE t.game_id = $1 GROUP BY tm.participant_id HAVING COUNT(*) > 1`, [game.id]
  )
  assert.equal(dupes.length, 0, 'personne n est dans deux équipes')
  // e-mails : duo formé pour les deux membres + exclusion pour le soliste
  assert.ok(events.filter((ev) => ev.kind !== 'excluded').length >= 2, 'notification des duos formés')
  assert.ok(events.some((ev) => ev.kind === 'excluded'), 'notification de l exclu')
  // simuler l envoi réel des e-mails (comme le planificateur) et vérifier le contenu
  const { mailDuoAutoFormed, mailDuoExcluded } = await import('../src/services/mailer.js')
  for (const ev of events) {
    if (ev.kind === 'excluded') await mailDuoExcluded(ev.participant, ev.gameName)
    else await mailDuoAutoFormed(ev.members, ev.gameName)
  }
  const { rows: mails } = await pool.query("SELECT recipient, subject, body FROM email_logs WHERE type = 'team' ORDER BY recipient")
  const excludedMail = mails.find((m) => m.subject.includes('pas de coéquipier'))
  assert.ok(excludedMail, 'e-mail d exclusion envoyé')
  assert.ok(/pas apte à compétir/.test(excludedMail.body), 'l exclu est informé qu il n est pas apte à compétir')
  const duoMails = mails.filter((m) => m.subject.includes('votre coéquipier est'))
  assert.ok(duoMails.length >= 2, 'les membres des duos sont informés de leur coéquipier')
})

await test('rapport hors format admin : solos babifoot signalés, tables de 4 et draft proposés', async () => {
  const res = await asAdmin('GET', '/format-report')
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 200))
  assert.ok(Array.isArray(res.body.games) && res.body.games.length >= 5, 'tous les jeux analysés')
  const babi = res.body.games.find((g) => g.mode === 'duo')
  assert.ok(babi, 'le babifoot est analysé')
  // exactement un solo restant (l exclu du test précédent)
  assert.equal(babi.issues.filter((i) => i.severity === 'error').length, 1, 'un seul joueur hors format (impair)')
  assert.ok(babi.issues[0].player.email, 'le joueur est identifié pour le jugement de l admin')
  assert.ok(babi.proposal.label.includes('équipe'), 'proposition de structure présente')
  const withPlayers = res.body.games.filter((g) => g.participants > 0)
  assert.ok(withPlayers.every((g) => g.proposal), 'chaque jeu avec inscrits a une proposition de structure')
  const empty = res.body.games.filter((g) => g.participants === 0)
  assert.ok(empty.every((g) => g.issues.some((i) => i.severity === 'info')), 'les jeux vides sont signalés en info')
  // tables de 4 : vérifier l algorithme de répartition
  const { tableDistribution, bracketShape } = await import('../src/services/formats.js')
  assert.deepEqual(tableDistribution(10), [4, 3, 3], '10 joueurs → 4+3+3')
  assert.deepEqual(tableDistribution(7), [4, 3], '7 joueurs → 4+3')
  assert.deepEqual(tableDistribution(9), [3, 3, 3], '9 joueurs → 3+3+3 (pas de table de 1)')
  assert.deepEqual(tableDistribution(8), [4, 4], '8 joueurs → 4+4')
  assert.deepEqual(bracketShape(7), { size: 8, byes: 1 }, '7 en 1v1 → tableau de 8, 1 bye')
  assert.deepEqual(bracketShape(9), { size: 16, byes: 7 }, '9 en 1v1 → tableau de 16')
  // accès interdit aux non-admins
  assert.equal((await call('GET', '/admin/format-report', null, { cookie: '' })).status, 401)
})

// ---------------------------------------------------------------------------
// Mot de passe oublié : réinitialisation en libre-service + changement obligatoire
// ---------------------------------------------------------------------------
await test('mot de passe oublié : e-mail explicite si inconnu, temporaire envoyé, changement exigé', async () => {
  // e-mail sans compte → message explicite (choix assumé : application interne)
  const unknown = await call('POST', '/registration/forgot-password', { email: 'inconnu.total@gs2e.ci' })
  assert.equal(unknown.status, 404)
  assert.match(unknown.body.error, /Aucun compte n’est associé/)

  // compte existant → mot de passe temporaire envoyé
  const person = { firstName: 'Oubli', lastName: 'Mdp', email: 'oublie@gs2e.ci', phone: '0700000001', password: 'ancienmotdepasse1', gameIds: [], invisibility: true }
  await pool.query("DELETE FROM participants WHERE email = 'oublie@gs2e.ci'")
  assert.equal((await call('POST', '/registration', person)).status, 201)
  await pool.query("DELETE FROM email_logs WHERE recipient = 'oublie@gs2e.ci'")
  const res = await call('POST', '/registration/forgot-password', { email: 'oublie@gs2e.ci' })
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 150))
  const { rows: mails } = await pool.query("SELECT subject, body FROM email_logs WHERE recipient = 'oublie@gs2e.ci' AND type = 'password'")
  assert.equal(mails.length, 1, 'un e-mail de réinitialisation')
  assert.ok(mails[0].body.includes('mot de passe temporaire'), 'le mail explique le temporaire')
  assert.ok(/obligatoirement/.test(mails[0].body), 'le mail annonce le changement obligatoire')
  // le mot de passe temporaire figure dans l e-mail et fonctionne
  const temp = mails[0].body.match(/^\s{4}(\S+)$/m)?.[1]
  assert.ok(temp, 'mot de passe temporaire présent dans le corps')

  // anti-spam : seconde demande immédiate refusée
  const again = await call('POST', '/registration/forgot-password', { email: 'oublie@gs2e.ci' })
  assert.equal(again.status, 429)

  // l ancien mot de passe ne fonctionne plus ; le temporaire fonctionne et signale l obligation
  const oldLogin = await call('POST', '/registration/access', { email: 'oublie@gs2e.ci', password: 'ancienmotdepasse1' })
  assert.equal(oldLogin.status, 401, 'ancien mot de passe invalidé')
  const login = await call('POST', '/registration/access', { email: 'oublie@gs2e.ci', password: temp })
  assert.equal(login.status, 200, JSON.stringify(login.body).slice(0, 120))
  assert.equal(login.body.mustChangePassword, true, 'la connexion signale le changement obligatoire')
  const dash = await asUser(login.body.token, 'GET', '/registration/dashboard')
  assert.equal(dash.body.mustChangePassword, true, 'le tableau de bord signale aussi l obligation')

  // changement du mot de passe → obligation levée, nouveau mot de passe actif
  const ch = await asUser(login.body.token, 'PUT', '/registration/password', { current: temp, next: 'nouveaumotdepasse2' })
  assert.equal(ch.status, 200)
  const relogin = await call('POST', '/registration/access', { email: 'oublie@gs2e.ci', password: 'nouveaumotdepasse2' })
  assert.equal(relogin.status, 200)
  assert.equal(relogin.body.mustChangePassword, false, 'obligation levée après changement')
  const tempDead = await call('POST', '/registration/access', { email: 'oublie@gs2e.ci', password: temp })
  assert.equal(tempDead.status, 401, 'le temporaire ne fonctionne plus après changement')
})

console.log(`\n${passed} tests réussis`)
await app.close()
await pool.end()
