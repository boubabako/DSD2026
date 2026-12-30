// Administration des volets « Jeu d'invisibilité » et « Match de football ».
// Enregistré à l'intérieur de adminRoutes : hérite donc du contrôle d'accès administrateur.
import { pool, tx } from '../db.js'
import { HttpError, audit, getSettings, notify } from '../utils/helpers.js'
import {
  parseCollaboratorsFile, commitCollaborators, generateDraw, verifyDraw, adminReport, exportWorkbook, activeBatch,
  migrationPreview, commitMigration, drawPairs, registerInvisibility
} from '../services/invisibility.js'
import {
  teamRosters, footballMatches, footballState, movePlayer, updateMatch, footballMoves, exportRosters, teamLabel
} from '../services/football.js'
import { mailInvisibilityRevealOpen, mailNewVoletsAnnouncement, mailInvisibilityMigrated, mailInvisibilityMigrationInvite, mailInvisibilityInvitation } from '../services/mailer.js'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// le fichier est transmis en base64 dans un JSON (pas de dépendance multipart supplémentaire)
function decodeUpload(body) {
  const filename = String(body?.filename || '').trim()
  const content = String(body?.content || '').replace(/^data:[^,]*,/, '')
  if (!filename || !content) throw new HttpError(400, 'Sélectionne un fichier Excel à importer.')
  if (!/\.(xlsx|xls|csv)$/i.test(filename)) throw new HttpError(400, 'Formats acceptés : .xlsx (recommandé) ou .csv')
  const buffer = Buffer.from(content, 'base64')
  if (!buffer.length) throw new HttpError(400, 'Fichier vide.')
  if (buffer.length > MAX_FILE_BYTES) throw new HttpError(413, 'Fichier trop volumineux (10 Mo maximum).')
  return { filename, buffer }
}

function sendXlsx(reply, buffer, filename) {
  reply.header('Content-Type', XLSX_TYPE)
  reply.header('Content-Disposition', `attachment; filename="${filename}"`)
  return reply.send(Buffer.from(buffer))
}

export async function announceRevealOpen(db = pool) {
  const sent = await mailInvisibilityRevealOpen(db)
  await notify({
    type: 'info',
    title: 'Jeu d’invisibilité : les tirages sont ouverts !',
    message: 'Connecte-toi à ton espace et clique sur « Tirer mon invisible » pour découvrir à qui tu offriras un cadeau.'
  }, db)
  await db.query("INSERT INTO settings(key, value) VALUES ('invisibility_announced', 'true') ON CONFLICT (key) DO UPDATE SET value = 'true'")
  return sent
}

