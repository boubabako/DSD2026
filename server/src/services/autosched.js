// ---------------------------------------------------------------------------
// Programmation automatique des confrontations.
// Règles métier de l'édition 2026 :
// - compétitions du lundi 21 au mercredi 30 décembre, jamais les samedis/dimanches
// - le 25 décembre est férié (aucun match), les jeudis sont des demi-journées
//   (créneaux du matin uniquement, fin avant midi)
// - créneaux normaux : 12h30 puis 16h30 → 19h
// - les premiers tours occupent les premiers jours, la finale le dernier jour (30/12)
// - Call of Duty : matchs les lundi 28 / mardi 29, finale le mercredi 30
// Les dates déjà saisies manuellement par l'admin ne sont jamais écrasées.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 3600 * 1000

function parseDays(startIso, endIso, holidays) {
  const days = []
  const start = new Date(`${startIso.slice(0, 10)}T00:00:00Z`)
  const end = new Date(`${endIso.slice(0, 10)}T00:00:00Z`)
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const d = new Date(t)
    const dow = d.getUTCDay()
    if (dow === 0 || dow === 6) continue // jamais les week-ends
    const iso = d.toISOString().slice(0, 10)
    if (holidays.includes(iso)) continue // jours fériés
    days.push({ iso, thursday: dow === 4 })
  }
  return days
}

function slotsFor(day, normalSlots, thursdaySlots) {
  return (day.thursday ? thursdaySlots : normalSlots).filter(Boolean)
}

function atTime(iso, hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), h, m))
}

// répartition des tours sur les jours jouables : premier tour au premier jour,
// dernier tour (finale) au dernier jour — sans jamais reculer
export function roundDays(roundCount, daysCount) {
  if (roundCount <= 1) return [Math.max(0, daysCount - 1)]
  const out = []
  for (let r = 0; r < roundCount; r++) out.push(Math.floor((r * (daysCount - 1)) / (roundCount - 1)))
  return out
}

// Programme toutes les rencontres/tables non encore datées d'un jeu.
// Retourne le nombre d'éléments programmés.
export async function autoScheduleGame(db, game, settings) {
  const holidays = (settings.schedule_holidays || '').split(',').map((s) => s.trim()).filter(Boolean)
  const normalSlots = (settings.schedule_day_slots || '12:30,16:30,17:15,18:00,18:45').split(',').map((s) => s.trim())
  const thursdaySlots = (settings.schedule_thursday_slots || '10:00,10:45,11:30').split(',').map((s) => s.trim())
  const start = (settings.competition_start || '2026-12-21').slice(0, 10)
  const end = (settings.competition_end || settings.final_date || '2026-12-30').slice(0, 10)
  const days = parseDays(start, end, holidays)
  if (!days.length) return 0
  const isCod = game.slug === 'call-of-duty'
  let scheduled = 0

  // ---------- tables (format convergent) ----------
  const { rows: tables } = await db.query(
    'SELECT * FROM game_tables WHERE game_id = $1 AND scheduled_at IS NULL ORDER BY round, position', [game.id]
  )
  if (tables.length) {
    // niveaux discrets : tour 1 → premier jour … finale centrale → dernier jour (30/12)
    const keyOfT = (t) => (t.branch === 'final' ? 1000 : t.branch === 'third' ? 999 : t.round)
    const levels = [...new Set(tables.map(keyOfT))].sort((a, b) => a - b)
    const levelDay = new Map()
    levels.forEach((lv, i) => {
      levelDay.set(lv, levels.length === 1 ? days.length - 1 : Math.round((i * (days.length - 1)) / (levels.length - 1)))
    })
    const usage = new Map() // "dayIso|slot" -> count
    for (const t of [...tables].sort((a, b) => keyOfT(a) - keyOfT(b) || a.position - b.position)) {
      const day = days[levelDay.get(keyOfT(t)) ?? days.length - 1]
      const slots = slotsFor(day, normalSlots, thursdaySlots)
      // répartit sur les créneaux : 2 tables maximum par créneau avant de passer au suivant
      let chosen = slots[slots.length - 1]
      for (const s of slots) {
        if ((usage.get(`${day.iso}|${s}`) || 0) < 2) { chosen = s; break }
      }
      usage.set(`${day.iso}|${chosen}`, (usage.get(`${day.iso}|${chosen}`) || 0) + 1)
      await db.query('UPDATE game_tables SET scheduled_at = $1 WHERE id = $2', [atTime(day.iso, chosen), t.id])
      scheduled++
    }
  }

  // ---------- matchs ----------
  const { rows: matches } = await db.query(
    'SELECT * FROM matches WHERE game_id = $1 AND scheduled_at IS NULL ORDER BY id', [game.id]
  )
  if (!matches.length) return scheduled

  // clé de progression : plus la clé est grande, plus c'est tard dans la compétition
  const keyOf = (m) => {
    if (m.branch === 'final') return 1000
    if (m.branch === 'third') return 999
    if (['A', 'B'].includes(m.branch)) return m.round * 10 // tours de branche dans l'ordre
    if (m.pool_id) return m.round - 1 // matchs de poule d'abord
    return 500 + m.round * 10 // phases finales knockout ensuite
  }
  const keyed = matches.map((m) => ({ m, key: keyOf(m) }))
  // niveaux discrets : chaque niveau de progression occupe sa tranche de jours,
  // du premier jour (premiers tours) au dernier jour (finale le 30/12)
  const levels = [...new Set(keyed.map((k) => k.key))].sort((a, b) => a - b)
  const levelDay = new Map()
  if (!isCod) {
    levels.forEach((lv, i) => {
      levelDay.set(lv, levels.length === 1 ? days.length - 1 : Math.round((i * (days.length - 1)) / (levels.length - 1)))
    })
  }
  const usage = new Map()

  for (const { m, key } of keyed.sort((a, b) => a.key - b.key || a.m.id - b.m.id)) {
    let dayIndex
    if (isCod) {
      // calendrier spécial CoD : branche A lundi, branche B mardi (les deux jours
      // précédant la finale), finale et petite finale le dernier jour (mercredi 30)
      if (m.branch === 'final' || m.branch === 'third') {
        dayIndex = days.length - 1
      } else {
        dayIndex = Math.max(0, days.length - (m.branch === 'A' ? 3 : 2))
      }
    } else {
      dayIndex = levelDay.get(key) ?? days.length - 1
    }
    // évite de programmer deux matchs du même tour au même créneau dans la mesure du possible
    let di = dayIndex
    for (let attempt = 0; attempt < days.length; attempt++) {
      const day = days[di]
      const slots = slotsFor(day, normalSlots, thursdaySlots)
      const free = slots.find((s) => !usage.has(`${day.iso}|${s}|${m.branch}${m.round}`))
      if (free) {
        usage.set(`${day.iso}|${free}|${m.branch}${m.round}`, 1)
        await db.query('UPDATE matches SET scheduled_at = $1 WHERE id = $2', [atTime(day.iso, free), m.id])
        scheduled++
        break
      }
      di = Math.min(days.length - 1, di + 1)
      if (di === dayIndex) break
    }
  }
  return scheduled
}
