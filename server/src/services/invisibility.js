// Jeu d'invisibilité (ami invisible) — service indépendant du moteur de tournoi.
//
// Principe : un tirage global unique sur TOUTE la liste des collaborateurs importée (Excel),
// sous forme d'une grande boucle (A → B → C → … → A). Les correspondances sont figées en base ;
// le bouton « Tirer mon invisible » ne fait que RÉVÉLER la correspondance déjà attribuée.
import crypto from 'node:crypto'
import ExcelJS from 'exceljs'
import { HttpError, getSettings, isProEmail, isValidEmail, normalizeEmail, cleanText } from '../utils/helpers.js'

export const MSG_ELIGIBLE = 'Bienvenue dans le jeu d’invisibilité (Santa Secret) ! Pense à renseigner tes préférences cadeaux.'
export const MSG_NOT_ELIGIBLE = 'Désolé, ton adresse e-mail ne figure pas dans la liste des collaborateurs autorisés à participer. Rapproche-toi de l’administration si tu penses qu’il s’agit d’une erreur.'

// ---------------------------------------------------------------------------
// Échéances (Africa/Abidjan = UTC+0) — toujours évaluées côté serveur
// ---------------------------------------------------------------------------
// Le volet peut être totalement masqué côté participants (production tant que le lancement
// n'est pas autorisé) tout en restant administrable : 'false' = invisible pour les participants
export function invisibilityEnabled(settings) {
  return settings.invisibility_enabled !== 'false'
}

export function invisibilityState(settings, now = new Date()) {
  const enabled = invisibilityEnabled(settings)
  const deadline = settings.invisibility_deadline ? new Date(settings.invisibility_deadline) : null
  const open = enabled && settings.invisibility_closed !== 'true' && (!deadline || now <= deadline)
  const revealOpenAt = settings.invisibility_reveal_open ? new Date(settings.invisibility_reveal_open) : null
  const revealCloseAt = settings.invisibility_reveal_close ? new Date(settings.invisibility_reveal_close) : null
  let revealOpen = true
  let revealReason = ''
  if (revealOpenAt && now < revealOpenAt) { revealOpen = false; revealReason = 'not_yet' }
  if (revealCloseAt && now > revealCloseAt) { revealOpen = false; revealReason = 'closed' }
  return {
    enabled,
    open,
    deadline: settings.invisibility_deadline || null,
    giftDate: settings.invisibility_gift_date || '2026-12-30',
    revealOpen: enabled && revealOpen,
    revealReason: enabled ? revealReason : 'disabled',
    revealOpenAt: settings.invisibility_reveal_open || null,
    revealCloseAt: settings.invisibility_reveal_close || null,
    // préférences modifiables jusqu'à la fin des tirages
    preferencesOpen: enabled && (!revealCloseAt || now <= revealCloseAt)
  }
}

// ---------------------------------------------------------------------------
// Lecture du fichier Excel des collaborateurs
// ---------------------------------------------------------------------------
const stripAccents = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const headerKey = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]/g, '')

const HEADER_ALIASES = {
  email: ['email', 'mail', 'courriel', 'adresseemail', 'adressemail', 'adressemailprofessionnelle', 'emailprofessionnel', 'adresseelectronique', 'emailpro'],
  last_name: ['nom', 'name', 'lastname', 'nomdefamille', 'surname'],
  first_name: ['prenom', 'prenoms', 'firstname', 'givenname'],
  full_name: ['nomprenom', 'nomprenoms', 'nometprenom', 'nometprenoms', 'nomcomplet', 'fullname', 'collaborateur', 'nomsetprenoms'],
  department: ['service', 'departement', 'department', 'direction', 'entite', 'structure', 'division', 'pole']
}

// Valeur textuelle d'une cellule ExcelJS (gère hyperliens, texte enrichi, formules)
function cellText(value) {
  if (value == null) return ''
  if (typeof value === 'object') {
    if (value.text != null) return typeof value.text === 'object' ? cellText(value.text) : String(value.text)
    if (Array.isArray(value.richText)) return value.richText.map((r) => r.text).join('')
    if (value.result != null) return String(value.result)
    if (value.hyperlink) return String(value.hyperlink).replace(/^mailto:/i, '')
    if (value instanceof Date) return value.toISOString()
  }
  return String(value)
}

function detectColumns(headerCells) {
  const columns = {}
  headerCells.forEach((raw, index) => {
    const key = headerKey(raw)
    if (!key) return
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (columns[field] != null) continue
      if (aliases.includes(key) || (field === 'email' && key.includes('mail'))) { columns[field] = index; break }
    }
  })
  return columns
}

