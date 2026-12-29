import ExcelJS from 'exceljs'
import { pool, tx } from '../db.js'
import {
  HttpError, audit, cleanText, compareSecret, generatePassword, getSettings, hashSecret, isProEmail,
  normalizeEmail, notify, registrationState, setSettings, signToken, toCsv, verifyToken
} from '../utils/helpers.js'
import {
  FORMATS, clearDraw, computeStandings, generateKnockoutFromPools, loadGameBoard, regeneratePoolMatches, runDraw, saveResult, verifyDraw
} from '../services/tournament.js'
import { deliverPending, mailDrawPublished, mailMatchScheduledById, mailPasswordReset, mailDraftTurn, mailNoTeammateReminder } from '../services/mailer.js'
import { computeHosts, getDraft, setRanking, startDraft, draftPick } from '../services/cod.js'
import { adminExtrasRoutes } from './admin-extras.js'

const COOKIE = 'dsd_admin'
const STATUSES = ['scheduled', 'live', 'finished', 'postponed', 'cancelled']
const EDITABLE_SETTINGS = ['event_title', 'event_tagline', 'event_intro', 'final_date', 'final_location', 'registration_deadline', 'registrations_closed', 'draw_publication_date', 'competition_start', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_from', 'smtp_enabled', 'resend_api_key', 'resend_from', 'brevo_api_key',
  'football_deadline', 'football_closed', 'football_match_date', 'football_location',
  'invisibility_enabled', 'invisibility_deadline', 'invisibility_closed', 'invisibility_gift_date', 'invisibility_reveal_open', 'invisibility_reveal_close']
const SECRET_SETTINGS = ['smtp_pass', 'resend_api_key', 'brevo_api_key']
const maskSecrets = (settings) => {
  for (const k of SECRET_SETTINGS) settings[k] = settings[k] ? '••••••••' : ''
  return settings
}
const toInt = (v) => (v === '' || v == null ? null : Number.parseInt(v, 10))

async function getGame(db, id) {
  const { rows } = await db.query('SELECT * FROM games WHERE id = $1', [id])
  if (!rows[0]) throw new HttpError(404, 'Jeu introuvable')
  return rows[0]
}

const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `jeu-${Date.now()}`

function gamePayload(body) {
  const data = {
    name: cleanText(body.name, 80).toUpperCase(),
    description: cleanText(body.description, 500),
    icon: cleanText(body.icon, 30) || 'trophy',
    active: body.active !== false,
    format: FORMATS[body.format] ? body.format : 'pools_knockout',
    format_notes: cleanText(body.format_notes, 1000),
    pool_count: Math.min(32, Math.max(1, toInt(body.pool_count) || 1)),
    qualifiers_per_pool: Math.min(16, Math.max(1, toInt(body.qualifiers_per_pool) || 1)),
    sort_order: toInt(body.sort_order) || 0
  }
  if (!data.name) throw new HttpError(400, 'Le nom du jeu est obligatoire')
  return data
}

async function participantsQuery({ search = '', gameId = '' }) {
  const params = []
  const where = []
  if (search) {
    params.push(`%${search.trim()}%`)
    where.push(`(p.first_name ILIKE $1 OR p.last_name ILIKE $1 OR p.email ILIKE $1 OR p.phone ILIKE $1)`)
  }
  if (gameId) {
    params.push(Number(gameId))
    where.push(`EXISTS (SELECT 1 FROM registration_games x WHERE x.registration_id = r.id AND x.game_id = $${params.length})`)
  }
  const { rows } = await pool.query(
    `SELECT p.id, p.email, p.first_name, p.last_name, p.phone, p.created_at, r.updated_at, r.update_count,
            COALESCE(s.content, '') AS suggestion,
            COALESCE(JSON_AGG(JSON_BUILD_OBJECT('id', g.id, 'name', g.name, 'forfeited', rg.forfeited) ORDER BY g.sort_order) FILTER (WHERE g.id IS NOT NULL), '[]') AS games
     FROM participants p JOIN registrations r ON r.participant_id = p.id
     LEFT JOIN registration_games rg ON rg.registration_id = r.id
     LEFT JOIN games g ON g.id = rg.game_id
     LEFT JOIN suggestions s ON s.participant_id = p.id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     GROUP BY p.id, r.id, s.content ORDER BY p.created_at DESC`,
    params
  )
  return rows
}

