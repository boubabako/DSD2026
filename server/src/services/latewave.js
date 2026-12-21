// Vagues de retardataires du jeu d'invisibilité — chaînes circulaires indépendantes
// créées manuellement par l'admin après la clôture des inscriptions.
// - chaque vague forme SA chaîne : A→B→…→A dans l'ordre de saisie (pas de tirage aléatoire)
// - isolation totale : jamais de mélange avec la boucle principale du tirage au sort
// - un membre de la boucle principale ne peut pas être ajouté (bloqué avec avertissement)
// - compte existant réutilisé tel quel ; nouveau compte = mot de passe temporaire + changement obligatoire
import { pool } from '../db.js'
import { HttpError, audit, generatePassword, hashSecret, isProEmail, normalizeEmail } from '../utils/helpers.js'

export async function createLateWave(db, members, actor) {
  if (!Array.isArray(members) || members.length < 2) {
    throw new HttpError(400, 'Il faut au moins 2 personnes pour former une chaîne.')
  }
  if (members.length > 30) throw new HttpError(400, 'Maximum 30 personnes par vague.')
  const cleaned = members.map((m) => ({
    firstName: String(m.firstName || '').trim(),
    lastName: String(m.lastName || '').trim().toUpperCase(),
    email: normalizeEmail(m.email)
  }))
  for (const [i, m] of cleaned.entries()) {
    if (!m.firstName || !m.lastName) throw new HttpError(400, `Personne n°${i + 1} : nom et prénom obligatoires.`)
    if (!m.email || !isProEmail(m.email)) throw new HttpError(400, `Personne n°${i + 1} : adresse e-mail professionnelle (@gs2e.ci) invalide.`)
  }
  const emails = cleaned.map((m) => m.email)
  if (new Set(emails).size !== emails.length) throw new HttpError(400, 'Une même adresse e-mail apparaît plusieurs fois dans la vague.')

  // blocage : membre de la boucle principale du tirage au sort
  const { rows: inMain } = await db.query(
    `SELECT p.email FROM invisibility_participants ip JOIN participants p ON p.id = ip.participant_id WHERE p.email = ANY($1::text[])`,
    [emails]
  )
  if (inMain.length) {
    throw new HttpError(409, `${inMain.map((r) => r.email).join(', ')} ${inMain.length > 1 ? 'sont déjà dans le tirage principal' : 'est déjà dans le tirage principal'} — impossible de les ajouter à une vague.`)
  }
  // blocage : déjà dans une vague de retardataires
  const { rows: inLate } = await db.query(
    'SELECT p.email FROM invisibility_late_members lm JOIN participants p ON p.id = lm.participant_id WHERE p.email = ANY($1::text[])',
    [emails]
  )
  if (inLate.length) {
    throw new HttpError(409, `${inLate.map((r) => r.email).join(', ')} ${inLate.length > 1 ? 'sont déjà dans une vague' : 'est déjà dans une vague'} de retardataires.`)
  }

  const { rows: [wave] } = await db.query('INSERT INTO invisibility_late_waves(created_by) VALUES ($1) RETURNING id', [actor])
  const created = []
  for (const [i, m] of cleaned.entries()) {
    let participantId
    let tempPassword = null
    const { rows: existing } = await db.query('SELECT id FROM participants WHERE email = $1', [m.email])
    if (existing.length) {
      participantId = existing[0].id
    } else {
      tempPassword = generatePassword()
      const { rows: [np] } = await db.query(
        `INSERT INTO participants(email, first_name, last_name, phone, password_hash, must_change_password)
         VALUES ($1, $2, $3, '', $4, TRUE) RETURNING id`,
        [m.email, m.firstName, m.lastName, await hashSecret(tempPassword)]
      )
      participantId = np.id
      await db.query('INSERT INTO registrations(participant_id) VALUES ($1) ON CONFLICT DO NOTHING', [participantId])
    }
    created.push({ ...m, participantId, position: i, targetIndex: (i + 1) % cleaned.length, tempPassword })
  }
  for (const c of created) {
    const target = created[c.targetIndex]
    await db.query(
      'INSERT INTO invisibility_late_members(wave_id, participant_id, position, target_participant_id, temp_password) VALUES ($1, $2, $3, $4, $5)',
      [wave.id, c.participantId, c.position, target.participantId, c.tempPassword || '']
    )
  }
  await audit(actor, 'invisibility.late_wave_create', 'invisibility_late_wave', wave.id, {
    size: created.length,
    chain: created.map((c) => `${c.email} → ${created[c.targetIndex].email}`)
  }, db)
  return {
    waveId: wave.id,
    members: created.map((c) => ({
      email: c.email, firstName: c.firstName, lastName: c.lastName,
      targetEmail: created[c.targetIndex].email,
      accountCreated: !!c.tempPassword,
      tempPassword: c.tempPassword
    }))
  }
}