function parseCsv(text) {
  const firstLine = text.split(/\r?\n/)[0] || ''
  const sep = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ','
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

async function readSheetRows(buffer, filename) {
  const lower = String(filename || '').toLowerCase()
  if (lower.endsWith('.xls')) {
    throw new HttpError(400, 'Le format .xls (Excel 97-2003) n’est pas pris en charge. Ouvre le fichier dans Excel puis « Enregistrer sous » au format .xlsx, et importe-le à nouveau.')
  }
  if (lower.endsWith('.csv')) {
    return parseCsv(buffer.toString('utf8').replace(/^\uFEFF/, ''))
  }
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer)
  } catch {
    throw new HttpError(400, 'Fichier illisible : vérifie qu’il s’agit bien d’un classeur Excel .xlsx valide.')
  }
  // première feuille contenant des données
  const sheet = workbook.worksheets.find((ws) => ws.actualRowCount > 0)
  if (!sheet) throw new HttpError(400, 'Le fichier ne contient aucune donnée.')
  const rows = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = []
    for (let c = 1; c <= row.cellCount; c++) values.push(cellText(row.getCell(c).value).trim())
    rows.push(values)
  })
  return rows
}

// Analyse complète du fichier : aucune écriture en base (prévisualisation)
export async function parseCollaboratorsFile(buffer, filename, db) {
  const rawRows = (await readSheetRows(buffer, filename)).filter((r) => r.some((v) => String(v).trim()))
  if (!rawRows.length) throw new HttpError(400, 'Le fichier ne contient aucune donnée.')

  // l'en-tête est la première ligne parmi les 10 premières qui contient une colonne e-mail
  let headerIndex = -1
  let columns = {}
  for (let i = 0; i < Math.min(10, rawRows.length); i++) {
    const detected = detectColumns(rawRows[i])
    if (detected.email != null) { headerIndex = i; columns = detected; break }
  }
  if (headerIndex < 0) {
    throw new HttpError(400, 'Colonne e-mail introuvable. Le fichier doit contenir une ligne d’en-tête avec au minimum les colonnes Nom, Prénom et E-mail.')
  }
  if (columns.last_name == null && columns.first_name == null && columns.full_name == null) {
    throw new HttpError(400, 'Colonnes Nom et Prénom introuvables dans l’en-tête du fichier.')
  }

  const { rows: existing } = await db.query('SELECT email FROM collaborators')
  const existingSet = new Set(existing.map((r) => r.email))
  const seen = new Map()
  const rows = []

  rawRows.slice(headerIndex + 1).forEach((cells, i) => {
    const line = headerIndex + i + 2
    const get = (field) => (columns[field] != null ? cleanText(cells[columns[field]], 120) : '')
    let firstName = get('first_name')
    let lastName = get('last_name')
    if ((!firstName || !lastName) && columns.full_name != null) {
      const parts = get('full_name').split(/\s+/).filter(Boolean)
      if (!lastName) lastName = parts.shift() || ''
      if (!firstName) firstName = parts.join(' ')
    }
    const email = normalizeEmail(get('email'))
    const row = { line, last_name: lastName, first_name: firstName, email, department: get('department') }

    const problems = []
    if (!email) problems.push('e-mail manquant')
    else if (!isProEmail(email)) problems.push('e-mail invalide ou non professionnel (@gs2e.ci)')
    if (!lastName) problems.push('nom manquant')
    if (!firstName) problems.push('prénom manquant')

    if (problems.length) {
      row.status = 'invalid'
      row.reason = problems.join(', ')
    } else if (seen.has(email)) {
      row.status = 'duplicate'
      row.reason = `doublon de la ligne ${seen.get(email)}`
    } else {
      seen.set(email, line)
      row.status = existingSet.has(email) ? 'update' : 'new'
    }
    rows.push(row)
  })

  const count = (status) => rows.filter((r) => r.status === status).length
  const fileEmails = new Set(rows.filter((r) => r.status === 'new' || r.status === 'update').map((r) => r.email))
  const missing = [...existingSet].filter((e) => !fileEmails.has(e))
  return {
    filename: cleanText(filename, 200),
    rows,
    stats: {
      total: rows.length,
      valid: count('new') + count('update'),
      new: count('new'),
      update: count('update'),
      duplicate: count('duplicate'),
      invalid: count('invalid'),
      // présents en base mais absents du nouveau fichier : conservés, jamais supprimés silencieusement
      absentFromFile: missing.length
    }
  }
}

