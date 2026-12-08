import { pool, tx } from '../db.js'
import {
  HttpError, audit, cleanText, compareSecret, getSettings, hashSecret,
  isProEmail, isValidEmail, isValidPassword, normalizeEmail, registrationState, signToken, verifyToken
} from '../utils/helpers.js'
import { FORMATS, computeStandings, loadGameBoard, saveResult } from '../services/tournament.js'
import { mailWelcome, mailTeamInvite, mailTeamFormed, mailDraftTurn, mailDraftComplete } from '../services/mailer.js'
import { getDraft, draftPick } from '../services/cod.js'
import { myTeam, formDuoTeam, leaveTeam, teamState } from '../services/teams.js'

const MODE_LABELS = {
  solo: 'Élimination directe jusqu’au vainqueur',
  duo: 'Élimination directe jusqu’au vainqueur — par équipe de 2',
  teams: 'Équipes formées par draft après la partie de dispatching, puis élimination directe jusqu’au vainqueur'
}
const TZ = process.env.APP_TIMEZONE || 'Africa/Abidjan'
const PUBLIC_SETTINGS = ['event_title', 'event_tagline', 'event_intro', 'final_date', 'final_location', 'registration_deadline', 'draw_publication_date', 'competition_start']
const strictLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

async function activeGames(db = pool) {
  const { rows } = await db.query(
    `SELECT g.id, g.slug, g.name, g.description, g.icon, g.format, g.game_mode, g.draw_status,
            COUNT(rg.registration_id)::int AS participant_count
     FROM games g LEFT JOIN registration_games rg ON rg.game_id = g.id
     WHERE g.active GROUP BY g.id ORDER BY g.sort_order, g.name`
  )
  return rows.map((g) => ({
    ...g,
    format_label: FORMATS[g.format],
    mode_label: MODE_LABELS[g.game_mode || 'solo'],
    published: g.draw_status === 'published'
  }))
}

async function loadRegistration(participantId, db = pool) {
  const { rows } = await db.query(
    `SELECT p.id, p.email, p.first_name, p.last_name, p.phone, r.id AS registration_id, r.update_count, r.created_at, r.updated_at,
            COALESCE(s.content, '') AS suggestion,
            COALESCE(ARRAY_AGG(rg.game_id) FILTER (WHERE rg.game_id IS NOT NULL), '{}') AS game_ids
     FROM participants p JOIN registrations r ON r.participant_id = p.id
     LEFT JOIN registration_games rg ON rg.registration_id = r.id
     LEFT JOIN suggestions s ON s.participant_id = p.id
     WHERE p.id = $1 GROUP BY p.id, r.id, s.content`,
    [participantId]
  )
  return rows[0] || null
}

function validateForm(body, { partial = false } = {}) {
  const data = {
    firstName: cleanText(body.firstName, 80),
    lastName: cleanText(body.lastName, 80),
    phone: cleanText(body.phone, 30),
    suggestion: cleanText(body.suggestion, 2000),
    gameIds: [...new Set((Array.isArray(body.gameIds) ? body.gameIds : []).map(Number).filter(Number.isInteger))]
  }
  if (!partial) data.email = normalizeEmail(body.email)
  if (!partial && !isValidEmail(data.email)) throw new HttpError(400, 'Adresse e-mail invalide')
  if (!partial && !isProEmail(data.email)) throw new HttpError(400, 'Seules les adresses professionnelles @gs2e.ci sont acceptÃ©es')
  if (!data.firstName || !data.lastName) throw new HttpError(400, 'Le nom et le prÃ©nom sont obligatoires')
  if (!/^[+\d][\d\s.-]{7,}$/.test(data.phone)) throw new HttpError(400, 'NumÃ©ro de tÃ©lÃ©phone invalide')
  if (!data.gameIds.length) throw new HttpError(400, 'SÃ©lectionnez au moins un jeu')
  return data
}

async function assertGamesSelectable(db, gameIds, previous = []) {
  const { rows } = await db.query('SELECT id, name, active, draw_status FROM games WHERE id = ANY($1::int[])', [[...new Set([...gameIds, ...previous])]])
  const byId = new Map(rows.map((g) => [g.id, g]))
  for (const id of gameIds) {
    if (!byId.get(id)?.active && !previous.includes(id)) throw new HttpError(400, 'Un des jeux sÃ©lectionnÃ©s nâ€™est pas disponible')
  }
  const changed = [...gameIds.filter((id) => !previous.includes(id)), ...previous.filter((id) => !gameIds.includes(id))]
  const locked = changed.map((id) => byId.get(id)).filter((g) => g && g.draw_status !== 'none')
  if (locked.length) throw new HttpError(409, `Le tirage au sort a dÃ©jÃ  Ã©tÃ© effectuÃ© pour : ${locked.map((g) => g.name).join(', ')}`)
}

async function assertOpen(db) {
  const state = registrationState(await getSettings(db))
  if (!state.open) throw new HttpError(403, 'Les inscriptions sont clÃ´turÃ©es')
}

