import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool } from '../db.js'
import { hashSecret } from '../utils/helpers.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const DEFAULT_GAMES = [
  { slug: 'babifoot', name: 'BABIFOOT', icon: 'foosball', game_mode: 'duo', description: 'Le grand classique du baby-foot : réflexes, précision et ambiance garantie.' },
  { slug: 'call-of-duty', name: 'CALL OF DUTY', icon: 'target', game_mode: 'teams', description: 'Affrontements FPS intenses. Seuls les meilleurs tireurs survivront.' },
  { slug: 'racing', name: 'NFS / BLUR / CRASH BANDICOOT', icon: 'car', description: 'Course automobile à toute vitesse : Need for Speed, Blur ou Crash Bandicoot. Le jeu définitif sera annoncé par l’organisation.' },
  { slug: 'tekken', name: 'TEKKEN', icon: 'fist', description: 'Combats en un contre un. Combos, garde et sang-froid.' },
  { slug: 'ludo', name: 'LUDO', icon: 'dice', description: 'Le jeu de plateau qui fait vibrer les bureaux. Stratégie et un peu de chance.' },
  { slug: 'awale', name: 'AWALÉ', icon: 'seeds', description: 'Le jeu de semailles africain : calcul, anticipation et tradition.' },
  { slug: 'scrabble', name: 'SCRABBLE', icon: 'letter', description: 'Le jeu de lettres mythique : vocabulaire, stratégie et placements millimétrés sur la grille.' },
  { slug: 'cartes', name: '8 AMÉRICAIN', icon: 'cards', description: 'Le célèbre jeu de cartes : défaussez-vous le premier en enchaînant couleurs et symboles, attention aux cartes spéciales !' },
  { slug: 'dames', name: 'JEU DE DAMES', icon: 'chess', description: 'Le jeu de dames classique : tactique, prises en chaîne et promotion en dame sur le damier.' },
  { slug: 'pes', name: 'PES', icon: 'ball', description: 'Football virtuel en tournoi individuel. Qui sera le roi du terrain ?' }
]

export const GAME_MODE_LABELS = {
  solo: 'Élimination directe jusqu’au vainqueur',
  duo: 'Élimination directe jusqu’au vainqueur — par équipe de 2',
  teams: 'Élimination directe jusqu’au vainqueur — par équipes formées après la partie de dispatching'
}

export const DEFAULT_SETTINGS = {
  event_title: 'Festivités TORONTO 2026',
  event_tagline: 'Place à la compétition !',
  event_intro: 'Participez aux festivités de fin d’année du service DSD : jeux, concours, défis et bonne humeur. Inscrivez-vous à une ou plusieurs disciplines et affrontez vos collègues jusqu’à la grande finale.',
  final_date: '2026-12-30',
  final_location: '',
  registration_deadline: '2026-12-14T23:59:00.000Z',
  registrations_closed: 'false',
  competition_start: '2026-12-17T08:00:00.000Z',
  draw_publication_date: '2026-12-15T09:00:00.000Z',
  racing_choice: '',
  smtp_host: '',
  smtp_port: '587',
  smtp_user: '',
  smtp_pass: '',
  smtp_from: 'TORONTO 2026 <no-reply@gs2e.ci>',
  smtp_enabled: 'false',
  resend_api_key: '',
  resend_from: 'TORONTO GAME 2026 <no-reply@jaguarsunsa.com>',
  // Match de football DSD vs DPEX (Africa/Abidjan = UTC+0)
  football_deadline: '2026-12-29T12:00:00.000Z',
  football_closed: 'false',
  football_match_date: '2026-12-29T14:00:00.000Z',
  football_location: 'Cité Laurier 17, en face du site Toronto',
  // Jeu d'invisibilité — le flag invisibility_enabled masque tout le volet côté participants.
  // En production il démarre masqué ('false') tant que le lancement n'est pas autorisé :
  // l'admin le révèle ensuite d'un simple interrupteur dans Paramètres, sans redéploiement.
  invisibility_enabled: process.env.NODE_ENV === 'production' ? 'false' : 'true',
  invisibility_deadline: '2026-12-18T23:59:00.000Z',
  invisibility_closed: 'false',
  invisibility_gift_date: '2026-12-30',
  invisibility_reveal_open: '',
  invisibility_reveal_close: '2026-12-30T23:59:00.000Z',
  // Programmation automatique des confrontations (édition 2026)
  competition_end: '2026-12-30',
  schedule_day_slots: '12:00,13:00,16:00',
  schedule_thursday_slots: '12:00,13:00',
  schedule_holidays: '2026-12-25'
}

