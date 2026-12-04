export const STATUS = {
  scheduled: { label: 'Programmée', cls: 'bg-mint text-forest' },
  live: { label: 'En cours', cls: 'bg-flame text-white animate-pulse' },
  finished: { label: 'Terminée', cls: 'bg-forest text-lime' },
  postponed: { label: 'Reportée', cls: 'bg-flame-100 text-flame-600' },
  cancelled: { label: 'Annulée', cls: 'bg-red-50 text-red-600 line-through' }
}

export const DRAW_STATUS = {
  none: { label: 'Pas de tirage', cls: 'bg-gray-100 text-gray-600' },
  draft: { label: 'Brouillon', cls: 'bg-flame-100 text-flame-600' },
  validated: { label: 'Validé', cls: 'bg-lime-100 text-forest' },
  published: { label: 'Publié', cls: 'bg-forest text-lime' }
}

const fmt = (opts) => new Intl.DateTimeFormat('fr-FR', opts)

export function formatDate(value, opts = { dateStyle: 'full' }) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : fmt(opts).format(d)
}

export const formatDateTime = (v) => formatDate(v, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const formatTime = (v) => formatDate(v, { hour: '2-digit', minute: '2-digit' })
export const formatDay = (v) => formatDate(`${v}T12:00:00`, { weekday: 'long', day: 'numeric', month: 'long' })

export function toLocalInput(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const fromLocalInput = (value) => (value ? new Date(value).toISOString() : '')

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
}

export function timeAgo(value) {
  const diff = (Date.now() - new Date(value).getTime()) / 1000
  if (diff < 60) return 'à l’instant'
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`
  return `il y a ${Math.floor(diff / 86400)} j`
}