// Enregistrement définitif : ajout / mise à jour uniquement, aucune suppression
export async function commitCollaborators(db, parsed, actor) {
  const valid = parsed.rows.filter((r) => r.status === 'new' || r.status === 'update')
  if (!valid.length) throw new HttpError(400, 'Aucune ligne valide à importer.')
  const { rows: [batch] } = await db.query(
    `INSERT INTO import_batches(filename, total_rows, valid_rows, duplicate_rows, invalid_rows, imported_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
    [parsed.filename, parsed.stats.total, valid.length, parsed.stats.duplicate, parsed.stats.invalid, actor]
  )
  for (const r of valid) {
    await db.query(
      `INSERT INTO collaborators(email, first_name, last_name, department, import_batch_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
         department = EXCLUDED.department, import_batch_id = EXCLUDED.import_batch_id`,
      [r.email, r.first_name, r.last_name, r.department, batch.id]
    )
  }
  return { batchId: batch.id, imported: valid.length, created: parsed.stats.new, updated: parsed.stats.update }
}

// ---------------------------------------------------------------------------
// Tirage global : une seule grande boucle
// ---------------------------------------------------------------------------

// Fisher-Yates avec générateur cryptographiquement sûr
export function secureShuffle(items, randomInt = crypto.randomInt) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Boucle circulaire : chaque élément offre au suivant, le dernier au premier
export function buildLoop(shuffled) {
  if (shuffled.length < 2) throw new HttpError(400, 'Il faut au moins deux collaborateurs pour effectuer le tirage.')
  return shuffled.map((giver, i) => ({ giver, receiver: shuffled[(i + 1) % shuffled.length], position: i }))
}

// Empreinte d'intégrité : SHA-256(sel secret | paires ordonnées par position)
export function drawProof(pairs, salt) {
  const payload = pairs
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((p) => `${p.position}:${p.giver}>${p.receiver}`)
    .join('\n')
  return crypto.createHash('sha256').update(`${salt}|${payload}`).digest('hex')
}

export async function activeBatch(db) {
  const { rows } = await db.query('SELECT * FROM draw_batches ORDER BY id DESC LIMIT 1')
  return rows[0] || null
}

export async function generateDraw(db, actor) {
  // verrou applicatif : deux générations simultanées sont impossibles
  await db.query("SELECT pg_advisory_xact_lock(hashtext('invisibility_draw'))")
  const current = await activeBatch(db)
  if (current) {
    const { rows: [{ revealed }] } = await db.query(
      'SELECT COUNT(*)::int AS revealed FROM invisibility_participants WHERE revealed_at IS NOT NULL'
    )
    if (revealed > 0) {
      throw new HttpError(409, `Impossible de refaire le tirage : ${revealed} participant(s) ont déjà découvert leur invisible. Les correspondances sont définitivement figées.`)
    }
  }
  // volontaires uniquement : la boucle ne contient que les inscrits au jeu — aucun trou à gérer
  const { rows } = await db.query(
    `SELECT p.email FROM invisibility_participants ip
     JOIN participants p ON p.id = ip.participant_id ORDER BY ip.id`
  )
  if (rows.length < 2) throw new HttpError(409, `Impossible de tirer au sort : seulement ${rows.length} inscrit(s) — il en faut au moins 2.`)
  const pairs = buildLoop(secureShuffle(rows.map((r) => r.email)))
  const salt = crypto.randomBytes(32).toString('hex')
  const proof = drawProof(pairs, salt)
  const { rows: [batch] } = await db.query(
    'INSERT INTO draw_batches(collaborator_count, sha256_proof, salt, created_by) VALUES ($1, $2, $3, $4) RETURNING id, created_at',
    [pairs.length, proof, salt, actor]
  )
  for (const p of pairs) {
    await db.query(
      'INSERT INTO invisibility_draw(draw_batch_id, giver_email, receiver_email, position) VALUES ($1, $2, $3, $4)',
      [batch.id, p.giver, p.receiver, p.position]
    )
  }
  return { batchId: batch.id, count: pairs.length, proof, createdAt: batch.created_at, regenerated: !!current }
}

// Recalcule l'empreinte à partir des correspondances enregistrées
export async function verifyDraw(db) {
  const batch = await activeBatch(db)
  if (!batch) return { exists: false }
  const { rows } = await db.query(
    'SELECT giver_email AS giver, receiver_email AS receiver, position FROM invisibility_draw WHERE draw_batch_id = $1',
    [batch.id]
  )
  const recomputed = drawProof(rows, batch.salt)
  // contrôle structurel : une seule boucle couvrant tout le monde
  const next = new Map(rows.map((r) => [r.giver, r.receiver]))
  let cursor = rows[0]?.giver
  let steps = 0
  const visited = new Set()
  while (cursor && !visited.has(cursor)) { visited.add(cursor); cursor = next.get(cursor); steps++ }
  return {
    exists: true,
    proof: batch.sha256_proof,
    valid: recomputed === batch.sha256_proof,
    singleLoop: steps === rows.length && cursor === rows[0]?.giver,
    count: rows.length,
    createdAt: batch.created_at
  }
}

// ---------------------------------------------------------------------------
// Côté participant
// ---------------------------------------------------------------------------
async function participantEmail(db, participantId) {
  const { rows } = await db.query('SELECT id, email, first_name, last_name FROM participants WHERE id = $1', [participantId])
  if (!rows[0]) throw new HttpError(404, 'Compte introuvable')
  return rows[0]
}

export async function findCollaborator(db, email) {
  const { rows } = await db.query('SELECT * FROM collaborators WHERE email = $1', [normalizeEmail(email)])
  return rows[0] || null
}

// la structure historique exige une ligne collaborateur : elle est créée/complétée
// automatiquement à partir du compte (plus aucune liste Excel n'est exigée — volontaires uniquement)
export async function ensureCollaborator(db, { email, firstName = '', lastName = '', department = '' }) {
  const clean = normalizeEmail(email)
  const { rows: [existing] } = await db.query('SELECT * FROM collaborators WHERE email = $1', [clean])
  if (existing) {
    // complète les noms vides (migration par e-mails) avec ceux du compte si disponibles
    if ((!existing.first_name || !existing.last_name) && (firstName || lastName)) {
      await db.query(
        'UPDATE collaborators SET first_name = COALESCE(NULLIF(first_name, \'\'), $2), last_name = COALESCE(NULLIF(last_name, \'\'), $3) WHERE id = $1',
        [existing.id, firstName, lastName]
      )
    }
    return existing
  }
  const { rows: [created] } = await db.query(
    'INSERT INTO collaborators(email, first_name, last_name, department) VALUES ($1, $2, $3, $4) RETURNING *',
    [clean, firstName, lastName, department]
  )
  return created
}

export async function registerInvisibility(db, participantId, { enforceDeadline = true } = {}) {
  const settings = await getSettings(db)
  if (enforceDeadline && !invisibilityState(settings).open) {
    throw new HttpError(403, 'Les inscriptions au jeu d’invisibilité sont closes.')
  }
  const me = await participantEmail(db, participantId)
  const collaborator = await ensureCollaborator(db, { email: me.email, firstName: me.first_name, lastName: me.last_name })
  const { rowCount } = await db.query(
    `INSERT INTO invisibility_participants(participant_id, collaborator_id) VALUES ($1, $2)
     ON CONFLICT (participant_id) DO NOTHING`,
    [participantId, collaborator.id]
  )
  if (!rowCount) throw new HttpError(409, 'Tu es déjà inscrit au jeu d’invisibilité.')
  return { ok: true, message: MSG_ELIGIBLE }
}

// Informations du bénéficiaire, visibles uniquement par son donneur
async function receiverInfo(db, receiverEmail) {
  const { rows: [r] } = await db.query(
    `SELECT c.first_name, c.last_name, c.department,
            ip.clothing_size, ip.shoe_size, ip.wishlist
     FROM collaborators c
     LEFT JOIN participants p ON p.email = c.email
     LEFT JOIN invisibility_participants ip ON ip.participant_id = p.id
     WHERE c.email = $1`,
    [receiverEmail]
  )
  if (!r) return null
  return {
    firstName: r.first_name,
    lastName: r.last_name,
    department: r.department || '',
    clothingSize: r.clothing_size || '',
    shoeSize: r.shoe_size || '',
    wishlist: r.wishlist || ''
  }
}

async function assignmentFor(db, email) {
  const batch = await activeBatch(db)
  if (!batch) return { batch: null, receiverEmail: null }
  const { rows } = await db.query(
    'SELECT receiver_email FROM invisibility_draw WHERE draw_batch_id = $1 AND giver_email = $2',
    [batch.id, email]
  )
  return { batch, receiverEmail: rows[0]?.receiver_email || null }
}

export async function myInvisibility(db, participantId) {
  const settings = await getSettings(db)
  const state = invisibilityState(settings)
  const me = await participantEmail(db, participantId)
  const { rows: [reg] } = await db.query('SELECT * FROM invisibility_participants WHERE participant_id = $1', [participantId])
  // volontaires uniquement : tout détenteur de compte est éligible, plus aucune liste à vérifier
  const eligible = true
  const { rows: [{ n: registeredCount }] } = await db.query('SELECT COUNT(*)::int AS n FROM invisibility_participants')
  const out = { state, eligible, registeredCount, registered: !!reg, drawReady: false, revealed: false, receiver: null, preferences: null }
  if (!reg) {
    // retardataire ? cha�ne ind�pendante � m�me exp�rience urne, pas de fen�tre de r�v�lation
    const { lateMemberOf, lateReceiverInfo } = await import('./latewave.js')
    const lm = await lateMemberOf(db, participantId)
    if (!lm) return out
    out.registered = true
    out.lateMember = true
    out.mustAccept = !lm.accepted_at
    out.drawReady = !!lm.accepted_at
    out.hasAssignment = true
    out.preferences = { clothingSize: lm.clothing_size, shoeSize: lm.shoe_size, wishlist: lm.wishlist }
    if (lm.revealed_at && lm.accepted_at) {
      out.revealed = true
      out.revealedAt = lm.revealed_at
      out.receiver = await lateReceiverInfo(db, lm.target_participant_id)
    }
    return out
  }
  out.preferences = { clothingSize: reg.clothing_size, shoeSize: reg.shoe_size, wishlist: reg.wishlist }
  const { batch, receiverEmail } = await assignmentFor(db, me.email)
  out.drawReady = !!batch
  out.hasAssignment = !!receiverEmail
  if (reg.revealed_at && receiverEmail) {
    out.revealed = true
    out.revealedAt = reg.revealed_at
    out.receiver = await receiverInfo(db, receiverEmail)
  }
  return out
}

// Révélation : ne recalcule JAMAIS rien, se contente de dévoiler la correspondance figée
export async function revealInvisible(db, participantId) {
  const settings = await getSettings(db)
  const state = invisibilityState(settings)
  const me = await participantEmail(db, participantId)
  const { rows: [reg] } = await db.query('SELECT id, revealed_at FROM invisibility_participants WHERE participant_id = $1', [participantId])
  if (!reg) {
    // retardataire : acceptation obligatoire puis revelation immediate — pas de fenetre
    const { lateMemberOf, lateReceiverInfo } = await import('./latewave.js')
    const lm = await lateMemberOf(db, participantId)
    if (!lm) throw new HttpError(403, 'Inscris-toi d’abord au jeu d’invisibilité.')
    if (!lm.accepted_at) throw new HttpError(403, 'Complétez d’abord le formulaire d’inscription au jeu d’invisibilité.')
    let firstRevealLate = false
    if (!lm.revealed_at) {
      const { rowCount } = await db.query('UPDATE invisibility_late_members SET revealed_at = NOW() WHERE id = $1 AND revealed_at IS NULL', [lm.id])
      firstRevealLate = rowCount === 1
    }
    return { receiver: await lateReceiverInfo(db, lm.target_participant_id), alreadyRevealed: !firstRevealLate }
  }
  const { batch, receiverEmail } = await assignmentFor(db, me.email)
  if (!batch) throw new HttpError(409, 'Le tirage n’a pas encore été effectué. Reviens un peu plus tard !')
  if (!receiverEmail) throw new HttpError(409, 'Aucune correspondance ne t’a été attribuée (ajout à la liste après le tirage). Rapproche-toi de l’administration.')

  let firstReveal = false
  if (!reg.revealed_at) {
    if (!state.revealOpen) {
      throw new HttpError(403, state.revealReason === 'not_yet'
        ? 'La découverte des invisibles n’est pas encore ouverte. Patience !'
        : 'La découverte des invisibles est fermée.')
    }
    // mise à jour atomique : un double clic ou deux requêtes simultanées ne révèlent qu'une seule fois
    const { rowCount } = await db.query('UPDATE invisibility_participants SET revealed_at = NOW() WHERE id = $1 AND revealed_at IS NULL', [reg.id])
    firstReveal = rowCount === 1
  }
  return { receiver: await receiverInfo(db, receiverEmail), alreadyRevealed: !firstReveal }
}

export async function updatePreferences(db, participantId, body) {
  const settings = await getSettings(db)
  if (!invisibilityState(settings).preferencesOpen) throw new HttpError(403, 'Les préférences ne sont plus modifiables.')
  const { rowCount } = await db.query(
    `UPDATE invisibility_participants SET clothing_size = $2, shoe_size = $3, wishlist = $4 WHERE participant_id = $1`,
    [participantId, cleanText(body?.clothingSize, 20), cleanText(body?.shoeSize, 10), cleanText(body?.wishlist, 1000)]
  )
  if (!rowCount) throw new HttpError(403, 'Inscris-toi d’abord au jeu d’invisibilité.')
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Administration : statistiques et listes A / B / C / D
// ---------------------------------------------------------------------------
export async function adminReport(db) {
  const batch = await activeBatch(db)
  const batchId = batch?.id || 0

  // A — collaborateurs inscrits (noms repris des comptes si la ligne collaborateur est vide — migrations anciennes)
  const { rows: listA } = await db.query(
    `SELECT COALESCE(NULLIF(c.last_name, ''), p.last_name) AS last_name,
            COALESCE(NULLIF(c.first_name, ''), p.first_name) AS first_name,
            c.email, c.department, ip.created_at AS registered_at, ip.revealed_at,
            (d.giver_email IS NOT NULL) AS in_draw
     FROM invisibility_participants ip
     JOIN collaborators c ON c.id = ip.collaborator_id
     LEFT JOIN participants p ON p.id = ip.participant_id
     LEFT JOIN invisibility_draw d ON d.draw_batch_id = $1 AND d.giver_email = c.email
     ORDER BY last_name, first_name`,
    [batchId]
  )
  // B — collaborateurs non inscrits
  const { rows: listB } = await db.query(
    `SELECT c.last_name, c.first_name, c.email, c.department
     FROM collaborators c
     WHERE NOT EXISTS (SELECT 1 FROM invisibility_participants ip WHERE ip.collaborator_id = c.id)
     ORDER BY c.last_name, c.first_name`
  )
  // C — inscrits dont le donneur (dans la boucle) n'est pas inscrit
  const { rows: listC } = await db.query(
    `SELECT c.last_name, c.first_name, c.email, c.department, ip.revealed_at,
            g.last_name AS giver_last_name, g.first_name AS giver_first_name
     FROM invisibility_participants ip
     JOIN collaborators c ON c.id = ip.collaborator_id
     JOIN invisibility_draw d ON d.draw_batch_id = $1 AND d.receiver_email = c.email
     JOIN collaborators g ON g.email = d.giver_email
     WHERE NOT EXISTS (SELECT 1 FROM invisibility_participants ip2 WHERE ip2.collaborator_id = g.id)
     ORDER BY c.last_name, c.first_name`,
    [batchId]
  )
  // D — inscrits dont le bénéficiaire (dans la boucle) n'est pas inscrit
  const { rows: listD } = await db.query(
    `SELECT c.last_name, c.first_name, c.email, c.department, ip.revealed_at,
            r.last_name AS receiver_last_name, r.first_name AS receiver_first_name, r.department AS receiver_department
     FROM invisibility_participants ip
     JOIN collaborators c ON c.id = ip.collaborator_id
     JOIN invisibility_draw d ON d.draw_batch_id = $1 AND d.giver_email = c.email
     JOIN collaborators r ON r.email = d.receiver_email
     WHERE NOT EXISTS (SELECT 1 FROM invisibility_participants ip2 WHERE ip2.collaborator_id = r.id)
     ORDER BY c.last_name, c.first_name`,
    [batchId]
  )
  // inscrits arrivés après le tirage (hors boucle) — les simples collaborateurs non inscrits ne comptent pas
  const { rows: [{ outside }] } = await db.query(
    `SELECT COUNT(*)::int AS outside FROM collaborators c
     WHERE EXISTS (SELECT 1 FROM invisibility_participants ip WHERE ip.collaborator_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM invisibility_draw d WHERE d.draw_batch_id = $1 AND d.giver_email = c.email)`,
    [batchId]
  )
  const { rows: [{ total }] } = await db.query('SELECT COUNT(*)::int AS total FROM collaborators')
  const revealed = listA.filter((r) => r.revealed_at).length
  const settings = await getSettings(db)
  return {
    state: invisibilityState(settings),
    draw: batch ? { id: batch.id, count: batch.collaborator_count, proof: batch.sha256_proof, createdAt: batch.created_at } : null,
    stats: {
      collaborators: total,
      registered: listA.length,
      notRegistered: listB.length,
      revealed,
      notRevealed: listA.length - revealed,
      withoutRegisteredGiver: listC.length,
      drewNonRegistered: listD.length,
      outsideDraw: batch ? outside : 0
    },
    lists: { A: listA, B: listB, C: listC, D: listD }
  }
}

const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('fr-FR', { timeZone: 'Africa/Abidjan' }) : '')
const yesNo = (v) => (v ? 'Oui' : 'Non')

export const LIST_DEFINITIONS = {
  A: {
    title: 'A - Inscrits',
    columns: [
      { header: 'Nom', key: 'last_name', width: 22 }, { header: 'Prénom', key: 'first_name', width: 22 },
      { header: 'E-mail', key: 'email', width: 32 }, { header: 'Service', key: 'department', width: 22 },
      { header: 'Inscrit le', key: 'registered_at', width: 20, format: fmtDateTime },
      { header: 'A découvert son invisible', key: 'revealed_at', width: 24, format: yesNo },
      { header: 'Présent dans le tirage', key: 'in_draw', width: 22, format: yesNo }
    ]
  },
  B: {
    title: 'B - Non inscrits',
    columns: [
      { header: 'Nom', key: 'last_name', width: 22 }, { header: 'Prénom', key: 'first_name', width: 22 },
      { header: 'E-mail', key: 'email', width: 32 }, { header: 'Service', key: 'department', width: 22 }
    ]
  },
  C: {
    title: 'C - Inscrits sans donneur inscrit',
    columns: [
      { header: 'Nom', key: 'last_name', width: 22 }, { header: 'Prénom', key: 'first_name', width: 22 },
      { header: 'E-mail', key: 'email', width: 32 }, { header: 'Service', key: 'department', width: 22 },
      { header: 'A découvert son invisible', key: 'revealed_at', width: 24, format: yesNo },
      { header: 'Donneur initial (non inscrit) - Nom', key: 'giver_last_name', width: 30 },
      { header: 'Donneur initial - Prénom', key: 'giver_first_name', width: 24 }
    ]
  },
  D: {
    title: 'D - Ont tiré un non-inscrit',
    columns: [
      { header: 'Nom', key: 'last_name', width: 22 }, { header: 'Prénom', key: 'first_name', width: 22 },
      { header: 'E-mail', key: 'email', width: 32 }, { header: 'Service', key: 'department', width: 22 },
      { header: 'A découvert son invisible', key: 'revealed_at', width: 24, format: yesNo },
      { header: 'Bénéficiaire (non inscrit) - Nom', key: 'receiver_last_name', width: 30 },
      { header: 'Bénéficiaire - Prénom', key: 'receiver_first_name', width: 24 },
      { header: 'Bénéficiaire - Service', key: 'receiver_department', width: 24 }
    ]
  }
}

// Classeur Excel : une liste précise ou toutes les listes + récapitulatif
export async function exportWorkbook(report, which = 'all') {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Festivités TORONTO 2026'
  const keys = which === 'all' ? ['A', 'B', 'C', 'D'] : [which]
  if (which === 'all') {
    const summary = workbook.addWorksheet('Récapitulatif')
    summary.columns = [{ header: 'Indicateur', key: 'k', width: 52 }, { header: 'Valeur', key: 'v', width: 14 }]
    const s = report.stats
    ;[
      ['Collaborateurs dans la liste Excel', s.collaborators],
      ['Collaborateurs inscrits (liste A)', s.registered],
      ['Collaborateurs non inscrits (liste B)', s.notRegistered],
      ['Participants ayant découvert leur invisible', s.revealed],
      ['Participants n’ayant pas encore découvert leur invisible', s.notRevealed],
      ['Inscrits sans donneur parmi les inscrits (liste C)', s.withoutRegisteredGiver],
      ['Inscrits ayant tiré un non-inscrit (liste D)', s.drewNonRegistered],
      ['Collaborateurs ajoutés après le tirage (hors boucle)', s.outsideDraw]
    ].forEach(([k, v]) => summary.addRow({ k, v }))
    summary.getRow(1).font = { bold: true }
  }
  for (const key of keys) {
    const def = LIST_DEFINITIONS[key]
    if (!def) throw new HttpError(400, 'Liste inconnue')
    const ws = workbook.addWorksheet(def.title.slice(0, 31))
    ws.columns = def.columns.map(({ header, key: k, width }) => ({ header, key: k, width }))
    for (const row of report.lists[key]) {
      ws.addRow(Object.fromEntries(def.columns.map((c) => [c.key, c.format ? c.format(row[c.key]) : row[c.key] ?? ''])))
    }
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF003B20' } }
  }
  return workbook.xlsx.writeBuffer()
}


// ---------------------------------------------------------------------------
// Migration depuis l ancienne plateforme : des collaborateurs etaient deja
// inscrits au jeu d invisibilite ailleurs - on reprend leurs inscriptions ici.
// ---------------------------------------------------------------------------

// decoupe une liste d e-mails saisie librement (lignes, virgules, points-virgules)
export function parseEmailList(text) {
  const entries = String(text || "").split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)
  const seen = new Set()
  const valid = []
  const invalid = []
  for (const entry of entries) {
    const email = normalizeEmail(entry)
    if (!isValidEmail(email) || !isProEmail(email)) { invalid.push(entry); continue }
    if (seen.has(email)) continue
    seen.add(email)
    valid.push(email)
  }
  return { valid, invalid }
}

// classement sans rien ecrire : qui est deja inscrit, qui a un compte, qui doit en creer un
export async function migrationPreview(db, text) {
  const { valid, invalid } = parseEmailList(text)
  const out = { withAccount: [], noAccount: [], alreadyRegistered: [], invalid, total: valid.length }
  for (const email of valid) {
    const { rows: [p] } = await db.query('SELECT id, first_name, last_name FROM participants WHERE email = $1', [email])
    if (!p) { out.noAccount.push({ email }); continue }
    const { rows: [reg] } = await db.query('SELECT id FROM invisibility_participants WHERE participant_id = $1', [p.id])
    const item = { email, firstName: p.first_name, lastName: p.last_name }
    if (reg) out.alreadyRegistered.push(item)
    else out.withAccount.push(item)
  }
  return out
}

// migration effective : ajout des collaborateurs manquants, inscription automatique
// des titulaires de compte, puis envoi des deux types d'e-mails d'alerte
export async function commitMigration(db, text, sendMail) {
  const preview = await migrationPreview(db, text)
  const report = { ...preview, collaboratorsAdded: 0, registeredNow: 0, mailsWithAccount: 0, mailsNoAccount: 0 }
  for (const email of parseEmailList(text).valid) {
// le collaborateur devient eligible meme si son nom est inconnu (complete plus tard)
    const res = await db.query(
      `INSERT INTO collaborators(email, first_name, last_name) VALUES ($1, '', '')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [email]
    )
    if (res.rows[0]) report.collaboratorsAdded++
  }
// inscription automatique des titulaires de compte (contournement echeance : decision admin)
  const recipientsMigrated = []
  for (const item of [...preview.withAccount, ...preview.alreadyRegistered]) {
    const { rows: [p] } = await db.query('SELECT id, first_name, email FROM participants WHERE email = $1', [item.email])
    if (!p) continue
    try {
      await registerInvisibility(db, p.id, { enforceDeadline: false })
      report.registeredNow++
    } catch (err) {
      if (err.statusCode !== 409) throw err
    }
    recipientsMigrated.push(p)
  }
// e-mails envoyes via le callback pour eviter une dependance circulaire avec le mailer
  for (const p of recipientsMigrated) {
    await sendMail.migrated(p, db)
    report.mailsWithAccount++
  }
  for (const item of preview.noAccount) {
    await sendMail.invite(item.email, db)
    report.mailsNoAccount++
  }
  return report
}