export async function adminExtrasRoutes(app, { actor }) {
  // ======================= JEU D'INVISIBILITÉ =======================
  const uploadOptions = { bodyLimit: Math.ceil(MAX_FILE_BYTES * 1.4) }

  // 1. prévisualisation : analyse du fichier sans rien enregistrer
  app.post('/invisibility/import/preview', uploadOptions, async (request) => {
    const { filename, buffer } = decodeUpload(request.body)
    const parsed = await parseCollaboratorsFile(buffer, filename, pool)
    return parsed
  })

  // 2. validation définitive : ajout / mise à jour, jamais de suppression
  app.post('/invisibility/import/commit', uploadOptions, async (request) => {
    if (request.body?.confirm !== true) throw new HttpError(400, 'Confirmation requise')
    const { filename, buffer } = decodeUpload(request.body)
    const result = await tx(async (db) => {
      const parsed = await parseCollaboratorsFile(buffer, filename, db)
      const res = await commitCollaborators(db, parsed, actor(request))
      const batch = await activeBatch(db)
      await audit(actor(request), 'invisibility.import', 'import_batch', res.batchId, {
        filename: parsed.filename, ...parsed.stats, drawExists: !!batch
      }, db)
      return { ...res, stats: parsed.stats, drawExists: !!batch }
    })
    return result
  })

  app.get('/invisibility/imports', async () => {
    const { rows } = await pool.query('SELECT * FROM import_batches ORDER BY created_at DESC LIMIT 50')
    return rows
  })

  // liste complète des collaborateurs avec leur statut d'inscription
  app.get('/invisibility/collaborators', async () => {
    const batch = await activeBatch(pool)
    const { rows } = await pool.query(
      `SELECT c.id, c.last_name, c.first_name, c.email, c.department, c.created_at,
              (ip.id IS NOT NULL) AS registered, (ip.revealed_at IS NOT NULL) AS revealed,
              (d.id IS NOT NULL) AS in_draw
       FROM collaborators c
       LEFT JOIN invisibility_participants ip ON ip.collaborator_id = c.id
       LEFT JOIN invisibility_draw d ON d.draw_batch_id = $1 AND d.giver_email = c.email
       ORDER BY c.last_name, c.first_name`,
      [batch?.id || 0]
    )
    return rows
  })

  app.get('/invisibility/report', async () => {
    const report = await adminReport(pool)
    const { rows: [announced] } = await pool.query("SELECT value FROM settings WHERE key = 'invisibility_announced'")
    return { ...report, announced: announced?.value === 'true' }
  })

  app.get('/invisibility/export', async (request, reply) => {
    const which = ['A', 'B', 'C', 'D'].includes(request.query.list) ? request.query.list : 'all'
    const report = await adminReport(pool)
    const buffer = await exportWorkbook(report, which)
    await audit(actor(request), 'invisibility.export', null, null, { list: which })
    return sendXlsx(reply, buffer, `jeu-invisibilite-${which === 'all' ? 'listes' : 'liste-' + which}.xlsx`)
  })

  // génération du tirage global (grande boucle) — refusée dès qu'une révélation a eu lieu
  app.post('/invisibility/draw', async (request) => {
    if (request.body?.confirm !== true) throw new HttpError(400, 'Confirmation requise')
    const result = await tx(async (db) => {
      const res = await generateDraw(db, actor(request))
      await audit(actor(request), res.regenerated ? 'invisibility.draw.regenerate' : 'invisibility.draw', 'draw_batch', res.batchId, { count: res.count, proof: res.proof }, db)
      return res
    })
    return result
  })

  app.get('/invisibility/draw/verify', async () => verifyDraw(pool))

  // annonce manuelle de l'ouverture de la découverte (e-mail + notification interne)
  app.post('/invisibility/announce', async (request) => {
    if (!(await activeBatch(pool))) throw new HttpError(409, 'Effectue d’abord le tirage.')
    const sent = await announceRevealOpen(pool)
    await audit(actor(request), 'invisibility.announce', null, null, { recipients: sent })
    return { ok: true, recipients: sent }
  })

  // ---------- migration depuis l'ancienne plateforme ----------
  // 1. prévisualisation : classe les e-mails sans rien écrire ni envoyer
  app.post('/invisibility/migration/preview', async (request) => {
    const text = String(request.body?.emails || '')
    if (!text.trim()) throw new HttpError(400, 'Colle les e-mails des personnes à migrer.')
    return migrationPreview(pool, text)
  })

  // 2. validation : inscription automatique + envoi des alertes différenciées
  app.post('/invisibility/migration/commit', async (request) => {
    if (request.body?.confirm !== true) throw new HttpError(400, 'Confirmation requise')
    const text = String(request.body?.emails || '')
    if (!text.trim()) throw new HttpError(400, 'Colle les e-mails des personnes à migrer.')
    const report = await tx(async (db) => {
      const res = await commitMigration(db, text, { migrated: mailInvisibilityMigrated, invite: mailInvisibilityMigrationInvite })
      await audit(actor(request), 'invisibility.migration', null, null, {
        total: res.total, withAccount: res.withAccount.length, noAccount: res.noAccount.length,
        alreadyRegistered: res.alreadyRegistered.length, registeredNow: res.registeredNow
      }, db)
      return res
    })
    return report
  })

  // invitation au jeu pour les participants déjà inscrits (jeux/concours) mais pas encore au jeu d'invisibilité
  app.post('/invisibility/invite', async (request) => {
    if (request.body?.confirm !== true) throw new HttpError(400, 'Confirmation requise')
    const { rows } = await pool.query(
      `SELECT p.email, p.first_name FROM participants p
       WHERE NOT EXISTS (SELECT 1 FROM invisibility_participants ip WHERE ip.participant_id = p.id)
       ORDER BY p.id`
    )
    if (!rows.length) return { ok: true, recipients: 0, message: 'Tous les participants sont déjà inscrits au jeu.' }
    for (const p of rows) await mailInvisibilityInvitation(p)
    await audit(actor(request), 'invisibility.invite', null, null, { recipients: rows.length })
    return { ok: true, recipients: rows.length }
  }

  )

  // visibilité totale du tirage : qui offre à qui, suivi de découverte — réservé à l'admin
  app.get('/invisibility/pairs', async () => drawPairs(pool))

  // recherche de participants par nom ou e-mail (pour les inscrire au jeu un par un)
  app.get('/invisibility/people', async (request) => {
    const q = String(request.query.q || '').trim().toLowerCase()
    if (q.length < 2) return { people: [] }
    const { rows } = await pool.query(
      `SELECT p.id, TRIM(p.first_name || ' ' || p.last_name) AS name, p.email,
              (ip.id IS NOT NULL) AS registered
       FROM participants p
       LEFT JOIN invisibility_participants ip ON ip.participant_id = p.id
       WHERE LOWER(p.first_name || ' ' || p.last_name) LIKE $1
          OR LOWER(p.last_name || ' ' || p.first_name) LIKE $1
          OR LOWER(p.email) LIKE $1
       ORDER BY p.last_name, p.first_name LIMIT 20`,
      [`%${q}%`]
    )
    return { people: rows }
  })

  // inscription individuelle par l'admin (contournement échéance : décision admin) + alerte e-mail
  app.post('/invisibility/register-one', async (request) => {
    const participantId = Number(request.body?.participantId)
    if (!participantId) throw new HttpError(400, 'Participant requis')
    const result = await tx(async (db) => {
      let already = false
      try {
        await registerInvisibility(db, participantId, { enforceDeadline: false })
      } catch (err) {
        if (err.statusCode !== 409) throw err
        already = true
      }
      const { rows: [p] } = await db.query('SELECT email, first_name FROM participants WHERE id = $1', [participantId])
      if (!already) await mailInvisibilityMigrated(p, db)
      await audit(actor(request), 'invisibility.register-one', 'participant', participantId, { already }, db)
      return { ok: true, already, email: p.email }
    })
    return result
  })

  // ---------------------------------------------------------------------------
  // Vagues de retardataires du jeu d'invisibilité — chaînes circulaires indépendantes.
  // Jamais de mélange avec la boucle principale : les membres du tirage au sort
  // sont bloqués, les comptes existants sont réutilisés, les nouveaux reçoivent
  // un mot de passe temporaire avec changement obligatoire.
  // ---------------------------------------------------------------------------
  app.post('/invisibility/late-waves', async (request) => {
    const members = request.body?.members
    const result = await tx(async (db) => {
      const { createLateWave } = await import('../services/latewave.js')
      return createLateWave(db, members, actor(request))
    })
    // e-mails de bienvenue : mot de passe temporaire pour les nouveaux comptes
    const { mailLateWaveWelcome } = await import('../services/mailer.js')
    for (const m of result.members) {
      await mailLateWaveWelcome({ email: m.email, first_name: m.firstName }, m.tempPassword)
    }
    return result
  })

  app.get('/invisibility/late-waves', async () => {
    const { listLateWaves } = await import('../services/latewave.js')
    return listLateWaves(pool)
  })

  app.delete('/invisibility/late-waves/:id', async (request) => {
    return tx(async (db) => {
      const { deleteLateWave } = await import('../services/latewave.js')
      return deleteLateWave(db, Number(request.params.id), actor(request))
    })
  })

  // rapport de conformité des formats après la deadline : participants « hors format » + proposition de structure
  app.get('/format-report', async () => {
    const { formatReport } = await import('../services/formats.js')
    return formatReport(pool)
  })

  // annonce post-déploiement des deux nouveaux volets à TOUS les participants (une seule fois)
  app.post('/announce-volets', async (request) => {
    if (request.body?.confirm !== true) throw new HttpError(400, 'Confirmation requise')
    const { rows: [done] } = await pool.query("SELECT value FROM settings WHERE key = 'volets_announced'")
    if (done?.value === 'true') throw new HttpError(409, 'Cette annonce a déjà été envoyée.')
    const sent = await mailNewVoletsAnnouncement(pool)
    await pool.query("INSERT INTO settings(key, value) VALUES ('volets_announced', 'true') ON CONFLICT (key) DO UPDATE SET value = 'true'")
    await audit(actor(request), 'volets.announce', null, null, { recipients: sent })
    return { ok: true, recipients: sent }
  })

  // ======================= MATCH DE FOOTBALL =======================
  app.get('/football', async () => {
    const settings = await getSettings()
    return {
      state: footballState(settings),
      rosters: await teamRosters(pool, { withContact: true }),
      matches: await footballMatches(pool),
      moves: await footballMoves(pool)
    }
  })

  app.post('/football/players/:id/move', async (request) => {
    const id = Number(request.params.id)
    const result = await tx(async (db) => {
      const res = await movePlayer(db, id, request.body, actor(request))
      if (!res.unchanged) await audit(actor(request), 'football.move', 'participant', id, { to: teamLabel(String(request.body?.sex).toUpperCase(), String(request.body?.team).toUpperCase()) }, db)
      return res
    })
    return result
  })

  app.delete('/football/players/:id', async (request) => {
    const id = Number(request.params.id)
    const { rowCount } = await pool.query('DELETE FROM football_registrations WHERE participant_id = $1', [id])
    if (!rowCount) throw new HttpError(404, 'Joueur introuvable')
    await audit(actor(request), 'football.remove', 'participant', id)
    return { ok: true }
  })

  app.put('/football/matches/:sex', async (request) => {
    const sex = String(request.params.sex).toUpperCase()
    const before = (await footballMatches(pool)).find((m) => m.sex === sex)
    await updateMatch(pool, sex, request.body)
    const after = (await footballMatches(pool)).find((m) => m.sex === sex)
    if (after?.played && (before?.scoreDsd !== after.scoreDsd || before?.scoreDpex !== after.scoreDpex)) {
      await notify({
        type: 'result',
        title: `Football ${after.label.split(' :')[0]} : DSD ${after.scoreDsd} - ${after.scoreDpex} DPEX`,
        message: 'Le score du match de football a été publié.'
      })
    }
    await audit(actor(request), 'football.match.update', null, null, { sex, ...request.body })
    return { matches: await footballMatches(pool) }
  })

  // marquer les joueurs qui ont reellement participe au match mixte (medailles)
  app.put('/football/players/:id/played', async (request) => {
    await tx(async (db) => {
      const played = !!request.body?.played
      const { rowCount } = await db.query('UPDATE football_registrations SET played = $1, updated_at = NOW() WHERE participant_id = $2', [played, Number(request.params.id)])
      if (!rowCount) throw new HttpError(404, 'Joueur introuvable')
      await audit(actor(request), 'football.played', 'participant', Number(request.params.id), { played }, db)
    })
    return { ok: true }
  })

  app.get('/football/export', async (request, reply) => {
    const buffer = await exportRosters(pool)
    await audit(actor(request), 'football.export')
    return sendXlsx(reply, buffer, 'football-equipes.xlsx')
  })
}
