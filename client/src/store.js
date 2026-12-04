import { reactive, ref } from 'vue'
import { api } from './api'

export const newsSeen = ref(Number(localStorage.getItem('dsd-news-seen') || 0))
export function markNewsSeen() {
  newsSeen.value = Date.now()
  localStorage.setItem('dsd-news-seen', String(newsSeen.value))
}

export const confirmState = reactive({ open: false, title: '', message: '', confirmLabel: '', cancelLabel: '', danger: false, resolve: null })
// boîte de confirmation animée — remplace le confirm() natif du navigateur
export function uiConfirm({ title = 'Confirmer ?', message = '', confirmLabel = 'Confirmer', cancelLabel = 'Annuler', danger = false } = {}) {
  return new Promise((resolve) => {
    Object.assign(confirmState, { open: true, title, message, confirmLabel, cancelLabel, danger, resolve })
  })
}
export function resolveConfirm(answer) {
  confirmState.open = false
  confirmState.resolve?.(answer)
  confirmState.resolve = null
}

export const toasts = reactive([])
let toastId = 0

export function toast(message, type = 'success', timeout = 4200) {
  const id = ++toastId
  toasts.push({ id, message, type })
  setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id)
    if (i >= 0) toasts.splice(i, 1)
  }, timeout)
}

export const site = reactive({ loaded: false, data: null, error: null })

export async function loadOverview(force = false) {
  if (site.loaded && !force) return site.data
  try {
    site.data = await api.get('/overview')
    site.error = null
  } catch (err) {
    site.error = err.message
  } finally {
    site.loaded = true
  }
  return site.data
}

const SESSION_KEY = 'dsd-participant'

export const participantSession = {
  save(data) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)) },
  load() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || null } catch { return null }
  },
  clear() { sessionStorage.removeItem(SESSION_KEY) }
}

const AUTH_KEY = 'dsd-participant-token'

const authToken = ref(localStorage.getItem(AUTH_KEY) || '')

export const participantAuth = {
  save(token) { localStorage.setItem(AUTH_KEY, token); authToken.value = token },
  get token() { return authToken.value },
  get loggedIn() { return !!authToken.value },
  clear() { localStorage.removeItem(AUTH_KEY); authToken.value = '' }
}