// visibilite totale du tirage pour l administration : qui offre a qui, avec suivi de decouverte
export async function drawPairs(db) {
  const batch = await activeBatch(db)
  if (!batch) return { batch: null, pairs: [] }
  const { rows } = await db.query(
    `SELECT d.giver_email, d.receiver_email,
            COALESCE(NULLIF(cg.first_name, ''), pg.first_name, '') AS giver_first,
            COALESCE(NULLIF(cg.last_name, ''), pg.last_name, '') AS giver_last,
            COALESCE(NULLIF(cr.first_name, ''), pr.first_name, '') AS receiver_first,
            COALESCE(NULLIF(cr.last_name, ''), pr.last_name, '') AS receiver_last,
            cr.department AS receiver_department,
            (ip.id IS NOT NULL) AS giver_registered,
            (ip.revealed_at IS NOT NULL) AS giver_revealed,
            ipr.clothing_size AS receiver_clothing, ipr.shoe_size AS receiver_shoe, ipr.wishlist AS receiver_wishlist
     FROM invisibility_draw d
     JOIN collaborators cg ON cg.email = d.giver_email
     JOIN collaborators cr ON cr.email = d.receiver_email
     LEFT JOIN participants pg ON pg.email = d.giver_email
     LEFT JOIN invisibility_participants ip ON ip.participant_id = pg.id
     LEFT JOIN participants pr ON pr.email = d.receiver_email
     LEFT JOIN invisibility_participants ipr ON ipr.participant_id = pr.id
     WHERE d.draw_batch_id = $1
     ORDER BY cg.last_name, cg.first_name`,
    [batch.id]
  )
  return {
    batch: { id: batch.id, count: batch.collaborator_count, createdAt: batch.created_at },
    pairs: rows.map((r) => ({
      giver: { email: r.giver_email, name: `${r.giver_first} ${r.giver_last}`.trim() || r.giver_email, registered: r.giver_registered, revealed: r.giver_revealed },
      receiver: { email: r.receiver_email, name: `${r.receiver_first} ${r.receiver_last}`.trim() || r.receiver_email, department: r.receiver_department || '', clothingSize: r.receiver_clothing || '', shoeSize: r.receiver_shoe || '', wishlist: r.receiver_wishlist || '' }
    }))
  }
}