export async function listLateWaves(db = pool) {
  const { rows: waves } = await db.query('SELECT * FROM invisibility_late_waves ORDER BY created_at DESC')
  if (!waves.length) return []
  const { rows: members } = await db.query(
    `SELECT lm.*, p.email, p.first_name, p.last_name,
            tp.first_name AS target_first_name, tp.last_name AS target_last_name
     FROM invisibility_late_members lm
     JOIN participants p ON p.id = lm.participant_id
     LEFT JOIN participants tp ON tp.id = lm.target_participant_id
     ORDER BY lm.wave_id, lm.position`
  )
  return waves.map((w) => ({
    id: w.id,
    created_at: w.created_at,
    created_by: w.created_by,
    members: members.filter((m) => m.wave_id === w.id).map((m) => ({
      id: m.id,
      email: m.email,
      name: `${m.first_name} ${m.last_name}`.trim(),
      targetName: m.target_first_name ? `${m.target_first_name} ${m.target_last_name}`.trim() : null,
      position: m.position,
      tempPassword: m.temp_password || '',
      accepted: !!m.accepted_at,
      revealed: !!m.revealed_at
    }))
  }))
}

// suppression d'une vague — uniquement si personne n'a encore accepté ni tiré
export async function deleteLateWave(db, waveId, actor) {
  const { rows: active } = await db.query(
    'SELECT 1 FROM invisibility_late_members WHERE wave_id = $1 AND (accepted_at IS NOT NULL OR revealed_at IS NOT NULL) LIMIT 1',
    [waveId]
  )
  if (active.length) throw new HttpError(409, 'Impossible : des membres de cette vague ont déjà accepté ou tiré leur invisible.')
  const { rowCount } = await db.query('DELETE FROM invisibility_late_waves WHERE id = $1', [waveId])
  if (!rowCount) throw new HttpError(404, 'Vague introuvable')
  await audit(actor, 'invisibility.late_wave_delete', 'invisibility_late_wave', waveId, null, db)
  return { ok: true }
}

export async function lateMemberOf(db, participantId) {
  const { rows: [m] } = await db.query(
    `SELECT lm.*, p.email, p.first_name, p.last_name
     FROM invisibility_late_members lm JOIN participants p ON p.id = lm.participant_id
     WHERE lm.participant_id = $1`,
    [participantId]
  )
  return m || null
}

export async function lateReceiverInfo(db, targetParticipantId) {
  const { rows: [t] } = await db.query('SELECT first_name, last_name FROM participants WHERE id = $1', [targetParticipantId])
  const { rows: [tm] } = await db.query(
    'SELECT clothing_size, shoe_size, wishlist FROM invisibility_late_members WHERE participant_id = $1',
    [targetParticipantId]
  )
  if (!t) return null
  return {
    name: `${t.first_name} ${t.last_name}`.trim(),
    firstName: t.first_name,
    lastName: t.last_name,
    department: '',
    clothingSize: tm?.clothing_size || '',
    shoeSize: tm?.shoe_size || '',
    wishlist: tm?.wishlist || ''
  }
}

// acceptation obligatoire à la première connexion : téléphone + préférences + engagement
export async function acceptLateWave(db, participantId, body) {
  const member = await lateMemberOf(db, participantId)
  if (!member) throw new HttpError(404, 'Vous ne faites partie d’aucune vague de retardataires.')
  if (member.accepted_at) return { ok: true, alreadyAccepted: true }
  const phone = String(body?.phone || '').trim().replace(/[\s.-]/g, '')
  if (!/^\d{8,15}$/.test(phone)) throw new HttpError(400, 'Numéro de téléphone invalide (8 à 15 chiffres).')
  if (body?.accept !== true) throw new HttpError(400, 'Vous devez accepter de participer au jeu d’invisibilité.')
  await db.query('UPDATE participants SET phone = $1, updated_at = NOW() WHERE id = $2', [phone, participantId])
  await db.query(
    'UPDATE invisibility_late_members SET accepted_at = NOW(), clothing_size = $2, shoe_size = $3, wishlist = $4 WHERE id = $1',
    [member.id, String(body?.clothingSize || '').slice(0, 20), String(body?.shoeSize || '').slice(0, 10), String(body?.wishlist || '').slice(0, 1000)]
  )
  const { rows: [me] } = await db.query('SELECT email FROM participants WHERE id = $1', [participantId])
  await audit(`participant:${me?.email}`, 'invisibility.late_accept', 'participant', participantId, { wave: member.wave_id }, db)
  return { ok: true }
}