export async function initDb() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'))

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await pool.query('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, value])
  }

  // calendrier réel de l'édition 2026 : correction des anciennes valeurs provisoires uniquement
  // (l'admin peut toujours modifier ensuite — on n'écrase jamais une valeur personnalisée)
  await pool.query(`UPDATE settings SET value = '2026-12-18T23:59:00.000Z' WHERE key = 'registration_deadline' AND value = '2026-12-14T23:59:00.000Z'`)
  await pool.query(`UPDATE settings SET value = '2026-12-21T08:00:00.000Z' WHERE key = 'competition_start' AND value = '2026-12-17T08:00:00.000Z'`)
  await pool.query(`UPDATE settings SET value = '2026-12-18T23:59:00.000Z' WHERE key = 'invisibility_deadline' AND value = '2026-12-29T23:59:00.000Z'`)

  // nouveaux créneaux 2026 (12h-14h / 16h-17h, demi-journées 12h-14h) : migration unique.
  // Les compositions de tirage ne sont JAMAIS touchées — seuls les horaires des
  // confrontations non jouées sont régénérés sur les nouveaux créneaux.
  const { rows: [slotVersion] } = await pool.query("SELECT value FROM settings WHERE key = 'schedule_slots_version'")
  if (!slotVersion || slotVersion.value !== '2') {
    await pool.query("UPDATE settings SET value = '12:00,13:00,16:00' WHERE key = 'schedule_day_slots'")
    await pool.query("UPDATE settings SET value = '12:00,13:00' WHERE key = 'schedule_thursday_slots'")
    await pool.query("INSERT INTO settings(key, value) VALUES ('schedule_slots_version', '2') ON CONFLICT (key) DO UPDATE SET value = '2'")
    // reprogrammation : on ne vide que les rencontres non terminées et sans résultat
    const { rowCount: wipedM } = await pool.query(
      `UPDATE matches SET scheduled_at = NULL WHERE status != 'finished'
       AND id NOT IN (SELECT match_id FROM match_results)`
    )
    const { rowCount: wipedT } = await pool.query(
      "UPDATE game_tables SET scheduled_at = NULL WHERE status != 'finished'"
    )
    if (wipedM + wipedT > 0) {
      const { autoScheduleGame } = await import('../services/autosched.js')
      const { getSettings } = await import('../utils/helpers.js')
      const settings = await getSettings()
      const { rows: published } = await pool.query("SELECT * FROM games WHERE draw_status = 'published'")
      for (const g of published) {
        const { tx } = await import('../db.js')
        await tx((db) => autoScheduleGame(db, g, settings))
      }
      console.log(`[init] créneaux v2 : ${wipedM} match(s) et ${wipedT} table(s) reprogrammés (12h/13h/16h)`)
    }
  }

  // les deux rencontres de football (hommes / femmes) existent toujours
  for (const sex of ['H', 'F']) {
    await pool.query(
      'INSERT INTO football_matches(sex, match_date, location) VALUES ($1, $2, $3) ON CONFLICT (sex) DO NOTHING',
      [sex, DEFAULT_SETTINGS.football_match_date, DEFAULT_SETTINGS.football_location]
    )
  }

  for (const [index, game] of DEFAULT_GAMES.entries()) {
    const { rows } = await pool.query(
      `INSERT INTO games(slug, name, description, icon, sort_order, game_mode, format) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (slug) DO NOTHING RETURNING id`,
      [game.slug, game.name, game.description, game.icon, index + 1, game.game_mode || 'solo', ['ludo', 'cartes'].includes(game.slug) ? 'tables' : 'branches']
    )
    if (rows[0]) {
      await pool.query(
        `INSERT INTO rewards(game_id, rank, label) VALUES ($1, 1, 'Récompense définie par l’organisation'), ($1, 2, 'Récompense définie par l’organisation')
         ON CONFLICT DO NOTHING`,
        [rows[0].id]
      )
    }
  }

  // migration douce : noms des collaborateurs migrés repris depuis leurs comptes
  // (la première version de la migration insérait des noms vides)
  await pool.query(
    `UPDATE collaborators c SET first_name = p.first_name, last_name = p.last_name
     FROM participants p
     WHERE p.email = c.email AND (c.first_name = '' OR c.last_name = '')`
  )

  // migration douce : renommage du jeu de course (Crash Bandicoot possible)
  await pool.query(
    `UPDATE games SET name = 'NFS / BLUR / CRASH BANDICOOT',
       description = 'Course automobile à toute vitesse : Need for Speed, Blur ou Crash Bandicoot. Le jeu définitif sera annoncé par l’organisation.'
     WHERE slug = 'racing' AND name IN ('NFS / BLUR', 'NFS')`
  )

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM admin_users')
  if (rows[0].count === 0) {
    const username = process.env.ADMIN_USERNAME || 'admin'
    const password = process.env.ADMIN_PASSWORD || 'TORONTO2026!admin'
    await pool.query('INSERT INTO admin_users(username, password_hash) VALUES ($1, $2)', [username, await hashSecret(password)])
    console.log(`[init] Compte administrateur créé : ${username} (mot de passe défini par ADMIN_PASSWORD ou valeur par défaut)`)
  }
}
