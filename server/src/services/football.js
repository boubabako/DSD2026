// Match de football hommes / femmes DSD vs DPEX — service indépendant du moteur de tournoi.
import ExcelJS from 'exceljs'
import { HttpError, getSettings } from '../utils/helpers.js'

export const TEAMS = ['DSD', 'DPEX']
export const SEXES = ['H', 'F']
export const SEX_LABEL = { H: 'Hommes', F: 'Femmes' }
export const teamLabel = (sex, team) => `${SEX_LABEL[sex]} ${team}`

export function footballState(settings, now = new Date()) {
  const deadline = settings.football_deadline ? new Date(settings.football_deadline) : null
  return {
    open: settings.football_closed !== 'true' && (!deadline || now <= deadline),
    deadline: settings.football_deadline || null
  }
}

function validate(body) {
  const team = String(body?.team || '').toUpperCase()
  const sex = String(body?.sex || '').toUpperCase()
  if (!TEAMS.includes(team)) throw new HttpError(400, 'Choisis ton équipe : DSD ou DPEX.')
  if (!SEXES.includes(sex)) throw new HttpError(400, 'Indique si tu joues chez les hommes ou chez les femmes.')
  return { team, sex }
}

async function assertFootballOpen(db) {
  if (!footballState(await getSettings(db)).open) throw new HttpError(403, 'Les inscriptions au match de football sont closes.')
}

// inscription ou modification (tant que les inscriptions sont ouvertes)
export async function saveFootball(db, participantId, body, { enforceDeadline = true } = {}) {
  const { team, sex } = validate(body)
  if (enforceDeadline) await assertFootballOpen(db)
  const { rows: [row] } = await db.query(
    `INSERT INTO football_registrations(participant_id, team, sex) VALUES ($1, $2, $3)
     ON CONFLICT (participant_id) DO UPDATE SET team = EXCLUDED.team, sex = EXCLUDED.sex, updated_at = NOW()
     RETURNING (xmax = 0) AS created`,
    [participantId, team, sex]
  )
  return { ok: true, created: row.created, team, sex }
}

export async function leaveFootball(db, participantId) {
  await assertFootballOpen(db)
  const { rowCount } = await db.query('DELETE FROM football_registrations WHERE participant_id = $1', [participantId])
  if (!rowCount) throw new HttpError(404, 'Tu n’es pas inscrit au match de football.')
  return { ok: true }
}