async function saveSelection(db, participantId, registrationId, data) {
  await db.query('DELETE FROM registration_games WHERE registration_id = $1', [registrationId])
  for (const gameId of data.gameIds) {
    await db.query('INSERT INTO registration_games(registration_id, game_id) VALUES ($1, $2)', [registrationId, gameId])
  }
  if (data.suggestion) {
    await db.query(
      `INSERT INTO suggestions(participant_id, content) VALUES ($1, $2)
       ON CONFLICT (participant_id) DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()`,
      [participantId, data.suggestion]
    )
  } else {
    await db.query('DELETE FROM suggestions WHERE participant_id = $1', [participantId])
  }
}

function participantFromRequest(request) {
  const token = (request.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const payload = verifyToken(token, 'participant')
  if (!payload) throw new HttpError(401, 'Session expirÃ©e, veuillez vous identifier Ã  nouveau')
  return payload.pid
}

async function publishedGame(slug) {
  const { rows } = await pool.query('SELECT * FROM games WHERE slug = $1 AND active', [slug])
  const game = rows[0]
  if (!game) throw new HttpError(404, 'CompÃ©tition introuvable')
  if (game.draw_status !== 'published') throw new HttpError(403, 'Le tirage au sort de cette compÃ©tition nâ€™est pas encore publiÃ©')
  return game
}

export async function publicRoutes(app) {
  app.get('/overview', async () => {
    const settings = await getSettings()
    const games = await activeGames()
    const { rows: notifications } = await pool.query(
      'SELECT n.id, n.type, n.title, n.message, n.created_at, g.slug AS game_slug FROM notifications n LEFT JOIN games g ON g.id = n.game_id WHERE n.is_public ORDER BY n.created_at DESC LIMIT 8'
    )
    const { rows: stats } = await pool.query("SELECT COUNT(*)::int AS participants FROM registrations")
    return {
      settings: Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, settings[k] ?? ''])),
      registration: registrationState(settings),
      games,
      anyPublished: games.some((g) => g.published),
      participants: stats[0].participants,
      notifications,
      serverTime: new Date().toISOString()
    }
  })

  app.post('/registration/check', strictLimit, async (request) => {
    const email = normalizeEmail(request.body?.email)
    if (!isValidEmail(email)) throw new HttpError(400, 'Adresse e-mail invalide')
    if (!isProEmail(email)) throw new HttpError(400, 'Seules les adresses professionnelles @gs2e.ci sont acceptÃ©es')
    const settings = await getSettings()
    const { rows } = await pool.query('SELECT id FROM participants WHERE email = $1', [email])
    return { exists: !!rows[0], registration: registrationState(settings) }
  })

  app.post('/registration', strictLimit, async (request, reply) => {
    const data = validateForm(request.body || {})
    const password = String(request.body?.password || '')
    if (!isValidPassword(password)) throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractÃ¨res')
    const result = await tx(async (db) => {
      await assertOpen(db)
      await assertGamesSelectable(db, data.gameIds)
      let participant
      try {
        const { rows } = await db.query(
          `INSERT INTO participants(email, first_name, last_name, phone, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [data.email, data.firstName, data.lastName.toUpperCase(), data.phone, await hashSecret(password)]
        )
        participant = rows[0]
      } catch (err) {
        if (err.code === '23505') throw new HttpError(409, 'Cette adresse e-mail est dÃ©jÃ  inscrite. Connectez-vous pour modifier votre inscription.')
        throw err
      }
      const { rows } = await db.query('INSERT INTO registrations(participant_id) VALUES ($1) RETURNING id', [participant.id])
      await saveSelection(db, participant.id, rows[0].id, data)
      await audit(`participant:${data.email}`, 'registration.create', 'participant', participant.id, { games: data.gameIds }, db)
      const { rows: gameNames } = await db.query('SELECT name FROM games WHERE id = ANY($1::int[]) ORDER BY sort_order', [data.gameIds])
      await mailWelcome({ email: data.email, first_name: data.firstName }, gameNames.map((g) => g.name), db)
      // rattache au nouveau compte les invitations de coéquipier envoyées à son adresse avant son inscription
      await db.query('UPDATE team_invitations SET invitee_id = $1 WHERE invitee_email = $2 AND invitee_id IS NULL', [participant.id, data.email])
      return participant.id
    })
    reply.code(201)
    return {
      token: signToken({ type: 'participant', pid: result }, '7d'),
      registration: await loadRegistration(result)
    }
  })

  app.post('/registration/access', strictLimit, async (request) => {
    const email = normalizeEmail(request.body?.email)
    const password = String(request.body?.password || '')
    const settings = await getSettings()
    const { rows } = await pool.query('SELECT id, password_hash FROM participants WHERE email = $1', [email])
    const participant = rows[0]
    if (!participant) throw new HttpError(404, 'Aucune inscription trouvÃ©e pour cette adresse')
    if (!participant.password_hash || !(await compareSecret(password, participant.password_hash))) {
      throw new HttpError(401, 'Mot de passe incorrect')
    }
    return {
      token: signToken({ type: 'participant', pid: participant.id }, '7d'),
      registration: await loadRegistration(participant.id),
      state: registrationState(settings)
    }
  })

  app.put('/registration/password', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const current = String(request.body?.current || '')
    const next = String(request.body?.next || '')
    if (!isValidPassword(next)) throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 8 caractÃ¨res')
    const { rows } = await pool.query('SELECT email, password_hash FROM participants WHERE id = $1', [pid])
    if (!rows[0]) throw new HttpError(404, 'Participant introuvable')
    if (!(await compareSecret(current, rows[0].password_hash))) throw new HttpError(400, 'Mot de passe actuel incorrect')
    await pool.query('UPDATE participants SET password_hash = $1, updated_at = NOW() WHERE id = $2', [await hashSecret(next), pid])
    await audit(`participant:${rows[0].email}`, 'participant.password_change', 'participant', pid)
    return { ok: true }
  })

  app.get('/registration/me', async (request) => {
    const registration = await loadRegistration(participantFromRequest(request))
    if (!registration) throw new HttpError(404, 'Inscription introuvable')
    return { registration, state: registrationState(await getSettings()) }
  })

  // Suppression du compte par le participant â€” uniquement avant la clÃ´ture des inscriptions
  app.delete('/registration/me', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    await tx(async (db) => {
      await assertOpen(db)
      const { rows } = await db.query('SELECT id, email FROM participants WHERE id = $1', [pid])
      if (!rows[0]) throw new HttpError(404, 'Compte introuvable')
      // impossible si des rencontres existent dÃ©jÃ  (tirage effectuÃ©) : le forfait prend le relais
      const { rows: engaged } = await db.query(
        'SELECT 1 FROM matches WHERE participant1_id = $1 OR participant2_id = $1 LIMIT 1', [pid]
      )
      if (engaged.length) throw new HttpError(409, 'Vous Ãªtes dÃ©jÃ  engagÃ© dans un tirage : la suppression est impossible. DÃ©clarez forfait Ã  la place.')
      await db.query('DELETE FROM participants WHERE id = $1', [pid])
      await audit(`participant:${rows[0].email}`, 'participant.self_delete', 'participant', pid, null, db)
    })
    return { ok: true }
  })

  // Forfait sur un jeu (ou tous) â€” n'efface pas le compte. Uniquement aprÃ¨s la clÃ´ture des inscriptions.
  app.post('/registration/forfeit', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.body?.gameId) || null
    const result = await tx(async (db) => {
      const state = registrationState(await getSettings(db))
      if (state.open) throw new HttpError(403, 'Le forfait nâ€™est possible quâ€™aprÃ¨s la date limite dâ€™inscription. En attendant, modifiez simplement vos jeux depuis Â« Modifier mon inscription Â».')
      const { rows: reg } = await db.query('SELECT id FROM registrations WHERE participant_id = $1', [pid])
      if (!reg[0]) throw new HttpError(404, 'Inscription introuvable')
      const filter = gameId ? 'AND rg.game_id = $2' : ''
      const values = gameId ? [reg[0].id, gameId] : [reg[0].id]
      const { rows: targets } = await db.query(
        `SELECT rg.game_id, g.name, g.draw_status FROM registration_games rg JOIN games g ON g.id = rg.game_id
         WHERE rg.registration_id = $1 AND NOT rg.forfeited ${filter}`,
        values
      )
      if (gameId && !targets.length) throw new HttpError(404, 'Jeu introuvable dans vos inscriptions ou dÃ©jÃ  forfait')
      let walkovers = 0
      for (const t of targets) {
        await db.query(
          'UPDATE registration_games SET forfeited = TRUE, forfeited_at = NOW() WHERE registration_id = $1 AND game_id = $2',
          [reg[0].id, t.game_id]
        )
        // tous les matchs non terminÃ©s avec adversaire connu sont perdus par forfait
        const { rows: open } = await db.query(
          `SELECT m.id, m.participant1_id, m.participant2_id FROM matches m
           WHERE m.game_id = $1 AND m.status IN ('scheduled', 'live', 'postponed') AND NOT m.is_bye
             AND (m.participant1_id = $2 OR m.participant2_id = $2)
             AND m.participant1_id IS NOT NULL AND m.participant2_id IS NOT NULL`,
          [t.game_id, pid]
        )
        for (const m of open) {
          const opponent = m.participant1_id === pid ? m.participant2_id : m.participant1_id
          // si l'adversaire est lui-mÃªme forfait, on laisse l'organisation trancher
          const { rows: oppForfeit } = await db.query(
            `SELECT 1 FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id
             WHERE r.participant_id = $1 AND rg.game_id = $2 AND rg.forfeited LIMIT 1`,
            [opponent, t.game_id]
          )
          if (oppForfeit.length) continue
          await saveResult(db, m.id, { winnerId: opponent, status: 'finished' })
          walkovers++
        }
        await audit(`participant:${pid}`, 'participant.forfeit', 'game', t.game_id, { walkovers }, db)
      }
      return { forfeited: targets.map((t) => t.game_id), names: targets.map((t) => t.name), walkovers }
    })
    return result
  })

  // Annulation d'un forfait â€” possible uniquement tant que le tirage n'est pas publiÃ©
  app.post('/registration/forfeit/cancel', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.body?.gameId)
    if (!gameId) throw new HttpError(400, 'Jeu obligatoire')
    await tx(async (db) => {
      const { rows } = await db.query(
        `SELECT rg.game_id, g.draw_status FROM registration_games rg
         JOIN registrations r ON r.id = rg.registration_id JOIN games g ON g.id = rg.game_id
         WHERE r.participant_id = $1 AND rg.game_id = $2 AND rg.forfeited`,
        [pid, gameId]
      )
      if (!rows[0]) throw new HttpError(404, 'Aucun forfait Ã  annuler pour ce jeu')
      if (rows[0].draw_status !== 'none') throw new HttpError(409, 'Le tirage a dÃ©jÃ  eu lieu : le forfait est dÃ©finitif. Contactez lâ€™organisation.')
      await db.query(
        `UPDATE registration_games SET forfeited = FALSE, forfeited_at = NULL
         WHERE registration_id = (SELECT id FROM registrations WHERE participant_id = $1) AND game_id = $2`,
        [pid, gameId]
      )
      await audit(`participant:${pid}`, 'participant.forfeit_cancel', 'game', gameId, null, db)
    })
    return { ok: true }
  })

  // ---------- CoÃ©quipier (jeux en duo : babifoot) ----------

  async function assertDuoGame(db, pid, gameId) {
    const { rows } = await db.query(
      `SELECT g.id, g.name, g.game_mode FROM games g
       JOIN registration_games rg ON rg.game_id = g.id
       JOIN registrations r ON r.id = rg.registration_id
       WHERE g.id = $1 AND r.participant_id = $2 AND g.game_mode = 'duo'`,
      [gameId, pid]
    )
    if (!rows[0]) throw new HttpError(404, 'Vous nâ€™Ãªtes pas inscrit Ã  ce jeu en Ã©quipe')
    return rows[0]
  }

  // Ã©tat coÃ©quipier : mon Ã©quipe, invitations reÃ§ues/envoyÃ©es, participants disponibles
  app.get('/registration/team/:gameId', async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.params.gameId)
    const game = await assertDuoGame(pool, pid, gameId)
    const state = await teamState(pool, gameId, pid)
    const { rows: [me] } = await pool.query('SELECT email FROM participants WHERE id = $1', [pid])
    return { game: { id: game.id, name: game.name }, me: { email: me.email }, ...state }
  })

  // inviter un coÃ©quipier â€” par id (dÃ©jÃ  inscrit) ou par e-mail (pas encore inscrit)
  app.post('/registration/team/invite', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.body?.gameId)
    const targetId = Number(request.body?.participantId) || null
    const targetEmail = String(request.body?.email || '').trim().toLowerCase()
    if (!targetId && !targetEmail) throw new HttpError(400, 'Choisissez un participant ou saisissez un e-mail')
    return tx(async (db) => {
      await assertOpen(db)
      const game = await assertDuoGame(db, pid, gameId)
      const existing = await myTeam(db, gameId, pid)
      if (existing) throw new HttpError(409, 'Vous avez dÃ©jÃ  un coÃ©quipier. Quittez dâ€™abord votre Ã©quipe pour en changer.')
      let invitee = null
      if (targetId) {
        const { rows } = await db.query(
          `SELECT p.id, p.email, p.first_name, p.last_name FROM participants p
           JOIN registrations r ON r.participant_id = p.id
           JOIN registration_games rg ON rg.registration_id = r.id AND rg.game_id = $1
           WHERE p.id = $2 AND NOT rg.forfeited`,
          [gameId, targetId]
        )
        invitee = rows[0]
        if (!invitee) throw new HttpError(404, 'Ce participant nâ€™est pas inscrit Ã  cette discipline')
        if (invitee.id === pid) throw new HttpError(400, 'Vous ne pouvez pas vous inviter vous-mÃªme')
        const mateTeam = await myTeam(db, gameId, invitee.id)
        if (mateTeam) throw new HttpError(409, 'Ce participant fait dÃ©jÃ  partie dâ€™une Ã©quipe')
      }
      const email = invitee ? invitee.email : targetEmail
      if (!targetId && !isProEmail(email)) throw new HttpError(400, 'Lâ€™e-mail du coÃ©quipier doit Ãªtre une adresse professionnelle @gs2e.ci')
      // si l'e-mail appartient Ã  un inscrit de la discipline, on lie l'invitation Ã  son compte :
      // elle devient visible dans son espace et il pourra l'accepter directement
      if (!invitee) {
        const { rows } = await db.query(
          `SELECT p.id, p.email, p.first_name, p.last_name FROM participants p
           JOIN registrations r ON r.participant_id = p.id
           JOIN registration_games rg ON rg.registration_id = r.id AND rg.game_id = $1
           WHERE p.email = $2 AND NOT rg.forfeited`,
          [gameId, email]
        )
        if (rows[0]) {
          invitee = rows[0]
          const mateTeam = await myTeam(db, gameId, invitee.id)
          if (mateTeam) throw new HttpError(409, 'Ce participant fait dÃ©jÃ  partie dâ€™une Ã©quipe')
        }
      }
      const { rows: [me] } = await db.query('SELECT first_name, last_name, email FROM participants WHERE id = $1', [pid])
      if (email === me.email) throw new HttpError(400, 'Vous ne pouvez pas vous inviter vous-mÃªme')
      // une seule invitation sortante Ã  la fois
      await db.query(
        `UPDATE team_invitations SET status = 'cancelled', responded_at = NOW()
         WHERE game_id = $1 AND inviter_id = $2 AND status = 'pending'`,
        [gameId, pid]
      )
      const { rows: [inv] = [] } = await db.query(
        `INSERT INTO team_invitations(game_id, inviter_id, invitee_id, invitee_email)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (game_id, inviter_id, invitee_email) DO UPDATE SET status = 'pending', invitee_id = EXCLUDED.invitee_id, responded_at = NULL, created_at = NOW()
         RETURNING id`,
        [gameId, pid, invitee?.id || null, email]
      )
      // rÃ©ciprocitÃ© : si l'invitÃ© m'avait dÃ©jÃ  invitÃ© â†’ Ã©quipe formÃ©e automatiquement
      let team = null
      if (invitee) {
        const { rows: mutual } = await db.query(
          `SELECT id FROM team_invitations WHERE game_id = $1 AND inviter_id = $2 AND invitee_id = $3 AND status = 'pending'`,
          [gameId, invitee.id, pid]
        )
        if (mutual.length) {
          team = await formDuoTeam(db, gameId, invitee.id, pid)
          const { rows: members } = await db.query(
            `SELECT p.id, p.email, p.first_name, TRIM(p.first_name || ' ' || p.last_name) AS name FROM participants p WHERE p.id = ANY($1)`,
            [[pid, invitee.id]]
          )
          await mailTeamFormed(members, game.name, db).catch(() => {})
        }
      }
      if (!team) {
        await mailTeamInvite(
          { first_name: me.first_name, last_name: me.last_name },
          email, invitee?.first_name || '', game.name, db
        ).catch(() => {})
      }
      await audit(`participant:${me.email}`, team ? 'team.autoformed' : 'team.invite', 'game', gameId, { invitee: email }, db)
      return { ok: true, autoformed: !!team, team }
    })
  })

  // accepter une invitation reÃ§ue
  app.post('/registration/team/accept', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const invitationId = Number(request.body?.invitationId)
    return tx(async (db) => {
      await assertOpen(db)
      const { rows: [inv] } = await db.query(
        `SELECT * FROM team_invitations WHERE id = $1 AND status = 'pending' AND (invitee_id = $2 OR invitee_email = (SELECT email FROM participants WHERE id = $2))`,
        [invitationId, pid]
      )
      if (!inv) throw new HttpError(404, 'Invitation introuvable ou dÃ©jÃ  traitÃ©e')
      if (await myTeam(db, inv.game_id, pid)) throw new HttpError(409, 'Vous avez dÃ©jÃ  un coÃ©quipier')
      if (await myTeam(db, inv.game_id, inv.inviter_id)) throw new HttpError(409, 'Ce participant a dÃ©jÃ  formÃ© une Ã©quipe')
      const team = await formDuoTeam(db, inv.game_id, inv.inviter_id, pid)
      const { rows: members } = await db.query(
        `SELECT p.id, p.email, p.first_name, TRIM(p.first_name || ' ' || p.last_name) AS name FROM participants p WHERE p.id = ANY($1)`,
        [[inv.inviter_id, pid]]
      )
      const { rows: [g] } = await db.query('SELECT name FROM games WHERE id = $1', [inv.game_id])
      await mailTeamFormed(members, g.name, db).catch(() => {})
      await audit(`participant:${pid}`, 'team.accept', 'game', inv.game_id, { with: inv.inviter_id }, db)
      return { ok: true, team }
    })
  })

  // refuser une invitation reÃ§ue
  app.post('/registration/team/decline', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const invitationId = Number(request.body?.invitationId)
    const { rowCount } = await pool.query(
      `UPDATE team_invitations SET status = 'declined', responded_at = NOW()
       WHERE id = $1 AND status = 'pending' AND (invitee_id = $2 OR invitee_email = (SELECT email FROM participants WHERE id = $2))`,
      [invitationId, pid]
    )
    if (!rowCount) throw new HttpError(404, 'Invitation introuvable ou dÃ©jÃ  traitÃ©e')
    return { ok: true }
  })

  // annuler une invitation envoyÃ©e
  app.post('/registration/team/cancel-invite', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const invitationId = Number(request.body?.invitationId)
    const { rowCount } = await pool.query(
      `UPDATE team_invitations SET status = 'cancelled', responded_at = NOW()
       WHERE id = $1 AND inviter_id = $2 AND status = 'pending'`,
      [invitationId, pid]
    )
    if (!rowCount) throw new HttpError(404, 'Invitation introuvable')
    return { ok: true }
  })

  // quitter son Ã©quipe (changement de coÃ©quipier) â€” avant la date limite
  app.post('/registration/team/leave', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.body?.gameId)
    await tx(async (db) => {
      await assertOpen(db)
      await leaveTeam(db, gameId, pid)
      await audit(`participant:${pid}`, 'team.leave', 'game', gameId, null, db)
    })
    return { ok: true }
  })

  // ---------- Draft Call of Duty (cÃ´tÃ© participant) ----------

  // Ã©tat de la draft pour le participant connectÃ© (hÃ´te ou simple joueur)
  app.get('/registration/cod/:gameId', async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.params.gameId)
    const { rows: [reg] } = await pool.query(
      `SELECT 1 FROM registration_games rg JOIN registrations r ON r.id = rg.registration_id
       WHERE r.participant_id = $1 AND rg.game_id = $2`,
      [pid, gameId]
    )
    if (!reg) throw new HttpError(404, 'Vous nâ€™Ãªtes pas inscrit Ã  cette discipline')
    const draft = await getDraft(pool, gameId)
    if (!draft) return { draft: null }
    const isHost = draft.hosts.some((h) => h.id === pid)
    const myTurn = draft.status === 'drafting' && draft.currentHost === pid
    const myTeamInfo = await myTeam(pool, gameId, pid)
    return {
      draft: {
        status: draft.status,
        ranking: draft.ranking,
        hosts: draft.hosts,
        picks: draft.picks,
        totalPicks: draft.totalPicks,
        currentTurn: draft.current_turn,
        currentHost: draft.currentHost,
        currentHostName: draft.currentHostName,
        available: myTurn ? draft.available : [],
        isHost, myTurn,
        myRank: draft.ranking.find((r) => r.id === pid)?.rank || null
      },
      team: myTeamInfo
    }
  })

  // l'hÃ´te choisit un coÃ©quipier Ã  son tour
  app.post('/registration/cod/pick', strictLimit, async (request) => {
    const pid = participantFromRequest(request)
    const gameId = Number(request.body?.gameId)
    const pickedId = Number(request.body?.participantId)
    const result = await tx(async (db) => {
      const { rows: [game] } = await db.query('SELECT * FROM games WHERE id = $1', [gameId])
      if (!game) throw new HttpError(404, 'Jeu introuvable')
      const r = await draftPick(db, game, pid, pickedId)
      await audit(`participant:${pid}`, 'cod.pick', 'game', gameId, { pickedId }, db)
      if (!r.done && r.state.currentHost) {
        const { rows: [host] } = await db.query('SELECT email, first_name FROM participants WHERE id = $1', [r.state.currentHost])
        if (host) await mailDraftTurn(host, game.name, db).catch(() => {})
      }
      if (r.done) {
        // fin de draft : tous les membres sont notifiÃ©s de leur Ã©quipe
        const { rows: teams } = await db.query(
          `SELECT t.name, t.captain_id, tm.participant_id, p.email, p.first_name,
                  TRIM(h.first_name || ' ' || h.last_name) AS host_name
           FROM teams t JOIN team_members tm ON tm.team_id = t.id
           JOIN participants p ON p.id = tm.participant_id
           JOIN participants h ON h.id = t.captain_id
           WHERE t.game_id = $1`,
          [gameId]
        )
        for (const m of teams) {
          await mailDraftComplete({ email: m.email, first_name: m.first_name }, m.name, m.host_name, db).catch(() => {})
        }
      }
      return r
    })
    return { ok: true, done: result.done }
  })

  app.get('/registration/dashboard', async (request) => {
    const pid = participantFromRequest(request)
    const registration = await loadRegistration(pid)
    if (!registration) throw new HttpError(404, 'Inscription introuvable')
    const { rows: myGames } = await pool.query(
      `SELECT g.*, rg.forfeited, rg.ejected FROM games g JOIN registration_games rg ON rg.game_id = g.id
       JOIN registrations r ON r.id = rg.registration_id
       WHERE r.participant_id = $1 AND g.active ORDER BY g.sort_order, g.name`,
      [pid]
    )

    const games = []
    const totals = { played: 0, won: 0, drawn: 0, lost: 0, upcoming: 0 }
    for (const game of myGames) {
      const published = game.draw_status === 'published'
      const board = published ? await loadGameBoard(pool, game) : { matches: [], pools: [], bracket: [], podium: null }

      const mine = board.matches
        .filter((m) => m.participant1_id === pid || m.participant2_id === pid)
        .map((m) => {
          const mine1 = m.participant1_id === pid
          const opponent = mine1
            ? (m.participant2_id ? { id: m.participant2_id, name: m.participant2_name } : null)
            : (m.participant1_id ? { id: m.participant1_id, name: m.participant1_name } : null)
          const finished = m.status === 'finished' && m.winner_id != null || (m.status === 'finished' && m.score1 != null)
          let outcome = null
          if (m.status === 'finished' && !m.is_bye) {
            if (m.winner_id == null) outcome = 'draw'
            else outcome = m.winner_id === pid ? 'win' : 'loss'
          }
          return {
            id: m.id, round: m.round, status: m.status, is_bye: m.is_bye,
            phase_name: m.phase_name || null, phase_kind: m.phase_kind || null, pool_name: m.pool_name || null,
            scheduled_at: m.scheduled_at, location: m.location,
            opponent, awaiting_opponent: !opponent && !m.is_bye,
            score_for: m.score1 == null ? null : mine1 ? m.score1 : m.score2,
            score_against: m.score1 == null ? null : mine1 ? m.score2 : m.score1,
            outcome
          }
        })
        .sort((a, b) => (a.scheduled_at || '') < (b.scheduled_at || '') ? -1 : 1)

      for (const m of mine) {
        if (m.is_bye) continue
        if (m.outcome === 'win') { totals.played++; totals.won++ }
        else if (m.outcome === 'loss') { totals.played++; totals.lost++ }
        else if (m.outcome === 'draw') { totals.played++; totals.drawn++ }
        else if (['scheduled', 'live', 'postponed'].includes(m.status)) totals.upcoming++
      }

      // Poule du participant + rang
      let poolInfo = null
      const myPool = board.pools.find((p) => p.standings.some((s) => s.participant_id === pid))
      if (myPool) {
        const me = myPool.standings.find((s) => s.participant_id === pid)
        poolInfo = {
          name: myPool.name,
          rank: me.rank,
          size: myPool.standings.length,
          points: me.points,
          played: me.played, won: me.won, drawn: me.drawn, lost: me.lost,
          qualified: me.qualified,
          qualifiers_per_pool: game.qualifiers_per_pool,
          standings: myPool.standings.map((s) => ({ rank: s.rank, name: s.name, points: s.points, played: s.played, won: s.won, drawn: s.drawn, lost: s.lost, diff: s.diff, qualified: s.qualified, me: s.participant_id === pid }))
        }
      }

      // Statut du participant dans la compÃ©tition
      const finishedReal = mine.filter((m) => !m.is_bye && m.status === 'finished')
      const knockoutLoss = finishedReal.some((m) => m.phase_kind === 'knockout' && m.outcome === 'loss')
      const finalMatch = board.bracket[board.bracket.length - 1]?.matches?.[0]
      const isChampion = !!(finalMatch && finalMatch.status === 'finished' && finalMatch.winner_id === pid)
      const isFinalist = !!(finalMatch && finalMatch.status === 'finished' && finalMatch.winner_id && finalMatch.winner_id !== pid && [finalMatch.participant1_id, finalMatch.participant2_id].includes(pid))
      const poolMatches = mine.filter((m) => m.pool_name)
      const poolDone = poolMatches.length > 0 && poolMatches.every((m) => ['finished', 'cancelled'].includes(m.status))
      const bracketStarted = board.bracket.some((p) => p.matches.some((m) => m.participant1_id || m.participant2_id))
      let situation = 'waiting' // en attente du tirage / des matchs
      if (game.forfeited) situation = 'forfeited'
      else if (published && game.ejected) situation = 'ejected'
      else if (!published) situation = 'unpublished'
      else if (isChampion) situation = 'champion'
      else if (isFinalist) situation = 'finalist'
      else if (knockoutLoss) situation = 'eliminated'
      else if (game.format === 'league') {
        const leagueDone = mine.length > 0 && mine.every((m) => ['finished', 'cancelled'].includes(m.status) || m.is_bye)
        situation = leagueDone ? 'finished' : 'in_progress'
      } else if (poolInfo && poolDone && !poolInfo.qualified && game.format === 'pools_knockout') situation = 'eliminated'
      else if (poolInfo && poolInfo.qualified && bracketStarted) situation = 'knockout'
      else if (poolInfo) situation = 'pool'
      else if (mine.length) situation = 'in_progress'

      const playedMatches = board.matches.filter((m) => !m.is_bye)
      const doneMatches = playedMatches.filter((m) => ['finished', 'cancelled'].includes(m.status))
      const next = mine
        .filter((m) => !m.is_bye && ['scheduled', 'live', 'postponed'].includes(m.status) && m.opponent)
        .sort((a, b) => new Date(a.scheduled_at || '9999') - new Date(b.scheduled_at || '9999'))[0] || null

      games.push({
        id: game.id, slug: game.slug, name: game.name, icon: game.icon,
        format: game.format, format_label: FORMATS[game.format],
        game_mode: game.game_mode || 'solo',
        published, situation, pool: poolInfo,
        forfeited: !!game.forfeited,
        ejected: !!game.ejected,
        draw_started: game.draw_status !== 'none',
        matches: mine,
        next_match: next,
        progress: { total: playedMatches.length, done: doneMatches.length },
        podium: board.podium
      })
    }

    return {
      participant: { id: pid, first_name: registration.first_name, last_name: registration.last_name, email: registration.email },
      state: registrationState(await getSettings()),
      stats: { ...totals, games: games.length },
      games
    }
  })

  app.put('/registration/me', async (request) => {
    const pid = participantFromRequest(request)
    const data = validateForm(request.body || {}, { partial: true })
    await tx(async (db) => {
      await assertOpen(db)
      const current = await loadRegistration(pid, db)
      if (!current) throw new HttpError(404, 'Inscription introuvable')
      await assertGamesSelectable(db, data.gameIds, current.game_ids)
      await db.query(
        'UPDATE participants SET first_name = $1, last_name = $2, phone = $3, updated_at = NOW() WHERE id = $4',
        [data.firstName, data.lastName.toUpperCase(), data.phone, pid]
      )
      await db.query('UPDATE registrations SET update_count = update_count + 1, updated_at = NOW() WHERE id = $1', [current.registration_id])
      await saveSelection(db, pid, current.registration_id, data)
      await audit(`participant:${current.email}`, 'registration.update', 'participant', pid, { games: data.gameIds }, db)
    })
    return { registration: await loadRegistration(pid) }
  })

  app.get('/competitions', async () => {
    const games = await activeGames()
    const { rows } = await pool.query(
      `SELECT m.game_id, COUNT(*) FILTER (WHERE NOT m.is_bye)::int AS total,
              COUNT(*) FILTER (WHERE m.status = 'finished' AND NOT m.is_bye)::int AS finished,
              MIN(m.scheduled_at) FILTER (WHERE m.status IN ('scheduled', 'live') AND m.scheduled_at >= NOW()) AS next_at
       FROM matches m JOIN games g ON g.id = m.game_id WHERE g.draw_status = 'published' GROUP BY m.game_id`
    )
    const stats = new Map(rows.map((r) => [r.game_id, r]))
    return games.map((g) => ({ ...g, matches: g.published ? stats.get(g.id) || { total: 0, finished: 0, next_at: null } : null }))
  })

  app.get('/competitions/:slug', async (request) => {
    const game = await publishedGame(request.params.slug)
    const { rows: participants } = await pool.query(
      `SELECT p.id, p.first_name, p.last_name FROM registration_games rg
       JOIN registrations r ON r.id = rg.registration_id JOIN participants p ON p.id = r.participant_id
       WHERE rg.game_id = $1 ORDER BY p.last_name, p.first_name`,
      [game.id]
    )
    const { rows: rewards } = await pool.query('SELECT rank, label FROM rewards WHERE game_id = $1 ORDER BY rank', [game.id])
    const board = await loadGameBoard(pool, game)
    return {
      game: {
        id: game.id, slug: game.slug, name: game.name, description: game.description, icon: game.icon,
        format: game.format, format_label: FORMATS[game.format], format_notes: game.format_notes,
        game_mode: game.game_mode || 'solo', mode_label: MODE_LABELS[game.game_mode || 'solo'],
        draw_seed: game.draw_seed || '',
        qualifiers_per_pool: game.qualifiers_per_pool, published_at: game.published_at
      },
      participants: participants.map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}` })),
      rewards,
      ...board
    }
  })

  app.get('/schedule', async (request) => {
    const { game = '', date = '', phase = '' } = request.query
    const params = [TZ]
    const where = ["g.draw_status = 'published'", 'g.active', 'NOT m.is_bye']
    if (game) { params.push(game); where.push(`g.slug = $${params.length}`) }
    if (date) { params.push(date); where.push(`(m.scheduled_at AT TIME ZONE $1)::date = $${params.length}::date`) }
    if (phase) { params.push(phase); where.push(`ph.name = $${params.length}`) }
    const { rows } = await pool.query(
      `SELECT m.id, m.status, m.scheduled_at, m.location, m.round,
              TO_CHAR(m.scheduled_at AT TIME ZONE $1, 'YYYY-MM-DD') AS day,
              g.slug AS game_slug, g.name AS game_name, g.icon AS game_icon, ph.name AS phase_name, po.name AS pool_name,
              TRIM(p1.first_name || ' ' || p1.last_name) AS participant1_name,
              TRIM(p2.first_name || ' ' || p2.last_name) AS participant2_name,
              m.participant1_id, m.participant2_id, r.score1, r.score2, r.winner_id
       FROM matches m JOIN games g ON g.id = m.game_id
       LEFT JOIN tournament_phases ph ON ph.id = m.phase_id
       LEFT JOIN pools po ON po.id = m.pool_id
       LEFT JOIN participants p1 ON p1.id = m.participant1_id
       LEFT JOIN participants p2 ON p2.id = m.participant2_id
       LEFT JOIN match_results r ON r.match_id = m.id
       WHERE ${where.join(' AND ')}
       ORDER BY m.scheduled_at NULLS LAST, g.sort_order, ph.sort_order, m.round, m.position`,
      params
    )
    const { rows: phases } = await pool.query(
      "SELECT DISTINCT ph.name, ph.sort_order FROM tournament_phases ph JOIN games g ON g.id = ph.game_id WHERE g.draw_status = 'published' ORDER BY ph.sort_order"
    )
    const { rows: days } = await pool.query(
      `SELECT DISTINCT TO_CHAR(m.scheduled_at AT TIME ZONE $1, 'YYYY-MM-DD') AS day FROM matches m JOIN games g ON g.id = m.game_id
       WHERE g.draw_status = 'published' AND m.scheduled_at IS NOT NULL ORDER BY day`,
      [TZ]
    )
    return { matches: rows, filters: { phases: [...new Set(phases.map((p) => p.name))], days: days.map((d) => d.day) } }
  })

  app.get('/notifications', async () => {
    const { rows } = await pool.query(
      'SELECT n.id, n.type, n.title, n.message, n.created_at, g.slug AS game_slug, g.name AS game_name FROM notifications n LEFT JOIN games g ON g.id = n.game_id WHERE n.is_public ORDER BY n.created_at DESC LIMIT 50'
    )
    return rows
  })
}