export async function adminRoutes(app) {
  app.addHook('preHandler', async (request) => {
    if (request.routeOptions.url?.endsWith('/login')) return
    const payload = verifyToken(request.cookies[COOKIE], 'admin')
    if (!payload) throw new HttpError(401, 'Authentification requise')
    request.admin = payload
  })

  const actor = (request) => `admin:${request.admin.username}`
  await adminExtrasRoutes(app, { actor })

  app.post('/login', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (request, reply) => {
    const username = cleanText(request.body?.username, 60)
    const { rows } = await pool.query('SELECT * FROM admin_users WHERE username = $1', [username])
    const admin = rows[0]
    if (!admin || !(await compareSecret(String(request.body?.password || ''), admin.password_hash))) {
      throw new HttpError(401, 'Identifiants invalides')
    }
    await pool.query('UPDATE admin_users SET last_login_at = NOW() WHERE id = $1', [admin.id])
    reply.setCookie(COOKIE, signToken({ type: 'admin', id: admin.id, username: admin.username }, '8h'), {
      httpOnly: true, sameSite: 'strict', path: '/api', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 3600
    })
    await audit(`admin:${admin.username}`, 'admin.login')
    return { username: admin.username }
  })

  app.post('/logout', async (request, reply) => {
    reply.clearCookie(COOKIE, { path: '/api' })
    return { ok: true }
  })

  app.get('/me', async (request) => ({ username: request.admin.username }))

  app.put('/password', async (request) => {
    const { current = '', next = '' } = request.body || {}
    if (String(next).length < 10) throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 10 caractères')
    const { rows } = await pool.query('SELECT password_hash FROM admin_users WHERE id = $1', [request.admin.id])
    if (!(await compareSecret(String(current), rows[0]?.password_hash))) throw new HttpError(400, 'Mot de passe actuel incorrect')
    await pool.query('UPDATE admin_users SET password_hash = $1 WHERE id = $2', [await hashSecret(String(next)), request.admin.id])
    await audit(actor(request), 'admin.password')
    return { ok: true }
  })

  app.get('/dashboard', async () => {
    const [totals, perGame, matches, recent, settings] = await Promise.all([
      pool.query(`SELECT
        (SELECT COUNT(*) FROM registrations)::int AS participants,
        (SELECT COUNT(*) FROM (SELECT registration_id FROM registration_games GROUP BY registration_id HAVING COUNT(*) > 1) x)::int AS multi_game,
        (SELECT COUNT(*) FROM suggestions)::int AS suggestions,
        (SELECT COALESCE(SUM(update_count), 0) FROM registrations)::int AS modifications,
        (SELECT COUNT(*) FROM games WHERE active AND draw_status <> 'published')::int AS in_preparation,
        (SELECT COUNT(*) FROM games WHERE active AND draw_status = 'published')::int AS published`),
      pool.query(`SELECT g.id, g.name, g.icon, g.active, g.draw_status, COUNT(rg.registration_id)::int AS count
                  FROM games g LEFT JOIN registration_games rg ON rg.game_id = g.id GROUP BY g.id ORDER BY g.sort_order`),
      pool.query(`SELECT COUNT(*) FILTER (WHERE status IN ('scheduled', 'live', 'postponed') AND scheduled_at IS NOT NULL)::int AS scheduled,
                         COUNT(*) FILTER (WHERE status = 'finished')::int AS finished,
                         COUNT(*) FILTER (WHERE status = 'live')::int AS live,
                         COUNT(*)::int AS total
                  FROM matches WHERE NOT is_bye`),
      pool.query(`SELECT p.first_name, p.last_name, r.created_at FROM registrations r JOIN participants p ON p.id = r.participant_id
                  ORDER BY r.created_at DESC LIMIT 6`),
      getSettings()
    ])
    return { ...totals.rows[0], matches: matches.rows[0], perGame: perGame.rows, recent: recent.rows, registration: registrationState(settings) }
  })

  app.get('/participants', async (request) => participantsQuery(request.query))

  app.get('/participants/export', async (request, reply) => {
    const rows = (await participantsQuery(request.query)).map((p) => ({
      ...p, games: p.games.map((g) => g.name).join(', '),
      created_at: new Date(p.created_at).toLocaleString('fr-FR'), updated_at: new Date(p.updated_at).toLocaleString('fr-FR')
    }))
    const columns = [
      { key: 'last_name', label: 'Nom' }, { key: 'first_name', label: 'Prénom' }, { key: 'email', label: 'E-mail' },
      { key: 'phone', label: 'Téléphone' }, { key: 'games', label: 'Jeux' }, { key: 'suggestion', label: 'Suggestion' },
      { key: 'update_count', label: 'Modifications' }, { key: 'created_at', label: 'Inscrit le' }, { key: 'updated_at', label: 'Mis à jour le' }
    ]
    await audit(actor(request), 'participants.export', null, null, { format: request.query.format || 'csv' })
    if (request.query.format === 'xlsx') {
      const workbook = new ExcelJS.Workbook()
      const sheet = workbook.addWorksheet('Participants')
      sheet.columns = columns.map((c) => ({ header: c.label, key: c.key, width: c.key === 'suggestion' ? 50 : 22 }))
      sheet.getRow(1).font = { bold: true, color: { argb: 'FF003B20' } }
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB7F000' } }
      rows.forEach((r) => sheet.addRow(r))
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      reply.header('Content-Disposition', 'attachment; filename="participants-dsd-2026.xlsx"')
      return reply.send(Buffer.from(await workbook.xlsx.writeBuffer()))
    }
    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', 'attachment; filename="participants-dsd-2026.csv"')
    return toCsv(rows, columns)
  })

  app.get('/participants/:id', async (request) => {
    const [p] = await participantsQuery({}).then((rows) => rows.filter((r) => r.id === Number(request.params.id)))
    if (!p) throw new HttpError(404, 'Participant introuvable')
    const { rows: pools } = await pool.query(
      `SELECT po.name AS pool_name, g.name AS game_name FROM pool_participants pp JOIN pools po ON po.id = pp.pool_id
       JOIN games g ON g.id = po.game_id WHERE pp.participant_id = $1`,
      [p.id]
    )
    return { ...p, pools }
  })

  app.put('/participants/:id', async (request) => {
    const id = Number(request.params.id)
    const body = request.body || {}
    const email = normalizeEmail(body.email)
    if (!isProEmail(email)) throw new HttpError(400, 'Seules les adresses professionnelles @gs2e.ci sont acceptées')
    const firstName = cleanText(body.firstName, 80)
    const lastName = cleanText(body.lastName, 80).toUpperCase()
    if (!firstName || !lastName) throw new HttpError(400, 'Nom et prénom obligatoires')
    const gameIds = [...new Set((body.gameIds || []).map(Number))]
    await tx(async (db) => {
      try {
        const { rowCount } = await db.query(
          'UPDATE participants SET email = $1, first_name = $2, last_name = $3, phone = $4, updated_at = NOW() WHERE id = $5',
          [email, firstName, lastName, cleanText(body.phone, 30), id]
        )
        if (!rowCount) throw new HttpError(404, 'Participant introuvable')
      } catch (err) {
        if (err.code === '23505') throw new HttpError(409, 'Cette adresse e-mail est déjà utilisée par un autre participant')
        throw err
      }
      const { rows } = await db.query('SELECT id FROM registrations WHERE participant_id = $1', [id])
      await db.query('DELETE FROM registration_games WHERE registration_id = $1', [rows[0].id])
      for (const gameId of gameIds) await db.query('INSERT INTO registration_games(registration_id, game_id) VALUES ($1, $2)', [rows[0].id, gameId])
      const suggestion = cleanText(body.suggestion, 2000)
      if (suggestion) {
        await db.query(
          `INSERT INTO suggestions(participant_id, content) VALUES ($1, $2) ON CONFLICT (participant_id) DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()`,
          [id, suggestion]
        )
      } else await db.query('DELETE FROM suggestions WHERE participant_id = $1', [id])
      await db.query('UPDATE registrations SET updated_at = NOW() WHERE id = $1', [rows[0].id])
      await audit(actor(request), 'participant.update', 'participant', id, { gameIds }, db)
    })
    return { ok: true }
  })

  app.delete('/participants/:id', async (request) => {
    const { rows } = await pool.query('DELETE FROM participants WHERE id = $1 RETURNING email', [request.params.id])
    if (!rows[0]) throw new HttpError(404, 'Participant introuvable')
    await audit(actor(request), 'participant.delete', 'participant', Number(request.params.id), { email: rows[0].email })
    return { ok: true }
  })

  app.post('/participants/:id/reset-password', async (request) => {
    const password = generatePassword()
    const { rows } = await pool.query(
      'UPDATE participants SET password_hash = $1, must_change_password = TRUE, updated_at = NOW() WHERE id = $2 RETURNING email, first_name',
      [await hashSecret(password), request.params.id]
    )
    if (!rows[0]) throw new HttpError(404, 'Participant introuvable')
    await mailPasswordReset(rows[0], password)
    await audit(actor(request), 'participant.password_reset', 'participant', Number(request.params.id))
    return { password }
  })

  app.get('/suggestions', async () => {
    const { rows } = await pool.query(
      `SELECT s.id, s.content, s.updated_at, p.first_name, p.last_name, p.email FROM suggestions s
       JOIN participants p ON p.id = s.participant_id ORDER BY s.updated_at DESC`
    )
    return rows
  })

  app.get('/games', async () => {
    const { rows } = await pool.query(
      `SELECT g.*, COUNT(DISTINCT rg.registration_id)::int AS participant_count,
              (SELECT COUNT(*) FROM matches m WHERE m.game_id = g.id AND NOT m.is_bye)::int AS match_count,
              COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT('rank', rw.rank, 'label', rw.label) ORDER BY rw.rank) FROM rewards rw WHERE rw.game_id = g.id), '[]') AS rewards
       FROM games g LEFT JOIN registration_games rg ON rg.game_id = g.id GROUP BY g.id ORDER BY g.sort_order, g.name`
    )
    return { games: rows, formats: FORMATS }
  })

  app.post('/games', async (request) => {
    const data = gamePayload(request.body || {})
    let slug = slugify(data.name)
    const { rows: taken } = await pool.query('SELECT 1 FROM games WHERE slug = $1', [slug])
    if (taken.length) slug = `${slug}-${Date.now().toString(36)}`
    const { rows } = await pool.query(
      `INSERT INTO games(slug, name, description, icon, active, format, format_notes, pool_count, qualifiers_per_pool, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [slug, data.name, data.description, data.icon, data.active, data.format, data.format_notes, data.pool_count, data.qualifiers_per_pool, data.sort_order || 99]
    )
    await audit(actor(request), 'game.create', 'game', rows[0].id, { name: data.name })
    return rows[0]
  })

  app.put('/games/racing-choice', async (request) => {
    const choice = request.body?.choice
    const names = { nfs: 'NEED FOR SPEED', blur: 'BLUR', crash: 'CRASH BANDICOOT' }
    const name = names[choice] || 'NFS / BLUR / CRASH BANDICOOT'
    await pool.query("UPDATE games SET name = $1, updated_at = NOW() WHERE slug = 'racing'", [name])
    await setSettings({ racing_choice: names[choice] ? choice : '' })
    await audit(actor(request), 'game.racing_choice', 'game', null, { choice: name })
    return { name }
  })

  app.put('/games/:id', async (request) => {
    const data = gamePayload(request.body || {})
    const game = await getGame(pool, request.params.id)
    if (game.draw_status !== 'none' && data.format !== game.format) {
      throw new HttpError(409, 'Réinitialisez le tirage avant de changer le format de la compétition')
    }
    const { rows } = await pool.query(
      `UPDATE games SET name = $1, description = $2, icon = $3, active = $4, format = $5, format_notes = $6,
              pool_count = $7, qualifiers_per_pool = $8, sort_order = $9, updated_at = NOW() WHERE id = $10 RETURNING *`,
      [data.name, data.description, data.icon, data.active, data.format, data.format_notes, data.pool_count, data.qualifiers_per_pool, data.sort_order, game.id]
    )
    await audit(actor(request), 'game.update', 'game', game.id, data)
    return rows[0]
  })

  app.put('/games/:id/rewards', async (request) => {
    const game = await getGame(pool, request.params.id)
    const rewards = (request.body?.rewards || []).map((r, i) => ({ rank: toInt(r.rank) || i + 1, label: cleanText(r.label, 200) })).filter((r) => r.label)
    await tx(async (db) => {
      await db.query('DELETE FROM rewards WHERE game_id = $1', [game.id])
      for (const r of rewards) await db.query('INSERT INTO rewards(game_id, rank, label) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [game.id, r.rank, r.label])
      await audit(actor(request), 'game.rewards', 'game', game.id, rewards, db)
    })
    return { ok: true }
  })

  app.delete('/games/:id', async (request) => {
    const game = await getGame(pool, request.params.id)
    await pool.query('DELETE FROM games WHERE id = $1', [game.id])
    await audit(actor(request), 'game.delete', 'game', game.id, { name: game.name })
    return { ok: true }
  })

  app.get('/games/:id/board', async (request) => {
    const game = await getGame(pool, request.params.id)
    const { rows: participants } = await pool.query(
      `SELECT p.id, p.first_name, p.last_name, p.email, pp.pool_id FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
       LEFT JOIN pool_participants pp ON pp.participant_id = p.id AND pp.pool_id IN (SELECT id FROM pools WHERE game_id = $1)
       WHERE rg.game_id = $1 ORDER BY p.last_name, p.first_name`,
      [game.id]
    )
    return { game: { ...game, format_label: FORMATS[game.format] }, participants, ...(await loadGameBoard(pool, game)) }
  })

  // Suivi des équipes duo (babifoot) : équipes formées + inscrits encore sans coéquipier
  app.get('/games/:id/teams', async (request) => {
    const game = await getGame(pool, request.params.id)
    const { rows: teams } = await pool.query(
      `SELECT t.id, t.name, t.created_at,
              json_agg(json_build_object('id', p.id, 'name', TRIM(p.first_name || ' ' || p.last_name), 'email', p.email, 'role', tm.role) ORDER BY tm.added_at) AS members
       FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN participants p ON p.id = tm.participant_id
       WHERE t.game_id = $1 GROUP BY t.id ORDER BY t.created_at`,
      [game.id]
    )
    // inscrits au jeu qui ne sont dans aucune équipe, avec leurs invitations en attente
    const { rows: unmatched } = await pool.query(
      `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.email, r.created_at AS registered_at,
              (SELECT json_agg(json_build_object('direction', x.direction, 'with', x.with_name, 'since', x.created_at))
               FROM (
                 SELECT 'envoyée' AS direction, COALESCE(NULLIF(TRIM(pi.first_name || ' ' || pi.last_name), ''), ti.invitee_email) AS with_name, ti.created_at
                 FROM team_invitations ti LEFT JOIN participants pi ON pi.id = ti.invitee_id
                 WHERE ti.game_id = $1 AND ti.inviter_id = p.id AND ti.status = 'pending'
                 UNION ALL
                 SELECT 'reçue', TRIM(pi.first_name || ' ' || pi.last_name), ti.created_at
                 FROM team_invitations ti JOIN participants pi ON pi.id = ti.inviter_id
                 WHERE ti.game_id = $1 AND ti.invitee_id = p.id AND ti.status = 'pending'
               ) x) AS pending_invitations
       FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id
       JOIN participants p ON p.id = r.participant_id
       WHERE rg.game_id = $1
         AND NOT EXISTS (SELECT 1 FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.game_id = $1 AND tm.participant_id = p.id)
       ORDER BY p.last_name, p.first_name`,
      [game.id]
    )
    const { rows: [stats] } = await pool.query(
      `SELECT COUNT(*)::int AS total FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id WHERE rg.game_id = $1`,
      [game.id]
    )
    return {
      game: { id: game.id, name: game.name, format: game.format },
      teams,
      unmatched,
      stats: {
        registered: stats.total,
        inTeam: teams.reduce((n, t) => n + t.members.length, 0),
        teamCount: teams.length,
        withoutMate: unmatched.length
      }
    }
  })

  // Envoie un e-mail de rappel à tous les inscrits encore sans coéquipier
  app.post('/games/:id/teams/remind', async (request) => {
    const game = await getGame(pool, request.params.id)
    const { rows: unmatched } = await pool.query(
      `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.first_name, p.email
       FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id
       JOIN participants p ON p.id = r.participant_id
       WHERE rg.game_id = $1
         AND NOT EXISTS (SELECT 1 FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.game_id = $1 AND tm.participant_id = p.id)
       ORDER BY p.last_name, p.first_name`,
      [game.id]
    )
    if (!unmatched.length) return { ok: true, sent: 0, message: 'Tout le monde a déjà un coéquipier.' }
    for (const p of unmatched) await mailNoTeammateReminder(p, game.name)
    await audit(actor(request), 'teams.remind', 'game', game.id, { recipients: unmatched.length })
    return { ok: true, sent: unmatched.length, recipients: unmatched.map((p) => p.name) }
  })

  app.post('/games/:id/draw', async (request) => {
    const outcome = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      if (game.draw_status === 'published' && !request.body?.force) {
        throw new HttpError(409, 'Le tirage est déjà publié. Confirmez pour le refaire.')
      }
      const result = await runDraw(db, game, Math.max(1, toInt(request.body?.poolCount) || game.pool_count))
      const branches = typeof result === 'object'
      const n = branches ? result.count : result
      await audit(actor(request), 'draw.run', 'game', game.id, branches ? { participants: n, ejected: result.ejected, seed: result.seed } : { participants: n }, db)
      return branches ? { participants: n, ejected: result.ejected, seed: result.seed } : { participants: n }
    })
    return { ok: true, ...outcome }
  })

  // preuve d'équité : expose la graine et permet de rejouer le tirage
  app.get('/games/:id/draw/proof', async (request) => {
    const game = await getGame(pool, request.params.id)
    const { rows } = await pool.query('SELECT * FROM draw_records WHERE game_id = $1 ORDER BY id DESC LIMIT 1', [game.id])
    if (!rows[0]) throw new HttpError(404, 'Aucun tirage enregistré pour ce jeu')
    const proof = verifyDraw(rows[0])
    return {
      seed: rows[0].seed,
      created_at: rows[0].created_at,
      valid: proof.valid,
      retained_order: proof.order,
      ejected: rows[0].ejected,
      algorithm: 'mulberry32/fnv1a — seededShuffle(liste_triee_par_date_inscription, graine)'
    }
  })

  app.post('/games/:id/draw/move', async (request) => {
    await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      if (game.draw_status !== 'draft') throw new HttpError(409, 'Les ajustements ne sont possibles qu’à l’état brouillon')
      const participantId = toInt(request.body?.participantId)
      const toPoolId = toInt(request.body?.toPoolId)
      const { rows } = await db.query('SELECT id FROM pools WHERE id = $1 AND game_id = $2', [toPoolId, game.id])
      if (!rows[0]) throw new HttpError(404, 'Poule introuvable')
      await db.query('DELETE FROM pool_participants WHERE participant_id = $1 AND pool_id IN (SELECT id FROM pools WHERE game_id = $2)', [participantId, game.id])
      const { rows: seed } = await db.query('SELECT COALESCE(MAX(seed), -1) + 1 AS next FROM pool_participants WHERE pool_id = $1', [toPoolId])
      await db.query('INSERT INTO pool_participants(pool_id, participant_id, seed) VALUES ($1, $2, $3)', [toPoolId, participantId, seed[0].next])
      if (game.format !== 'custom') await regeneratePoolMatches(db, game.id)
      await audit(actor(request), 'draw.move', 'game', game.id, { participantId, toPoolId }, db)
    })
    return { ok: true }
  })

  app.post('/games/:id/draw/regenerate', async (request) => {
    await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      if (game.draw_status !== 'draft') throw new HttpError(409, 'Possible uniquement à l’état brouillon')
      await regeneratePoolMatches(db, game.id)
      await audit(actor(request), 'draw.regenerate', 'game', game.id, null, db)
    })
    return { ok: true }
  })

  app.post('/games/:id/draw/status', async (request) => {
    const next = request.body?.status
    const allowed = { draft: ['validated'], validated: ['draft', 'published'], published: ['validated'] }
    const game = await tx(async (db) => {
      const g = await getGame(db, request.params.id)
      if (!allowed[g.draw_status]?.includes(next)) throw new HttpError(409, `Transition impossible : ${g.draw_status} → ${next}`)
      await db.query(
        `UPDATE games SET draw_status = $1, published_at = CASE WHEN $1 = 'published' THEN NOW() ELSE published_at END, updated_at = NOW() WHERE id = $2`,
        [next, g.id]
      )
      if (next === 'published') {
        await notify({ type: 'draw', title: `Tirage publié : ${g.name}`, message: 'Les poules, adversaires et rencontres sont désormais consultables.', gameId: g.id }, db)
        await mailDrawPublished(g, db)
        // programmation automatique des jours de match dès la publication
        const { autoScheduleGame } = await import('../services/autosched.js')
        const settings = await getSettings(db)
        const count = await autoScheduleGame(db, g, settings)
        if (count > 0) {
          await notify({
            type: 'schedule',
            title: `Programme ${g.name}`,
            message: `${count} confrontation(s) programmée(s) du 21 au 30 décembre — consultez vos dates dans votre espace participant.`,
            gameId: g.id
          }, db)
        }
      }
      await audit(actor(request), `draw.${next}`, 'game', g.id, null, db)
      return g
    })
    return { ok: true, status: next, game: game.id }
  })

  app.delete('/games/:id/draw', async (request) => {
    await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      await clearDraw(db, game.id)
      await db.query("UPDATE games SET draw_status = 'none', published_at = NULL, updated_at = NOW() WHERE id = $1", [game.id])
      await audit(actor(request), 'draw.reset', 'game', game.id, null, db)
    })
    return { ok: true }
  })

  // programmation automatique des confrontations non encore datées (jours ouvrés, créneaux configurés)
  app.post('/games/:id/schedule/auto', async (request) => {
    const count = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      const { autoScheduleGame } = await import('../services/autosched.js')
      const settings = await getSettings(db)
      const n = await autoScheduleGame(db, game, settings)
      await audit(actor(request), 'schedule.auto', 'game', game.id, { count: n }, db)
      return n
    })
    return { ok: true, count }
  })

  // ---------- Dispatching & draft Call of Duty ----------

  app.get('/games/:id/cod', async (request) => {
    const game = await getGame(pool, request.params.id)
    const { rows: registered } = await pool.query(
      `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, rg.created_at
       FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id
       JOIN participants p ON p.id = r.participant_id
       WHERE rg.game_id = $1 AND NOT rg.forfeited ORDER BY rg.created_at`,
      [game.id]
    )
    const draft = await getDraft(pool, game.id)
    const suggestion = registered.length >= 6 ? computeHosts(registered.length) : null
    return { game: { id: game.id, name: game.name, game_mode: game.game_mode }, registered, draft, suggestion }
  })

  // l'admin saisit le classement de la partie de dispatching
  app.post('/games/:id/cod/ranking', async (request) => {
    const result = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      if (game.game_mode !== 'teams') throw new HttpError(400, 'Ce jeu n’utilise pas le mode équipes')
      const ranking = Array.isArray(request.body?.ranking) ? request.body.ranking : []
      if (ranking.length < 2) throw new HttpError(400, 'Classement incomplet')
      const r = await setRanking(db, game, ranking, toInt(request.body?.hostsCount) || null)
      await audit(actor(request), 'cod.ranking', 'game', game.id, r, db)
      return r
    })
    return { ok: true, ...result }
  })

  // l'admin lance la draft (les hôtes sont notifiés à tour de rôle)
  app.post('/games/:id/cod/start', async (request) => {
    const draft = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      const d = await startDraft(db, game)
      await audit(actor(request), 'cod.start', 'game', game.id, null, db)
      // premier hôte notifié
      if (d.currentHost) {
        const { rows: [host] } = await db.query('SELECT email, first_name FROM participants WHERE id = $1', [d.currentHost])
        if (host) await mailDraftTurn(host, game.name, db).catch(() => {})
      }
      return d
    })
    return { ok: true, draft }
  })

  // l'admin peut choisir à la place d'un hôte absent (même règles)
  app.post('/games/:id/cod/pick', async (request) => {
    const result = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      const hostId = toInt(request.body?.hostId)
      const pickedId = toInt(request.body?.pickedId)
      const r = await draftPick(db, game, hostId, pickedId)
      await audit(actor(request), 'cod.pick', 'game', game.id, { hostId, pickedId }, db)
      if (!r.done && r.state.currentHost) {
        const { rows: [host] } = await db.query('SELECT email, first_name FROM participants WHERE id = $1', [r.state.currentHost])
        if (host) await mailDraftTurn(host, game.name, db).catch(() => {})
      }
      return r
    })
    return { ok: true, done: result.done, draft: result.state }
  })

  app.delete('/games/:id/cod', async (request) => {
    await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      await db.query('DELETE FROM cod_draft_picks WHERE draft_id IN (SELECT id FROM cod_drafts WHERE game_id = $1)', [game.id])
      await db.query('DELETE FROM cod_drafts WHERE game_id = $1', [game.id])
      await db.query('DELETE FROM teams WHERE game_id = $1', [game.id])
      await audit(actor(request), 'cod.reset', 'game', game.id, null, db)
    })
    return { ok: true }
  })

  app.post('/games/:id/knockout', async (request) => {
    const qualified = await tx(async (db) => {
      const game = await getGame(db, request.params.id)
      if (!['pools_knockout', 'custom'].includes(game.format)) throw new HttpError(400, 'Ce format ne comporte pas de phase de poules suivie d’un tableau')
      const n = await generateKnockoutFromPools(db, game, !!request.body?.force)
      if (game.draw_status === 'published') {
        await notify({ type: 'draw', title: `Phase finale générée : ${game.name}`, message: `${n} qualifiés poursuivent l’aventure.`, gameId: game.id }, db)
      }
      await audit(actor(request), 'knockout.generate', 'game', game.id, { qualified: n }, db)
      return n
    })
    return { ok: true, qualified }
  })

  app.get('/games/:id/standings', async (request) => {
    const game = await getGame(pool, request.params.id)
    return computeStandings(pool, game.id, game.qualifiers_per_pool)
  })

  app.post('/games/:id/phases', async (request) => {
    const game = await getGame(pool, request.params.id)
    const name = cleanText(request.body?.name, 80)
    if (!name) throw new HttpError(400, 'Nom de phase obligatoire')
    const { rows } = await pool.query(
      `INSERT INTO tournament_phases(game_id, name, kind, sort_order)
       VALUES ($1, $2, 'custom', (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM tournament_phases WHERE game_id = $1)) RETURNING *`,
      [game.id, name]
    )
    await audit(actor(request), 'phase.create', 'game', game.id, { name })
    return rows[0]
  })

  app.get('/matches', async (request) => {
    const params = []
    const where = []
    if (request.query.gameId) { params.push(Number(request.query.gameId)); where.push(`m.game_id = $${params.length}`) }
    if (request.query.status) { params.push(request.query.status); where.push(`m.status = $${params.length}`) }
    const { rows } = await pool.query(
      `SELECT m.*, g.name AS game_name, g.draw_status, ph.name AS phase_name, ph.kind AS phase_kind, po.name AS pool_name,
              TRIM(p1.first_name || ' ' || p1.last_name) AS participant1_name,
              TRIM(p2.first_name || ' ' || p2.last_name) AS participant2_name,
              r.score1, r.score2, r.winner_id
       FROM matches m JOIN games g ON g.id = m.game_id
       LEFT JOIN tournament_phases ph ON ph.id = m.phase_id LEFT JOIN pools po ON po.id = m.pool_id
       LEFT JOIN participants p1 ON p1.id = m.participant1_id LEFT JOIN participants p2 ON p2.id = m.participant2_id
       LEFT JOIN match_results r ON r.match_id = m.id
       WHERE NOT m.is_bye ${where.length ? `AND ${where.join(' AND ')}` : ''}
       ORDER BY g.sort_order, ph.sort_order NULLS LAST, m.round, m.position, m.id`,
      params
    )
    return rows
  })

  function matchPayload(body) {
    const data = {
      phase_id: toInt(body.phase_id), pool_id: toInt(body.pool_id),
      participant1_id: toInt(body.participant1_id), participant2_id: toInt(body.participant2_id),
      scheduled_at: body.scheduled_at ? new Date(body.scheduled_at) : null,
      location: cleanText(body.location, 120),
      status: STATUSES.includes(body.status) ? body.status : 'scheduled'
    }
    if (data.scheduled_at && Number.isNaN(data.scheduled_at.getTime())) throw new HttpError(400, 'Date invalide')
    if (data.participant1_id && data.participant1_id === data.participant2_id) throw new HttpError(400, 'Un participant ne peut pas s’affronter lui-même')
    return data
  }

  app.post('/matches', async (request) => {
    const game = await getGame(pool, request.body?.game_id)
    const d = matchPayload(request.body || {})
    if (d.status === 'finished') d.status = 'scheduled'
    const { rows } = await pool.query(
      `INSERT INTO matches(game_id, phase_id, pool_id, participant1_id, participant2_id, scheduled_at, location, status, round, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, (SELECT COALESCE(MAX(position), 0) + 1 FROM matches WHERE game_id = $1)) RETURNING *`,
      [game.id, d.phase_id, d.pool_id, d.participant1_id, d.participant2_id, d.scheduled_at, d.location, d.status]
    )
    if (game.draw_status === 'published') await notify({ type: 'schedule', title: `Nouvelle rencontre programmée : ${game.name}`, gameId: game.id })
    if (game.draw_status === 'published' && d.scheduled_at) await mailMatchScheduledById(rows[0].id).catch(() => {})
    await audit(actor(request), 'match.create', 'match', rows[0].id, d)
    return rows[0]
  })

  app.put('/matches/:id', async (request) => {
    const d = matchPayload(request.body || {})
    const updated = await tx(async (db) => {
      const { rows } = await db.query('SELECT m.*, g.name AS game_name, g.draw_status FROM matches m JOIN games g ON g.id = m.game_id WHERE m.id = $1', [request.params.id])
      const m = rows[0]
      if (!m) throw new HttpError(404, 'Match introuvable')
      if (m.status === 'finished' && (d.participant1_id !== m.participant1_id || d.participant2_id !== m.participant2_id)) {
        throw new HttpError(409, 'Rouvrez le match (statut différent de « Terminée ») avant de changer les adversaires')
      }
      const status = d.status === 'finished' && m.status !== 'finished' ? m.status : d.status
      if (m.status === 'finished' && status !== 'finished') await saveResult(db, m.id, { status })
      await db.query(
        `UPDATE matches SET participant1_id = $1, participant2_id = $2, scheduled_at = $3, location = $4, status = $5,
                pool_id = COALESCE($6, pool_id), phase_id = COALESCE($7, phase_id), updated_at = NOW() WHERE id = $8`,
        [d.participant1_id, d.participant2_id, d.scheduled_at, d.location, status, d.pool_id, d.phase_id, m.id]
      )
      const moved = String(m.scheduled_at?.toISOString?.() || '') !== String(d.scheduled_at?.toISOString() || '') || m.status !== status
      const newlyScheduled = d.scheduled_at && String(m.scheduled_at?.toISOString?.() || '') !== String(d.scheduled_at.toISOString())
      if (m.draw_status === 'published' && moved) {
        const label = { postponed: 'reportée', cancelled: 'annulée', live: 'en cours' }[status]
        await notify({
          type: 'schedule',
          title: label ? `Rencontre ${label} : ${m.game_name}` : `Calendrier mis à jour : ${m.game_name}`,
          message: d.scheduled_at ? `Nouvelle date : ${d.scheduled_at.toLocaleString('fr-FR', { timeZone: process.env.APP_TIMEZONE || 'Africa/Abidjan' })}` : '',
          gameId: m.game_id
        }, db)
      }
      return { id: m.id, email: m.draw_status === 'published' && newlyScheduled }
    })
    if (updated.email) await mailMatchScheduledById(updated.id).catch(() => {})
    await audit(actor(request), 'match.update', 'match', updated.id, d)
    return { ok: true, id: updated.id }
  })

  app.put('/matches/:id/result', async (request) => {
    const body = request.body || {}
    const status = STATUSES.includes(body.status) ? body.status : 'finished'
    await tx(async (db) => {
      const match = await saveResult(db, Number(request.params.id), { score1: body.score1, score2: body.score2, winnerId: body.winner_id, status })
      const { rows } = await db.query(
        `SELECT g.name, g.draw_status, TRIM(p1.first_name || ' ' || p1.last_name) AS a, TRIM(p2.first_name || ' ' || p2.last_name) AS b
         FROM matches m JOIN games g ON g.id = m.game_id
         LEFT JOIN participants p1 ON p1.id = m.participant1_id LEFT JOIN participants p2 ON p2.id = m.participant2_id WHERE m.id = $1`,
        [match.id]
      )
      const info = rows[0]
      if (status === 'finished' && info.draw_status === 'published') {
        const score = body.score1 !== '' && body.score1 != null ? ` ${body.score1} - ${body.score2} ` : ' vs '
        await notify({ type: 'result', title: `Résultat ${info.name}`, message: `${info.a}${score}${info.b}`, gameId: match.game_id }, db)
      }
      await audit(actor(request), 'match.result', 'match', match.id, body, db)
    })
    return { ok: true }
  })

  app.delete('/matches/:id', async (request) => {
    const { rows } = await pool.query('DELETE FROM matches WHERE id = $1 RETURNING id', [request.params.id])
    if (!rows[0]) throw new HttpError(404, 'Match introuvable')
    await audit(actor(request), 'match.delete', 'match', rows[0].id)
    return { ok: true }
  })

  // matchs du jour : toutes les confrontations d'une date, groupées par jeu — saisie rapide des résultats
  app.get('/schedule/day', async (request) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(request.query?.date || '') ? request.query.date : new Date().toISOString().slice(0, 10)
    const { rows: matches } = await pool.query(
      `SELECT m.id, m.game_id, m.round, m.branch, m.label, m.status, m.scheduled_at, m.location, m.is_bye,
              m.participant1_id, m.participant2_id,
              TRIM(p1.first_name || ' ' || p1.last_name) AS participant1_name,
              TRIM(p2.first_name || ' ' || p2.last_name) AS participant2_name,
              r.score1, r.score2, r.winner_id, g.name AS game_name, g.slug AS game_slug, g.format
       FROM matches m JOIN games g ON g.id = m.game_id
       LEFT JOIN participants p1 ON p1.id = m.participant1_id
       LEFT JOIN participants p2 ON p2.id = m.participant2_id
       LEFT JOIN match_results r ON r.match_id = m.id
       WHERE (m.scheduled_at AT TIME ZONE 'UTC')::date = $1::date
       ORDER BY m.scheduled_at, g.sort_order`,
      [date]
    )
    const { rows: tables } = await pool.query(
      `SELECT t.id, t.game_id, t.round, t.branch, t.label, t.status, t.scheduled_at, g.name AS game_name, g.slug AS game_slug
       FROM game_tables t JOIN games g ON g.id = t.game_id
       WHERE (t.scheduled_at AT TIME ZONE 'UTC')::date = $1::date
       ORDER BY t.scheduled_at, g.sort_order`,
      [date]
    )
    let tablePlayers = []
    if (tables.length) {
      const { rows: tp } = await pool.query(
        `SELECT gtp.table_id, gtp.participant_id AS id, gtp.rank, TRIM(p.first_name || ' ' || p.last_name) AS name
         FROM game_table_players gtp JOIN participants p ON p.id = gtp.participant_id
         WHERE gtp.table_id = ANY($1::int[]) ORDER BY gtp.slot`,
        [tables.map((t) => t.id)]
      )
      tablePlayers = tp
    }
    const tablesFull = tables.map((t) => ({
      ...t,
      players: tablePlayers.filter((p) => p.table_id === t.id).map(({ id, name, rank }) => ({ id, name, rank, advanced: rank != null && rank <= 2 }))
    }))
    // jours qui ont des confrontations (pour la navigation par date)
    const { rows: days } = await pool.query(
      `SELECT jour, SUM(n)::int AS total FROM (
         SELECT (scheduled_at AT TIME ZONE 'UTC')::date AS jour, COUNT(*) AS n FROM matches WHERE scheduled_at IS NOT NULL GROUP BY jour
         UNION ALL
         SELECT (scheduled_at AT TIME ZONE 'UTC')::date AS jour, COUNT(*) AS n FROM game_tables WHERE scheduled_at IS NOT NULL GROUP BY jour
       ) x GROUP BY jour ORDER BY jour`
    )
    const byGame = {}
    for (const m of matches) {
      if (!byGame[m.game_slug]) byGame[m.game_slug] = { slug: m.game_slug, name: m.game_name, format: m.format, matches: [], tables: [] }
      byGame[m.game_slug].matches.push(m)
    }
    for (const t of tablesFull) {
      if (!byGame[t.game_slug]) byGame[t.game_slug] = { slug: t.game_slug, name: t.game_name, format: 'tables', matches: [], tables: [] }
      byGame[t.game_slug].tables.push(t)
    }
    // participants inscrits par jeu — nécessaires à l'éditeur de rencontre
    const gameIds = [...new Set([...matches.map((m) => m.game_id), ...tablesFull.map((t) => t.game_id)])]
    const participantsByGame = {}
    if (gameIds.length) {
      const { rows: regs } = await pool.query(
        `SELECT rg.game_id, p.id, p.first_name, p.last_name FROM registration_games rg
         JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
         WHERE rg.game_id = ANY($1::int[]) ORDER BY p.last_name, p.first_name`,
        [gameIds]
      )
      for (const r of regs) {
        if (!participantsByGame[r.game_id]) participantsByGame[r.game_id] = []
        participantsByGame[r.game_id].push({ id: r.id, first_name: r.first_name, last_name: r.last_name })
      }
    }
    const gamesOut = Object.values(byGame)
    // attache les participants au bon jeu via les ids présents dans les matchs/tables
    const gameIdBySlug = {}
    for (const m of matches) gameIdBySlug[m.game_slug] = m.game_id
    for (const t of tablesFull) gameIdBySlug[t.game_slug] = t.game_id
    for (const g of gamesOut) g.participants = participantsByGame[gameIdBySlug[g.slug]] || []
    return {
      date,
      days: days.map((d) => ({ date: d.jour.toISOString().slice(0, 10), total: d.total })),
      games: gamesOut
    }
  })

  // classement d'une table (format tables convergentes) : rankings = [{ participantId, rank }] complet
  app.put('/tables/:id/result', async (request) => {
    const rankings = Array.isArray(request.body?.rankings) ? request.body.rankings : []
    await tx(async (db) => {
      const { saveTableResult } = await import('../services/gametables.js')
      await saveTableResult(db, Number(request.params.id), rankings)
      await audit(actor(request), 'table.result', 'table', Number(request.params.id), { count: rankings.length }, db)
    })
    return { ok: true }
  })

  app.post('/tables/:id/reset', async (request) => {
    await tx(async (db) => {
      const { resetTableResult } = await import('../services/gametables.js')
      await resetTableResult(db, Number(request.params.id))
      await audit(actor(request), 'table.reset', 'table', Number(request.params.id), {})
    })
    return { ok: true }
  })

  app.get('/settings', async () => {
    const settings = await getSettings()
    maskSecrets(settings)
    return { settings, registration: registrationState(settings) }
  })

  app.put('/settings', async (request) => {
    const body = request.body || {}
    const values = Object.fromEntries(EDITABLE_SETTINGS.filter((k) => k in body).map((k) => [k, cleanText(body[k], 2000)]))
    for (const k of SECRET_SETTINGS) { if (!values[k] || values[k] === '••••••••') delete values[k] }
    for (const key of ['registration_deadline', 'draw_publication_date', 'football_deadline', 'football_match_date', 'invisibility_deadline', 'invisibility_reveal_open', 'invisibility_reveal_close']) {
      if (values[key]) {
        const d = new Date(values[key])
        if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Date invalide')
        values[key] = d.toISOString()
      }
    }
    const before = await getSettings()
    await setSettings(values)
    // la date et le lieu généraux du football s'appliquent aux deux rencontres
    if ('football_match_date' in values && values.football_match_date !== before.football_match_date) {
      await pool.query('UPDATE football_matches SET match_date = $1, updated_at = NOW()', [values.football_match_date || null])
    }
    if ('football_location' in values && values.football_location !== before.football_location) {
      await pool.query('UPDATE football_matches SET location = $1, updated_at = NOW()', [values.football_location])
    }
    if (values.registrations_closed === 'true' && before.registrations_closed !== 'true') {
      await notify({ type: 'registration', title: 'Inscriptions clôturées', message: 'Merci à tous les participants ! Les tirages au sort sont en préparation.' })
    }
    await audit(actor(request), 'settings.update', null, null, Object.fromEntries(Object.entries(values).filter(([k]) => !SECRET_SETTINGS.includes(k))))
    const settings = await getSettings()
    maskSecrets(settings)
    return { settings, registration: registrationState(settings) }
  })

  // ---------- E-mails ----------
  app.get('/emails', async (request) => {
    const clauses = []
    const values = []
    if (request.query?.status) { clauses.push(`status = $${values.length + 1}`); values.push(cleanText(request.query.status, 20)) }
    if (request.query?.q) { clauses.push(`(recipient ILIKE $${values.length + 1} OR subject ILIKE $${values.length + 1})`); values.push(`%${cleanText(request.query.q, 80)}%`) }
    const { rows } = await pool.query(
      `SELECT id, recipient, subject, type, status, error, created_at, sent_at FROM email_logs${clauses.length ? ` WHERE ${clauses.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 200`,
      values
    )
    const stats = (await pool.query("SELECT status, COUNT(*)::int AS count FROM email_logs GROUP BY status")).rows
    const { quotaUsage } = await import('../services/mailer.js')
    return { emails: rows, stats: Object.fromEntries(stats.map((s) => [s.status, s.count])), quota: await quotaUsage() }
  })

  // ---------- Bilan de fin d edition : donnees du diaporama ----------
  app.get('/presentation', async () => {
    const { buildPresentation } = await import('../services/presentation.js')
    return buildPresentation(pool)
  })

  // ---------- Convocations : sommer des joueurs de venir à telle heure sous peine de forfait ----------
  app.get('/convocations/candidates', async (request) => {
    const gameId = Number(request.query?.gameId)
    if (!gameId) throw new HttpError(400, 'gameId requis')
    const { convocationCandidates } = await import('../services/convocations.js')
    return { candidates: await convocationCandidates(gameId) }
  })

  app.post('/convocations', async (request) => {
    return tx(async (db) => {
      const { sendConvocations } = await import('../services/convocations.js')
      return sendConvocations({
        gameId: Number(request.body?.gameId),
        participantIds: (request.body?.participantIds || []).map(Number).filter(Boolean),
        time: request.body?.time,
        message: request.body?.message
      }, actor(request), db)
    })
  })

  // ---------- Validation des e-mails avant envoi ----------
  // Plus aucun e-mail automatique ne part directement : tout est regroupé par
  // (type, sujet) et attend la validation de l'admin. Valider un groupe envoie
  // tous ses e-mails ; rejeter les annule définitivement.

  // groupes en attente de validation, avec aperçu des destinataires
  app.get('/emails/pending-approval', async () => {
    const { rows } = await pool.query(
      `SELECT type, subject, COUNT(*)::int AS count, MIN(created_at) AS first_at, MAX(created_at) AS last_at
       FROM email_logs WHERE status = 'approval'
       GROUP BY type, subject ORDER BY first_at`
    )
    const { rows: recipients } = await pool.query(
      `SELECT type, subject, recipient FROM email_logs WHERE status = 'approval' ORDER BY recipient`
    )
    return {
      groups: rows.map((g) => ({
        type: g.type,
        subject: g.subject,
        count: g.count,
        first_at: g.first_at,
        recipients: recipients.filter((r) => r.type === g.type && r.subject === g.subject).map((r) => r.recipient)
      }))
    }
  })

  function groupFilter(body, values) {
    // cible soit des ids précis, soit un groupe entier (type + sujet)
    const ids = (body?.ids || []).map(Number).filter(Boolean)
    if (ids.length) { values.push(ids); return { sql: `id = ANY($${values.length}::int[])`, target: 'ids' } }
    if (body?.type && body?.subject) {
      values.push(String(body.type), String(body.subject))
      return { sql: `type = $${values.length - 1} AND subject = $${values.length}`, target: 'group' }
    }
    return null
  }

  // valider : les e-mails passent en file d'envoi et partent immédiatement
  app.post('/emails/approve', async (request) => {
    const values = []
    const filter = groupFilter(request.body, values)
    if (!filter) throw new HttpError(400, 'Sélectionnez un groupe ou des e-mails à valider')
    const { rowCount } = await pool.query(
      `UPDATE email_logs SET status = 'pending', error = NULL WHERE status = 'approval' AND ${filter.sql}`,
      values
    )
    await audit(actor(request), 'emails.approve', 'email_log', null, { count: rowCount, by: filter.target })
    // expédition immédiate — pas besoin d'attendre le prochain passage du planificateur
    const { deliverPending } = await import('../services/mailer.js')
    deliverPending(rowCount + 5).catch(() => {})
    return { ok: true, approved: rowCount }
  })

  // rejeter : les e-mails du groupe sont annulés et ne partiront jamais
  app.post('/emails/reject', async (request) => {
    const values = []
    const filter = groupFilter(request.body, values)
    if (!filter) throw new HttpError(400, 'Sélectionnez un groupe ou des e-mails à rejeter')
    const { rowCount } = await pool.query(
      `UPDATE email_logs SET status = 'cancelled', error = 'rejeté avant envoi par l’administration' WHERE status = 'approval' AND ${filter.sql}`,
      values
    )
    await audit(actor(request), 'emails.reject', 'email_log', null, { count: rowCount, by: filter.target })
    return { ok: true, rejected: rowCount }
  })

  // annulation d'e-mails en attente/différés — ils ne partiront jamais
  app.post('/emails/cancel', async (request) => {
    const ids = (request.body?.ids || []).map(Number).filter(Boolean)
    if (!ids.length) throw new HttpError(400, 'Sélectionnez au moins un e-mail')
    const { rowCount } = await pool.query(
      "UPDATE email_logs SET status = 'cancelled', error = 'annulé par l’administration' WHERE id = ANY($1::int[]) AND status IN ('pending', 'deferred')",
      [ids]
    )
    await audit(actor(request), 'emails.cancel', 'email_log', null, { ids, cancelled: rowCount })
    return { ok: true, cancelled: rowCount }
  })

  // remise en file d'un e-mail annulé ou échoué
  app.post('/emails/requeue', async (request) => {
    const ids = (request.body?.ids || []).map(Number).filter(Boolean)
    if (!ids.length) throw new HttpError(400, 'Sélectionnez au moins un e-mail')
    const { rowCount } = await pool.query(
      "UPDATE email_logs SET status = 'pending', error = NULL WHERE id = ANY($1::int[]) AND status IN ('cancelled', 'failed')",
      [ids]
    )
    await audit(actor(request), 'emails.requeue', 'email_log', null, { ids, requeued: rowCount })
    return { ok: true, requeued: rowCount }
  })

  // suppression définitive de lignes du journal
  app.post('/emails/delete', async (request) => {
    const ids = (request.body?.ids || []).map(Number).filter(Boolean)
    if (!ids.length) throw new HttpError(400, 'Sélectionnez au moins un e-mail')
    const { rowCount } = await pool.query('DELETE FROM email_logs WHERE id = ANY($1::int[])', [ids])
    await audit(actor(request), 'emails.delete', 'email_log', null, { ids, deleted: rowCount })
    return { ok: true, deleted: rowCount }
  })

  app.post('/emails/test', async (request) => {
    const to = normalizeEmail(request.body?.to)
    if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new HttpError(400, 'Adresse e-mail invalide')
    const { queueEmail, deliver } = await import('../services/mailer.js')
    const id = await queueEmail({
      to, type: 'test',
      subject: 'E-mail de test — Festivités TORONTO 2026',
      body: `Bonjour,\n\nCeci est un e-mail de test envoyé depuis l'administration TORONTO 2026.\nSi vous le recevez, la configuration SMTP fonctionne correctement.\n\n— TORONTO 2026`
    })
    const result = await deliver(id)
    await audit(actor(request), 'email.test', null, null, { to, result })
    return { result, id }
  })

  // test direct des canaux de secours — chaque canal est testé indépendamment et
  // reçoit son propre e-mail de test : on sait ainsi exactement lequel fonctionne.
  app.post('/emails/test-smtp', async (request) => {
    const to = normalizeEmail(request.body?.to)
    if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new HttpError(400, 'Adresse e-mail invalide')
    const settings = await getSettings()
    const from = settings.smtp_from || settings.resend_from || 'TORONTO GAME 2026 <no-reply@jaguarsunsa.com>'
    const results = []

    // 1. Brevo (API HTTPS)
    if (settings.brevo_api_key) {
      const { brevoSend } = await import('../services/mailer.js')
      try {
        await brevoSend(settings.brevo_api_key, {
          from, to,
          subject: 'Test du canal Brevo — Festivités TORONTO 2026',
          text: `Bonjour,\n\nCet e-mail est passé par l'API Brevo (HTTPS).\nSi vous le recevez, le canal Brevo est opérationnel.\n\n— TORONTO 2026`
        })
        results.push({ channel: 'brevo', result: 'sent', hint: '' })
      } catch (err) {
        const msg = String(err.message || err).slice(0, 300)
        let hint = 'Vérifiez la clé API Brevo.'
        if (/401|unauthorized|key/i.test(msg)) hint = 'Clé API invalide ou révoquée — régénérez-la dans Brevo (SMTP & API → Clés API).'
        if (/sender|from|400/i.test(msg)) hint = 'Adresse expéditrice non validée : dans Brevo, menu Expéditeurs, ajoutez l’adresse visible dans « Expéditeur affiché » et cliquez le lien de vérification.'
        results.push({ channel: 'brevo', result: 'failed', error: msg, hint })
      }
    }

    // 2. SMTP classique (Zoho par ex.) — nécessite des ports SMTP ouverts (hébergeur payant)
    const { buildTransporter } = await import('../services/mailer.js')
    const transport = buildTransporter(settings)
    if (transport) {
      try {
        await transport.verify()
      } catch (err) {
        const msg = String(err.message || err).slice(0, 300)
        let hint = 'Vérifiez l’hôte, le port et le mot de passe.'
        if (/auth|credential|535|534/i.test(msg)) hint = 'Authentification refusée : si la double authentification est active sur Zoho, il faut un mot de passe d’application.'
        if (/timeout|ETIMEDOUT|ECONNREFUSED/i.test(msg)) hint = 'Connexion impossible — si vous venez de passer en offre payante, redémarrez le service Render (Manual Deploy) pour appliquer les nouvelles règles réseau.'
        results.push({ channel: 'smtp', result: 'failed', step: 'connexion', error: msg, hint })
      }
      if (!results.some((r) => r.channel === 'smtp')) {
        try {
          await transport.sendMail({
            from, to,
            subject: 'Test du canal SMTP/Zoho — Festivités TORONTO 2026',
            text: `Bonjour,\n\nCet e-mail est passé par le serveur SMTP (Zoho).\nSi vous le recevez, le canal SMTP est opérationnel.\n\n— TORONTO 2026`
          })
          results.push({ channel: 'smtp', result: 'sent', hint: '' })
        } catch (err) {
          const msg = String(err.message || err).slice(0, 300)
          let hint = 'Connexion réussie mais envoi refusé.'
          if (/sender|from|553|550|relay/i.test(msg)) hint = 'Adresse expéditrice refusée : Zoho exige que l’adresse d’envoi soit identique au compte SMTP (ou un alias vérifié).'
          results.push({ channel: 'smtp', result: 'failed', step: 'envoi', error: msg, hint })
        }
      }
    }

    if (!results.length) throw new HttpError(400, 'Aucun canal de secours configuré — renseignez Brevo ou le SMTP dans Paramètres.')
    await audit(actor(request), 'email.test_smtp', null, null, { to, results: results.map((r) => `${r.channel}:${r.result}`).join(',') })
    return { results }
  })

app.post('/emails/retry', async () => {
    const { rows } = await pool.query("UPDATE email_logs SET status = 'pending', error = NULL WHERE status = 'failed' RETURNING id")
    const n = await deliverPending(rows.length || 20)
    await audit(actor(request), 'email.retry', null, null, { count: n })
    return { retried: n }
  })

  app.post('/emails/broadcast', async (request) => {
    const subject = cleanText(request.body?.subject, 200)
    const message = cleanText(request.body?.message, 5000)
    if (!subject || !message) throw new HttpError(400, 'Sujet et message obligatoires')
    const { queueEmail } = await import('../services/mailer.js')
    const settings = await getSettings()
    const { rows } = await pool.query('SELECT email, first_name FROM participants ORDER BY created_at')
    for (const p of rows) {
      await queueEmail({
        to: p.email, type: 'broadcast', subject,
        body: `Bonjour ${p.first_name},\n\n${message}\n\n—\n${settings.event_title || 'Festivités TORONTO 2026'}`
      })
    }
    await audit(actor(request), 'email.broadcast', null, null, { subject, count: rows.length })
    return { queued: rows.length }
  })

  app.get('/notifications', async () => {
    const { rows } = await pool.query('SELECT n.*, g.name AS game_name FROM notifications n LEFT JOIN games g ON g.id = n.game_id ORDER BY n.created_at DESC LIMIT 200')
    return rows
  })

  app.post('/notifications', async (request) => {
    const title = cleanText(request.body?.title, 150)
    if (!title) throw new HttpError(400, 'Titre obligatoire')
    await notify({
      type: cleanText(request.body?.type, 30) || 'info', title, message: cleanText(request.body?.message, 1000),
      gameId: toInt(request.body?.game_id), isPublic: request.body?.is_public !== false
    })
    await audit(actor(request), 'notification.create', null, null, { title })
    return { ok: true }
  })

  app.delete('/notifications/:id', async (request) => {
    await pool.query('DELETE FROM notifications WHERE id = $1', [request.params.id])
    await audit(actor(request), 'notification.delete', 'notification', Number(request.params.id))
    return { ok: true }
  })

  app.get('/audit', async () => {
    const { rows } = await pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 300')
    return rows
  })
}