// Les quatre équipes avec leurs effectifs — noms uniquement (jamais d'e-mail ni de téléphone)
export async function teamRosters(db, { withContact = false } = {}) {
  const { rows } = await db.query(
    `SELECT fr.participant_id AS id, fr.team, fr.sex, fr.played, p.first_name, p.last_name,
            ${withContact ? 'p.email, p.phone,' : ''} fr.created_at
     FROM football_registrations fr JOIN participants p ON p.id = fr.participant_id
     ORDER BY p.last_name, p.first_name`
  )
  const rosters = []
  for (const sex of SEXES) {
    for (const team of TEAMS) {
      const players = rows
        .filter((r) => r.sex === sex && r.team === team)
        .map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}`.trim(), played: !!r.played, ...(withContact ? { email: r.email, phone: r.phone, registeredAt: r.created_at } : {}) }))
      rosters.push({ key: `${sex}-${team}`, sex, team, label: teamLabel(sex, team), count: players.length, players })
    }
  }
  return rosters
}

export async function footballMatches(db) {
  const { rows } = await db.query('SELECT sex, match_date, location, score_dsd, score_dpex FROM football_matches ORDER BY sex DESC')
  return rows.map((m) => ({
    sex: m.sex,
    label: `${SEX_LABEL[m.sex]} : DSD vs DPEX`,
    date: m.match_date,
    location: m.location,
    scoreDsd: m.score_dsd,
    scoreDpex: m.score_dpex,
    played: m.score_dsd != null && m.score_dpex != null
  }))
}

export async function myFootball(db, participantId) {
  const settings = await getSettings(db)
  const state = footballState(settings)
  const { rows: [reg] } = await db.query('SELECT team, sex FROM football_registrations WHERE participant_id = $1', [participantId])
  if (!reg) return { state, registered: false, matches: await footballMatches(db), rosters: await teamRosters(db) }
  const matches = await footballMatches(db)
  const match = matches.find((m) => m.sex === reg.sex)
  return {
    state,
    registered: true,
    me: { team: reg.team, sex: reg.sex, label: teamLabel(reg.sex, reg.team) },
    opponent: teamLabel(reg.sex, reg.team === 'DSD' ? 'DPEX' : 'DSD'),
    match,
    matches,
    // listes nominatives visibles par tous les participants (noms uniquement, jamais de coordonnées)
    rosters: await teamRosters(db)
  }
}

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------
export async function movePlayer(db, participantId, body, actor) {
  const { team, sex } = validate(body)
  const { rows: [current] } = await db.query('SELECT team, sex FROM football_registrations WHERE participant_id = $1', [participantId])
  if (!current) throw new HttpError(404, 'Joueur introuvable')
  if (current.team === team && current.sex === sex) return { ok: true, unchanged: true }
  await db.query('UPDATE football_registrations SET team = $2, sex = $3, updated_at = NOW() WHERE participant_id = $1', [participantId, team, sex])
  await db.query(
    'INSERT INTO football_moves(participant_id, from_team, to_team, moved_by) VALUES ($1, $2, $3, $4)',
    [participantId, teamLabel(current.sex, current.team), teamLabel(sex, team), actor]
  )
  return { ok: true }
}

export async function updateMatch(db, sex, body) {
  if (!SEXES.includes(sex)) throw new HttpError(400, 'Rencontre inconnue')
  const score = (v) => {
    if (v === '' || v == null) return null
    const n = Number(v)
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new HttpError(400, 'Score invalide')
    return n
  }
  const date = body?.date ? new Date(body.date) : null
  if (body?.date && Number.isNaN(date.getTime())) throw new HttpError(400, 'Date invalide')
  const scoreDsd = score(body?.scoreDsd)
  const scoreDpex = score(body?.scoreDpex)
  if ((scoreDsd == null) !== (scoreDpex == null)) throw new HttpError(400, 'Renseigne les deux scores (ou aucun).')
  await db.query(
    `UPDATE football_matches SET match_date = $2, location = $3, score_dsd = $4, score_dpex = $5, updated_at = NOW() WHERE sex = $1`,
    [sex, date, String(body?.location || '').trim().slice(0, 200), scoreDsd, scoreDpex]
  )
  return { ok: true }
}

export async function footballMoves(db) {
  const { rows } = await db.query(
    `SELECT m.id, m.from_team, m.to_team, m.moved_by, m.created_at, TRIM(p.first_name || ' ' || p.last_name) AS name
     FROM football_moves m JOIN participants p ON p.id = m.participant_id
     ORDER BY m.created_at DESC LIMIT 100`
  )
  return rows
}

export async function exportRosters(db) {
  const rosters = await teamRosters(db, { withContact: true })
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Festivités TORONTO 2026'
  const summary = workbook.addWorksheet('Effectifs')
  summary.columns = [{ header: 'Équipe', key: 'label', width: 22 }, { header: 'Effectif', key: 'count', width: 12 }]
  rosters.forEach((r) => summary.addRow({ label: r.label, count: r.count }))
  summary.getRow(1).font = { bold: true }
  for (const r of rosters) {
    const ws = workbook.addWorksheet(r.label)
    ws.columns = [
      { header: 'Nom et prénom', key: 'name', width: 30 },
      { header: 'E-mail', key: 'email', width: 32 },
      { header: 'Téléphone', key: 'phone', width: 18 }
    ]
    r.players.forEach((p) => ws.addRow(p))
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF003B20' } }
  }
  return workbook.xlsx.writeBuffer()
}
