import { createRouter, createWebHistory } from 'vue-router'
import { api } from '../api'
import { participantAuth } from '../store'

const routes = [
  { path: '/', name: 'home', component: () => import('../views/HomeView.vue') },
  { path: '/inscription', name: 'register', component: () => import('../views/RegisterView.vue') },
  { path: '/inscription/confirmation', name: 'confirmation', component: () => import('../views/ConfirmationView.vue') },
  { path: '/connexion', name: 'participant-login', component: () => import('../views/ParticipantLoginView.vue') },
  { path: '/espace', name: 'participant-space', component: () => import('../views/ParticipantSpaceView.vue'), meta: { requiresParticipant: true } },
  { path: '/espace/modifier', name: 'participant-edit', component: () => import('../views/RegisterView.vue'), meta: { requiresParticipant: true, directEdit: true } },
  { path: '/competitions', name: 'competitions', component: () => import('../views/CompetitionsView.vue') },
  { path: '/competitions/:slug', name: 'competition', component: () => import('../views/CompetitionDetailView.vue') },
  { path: '/programme', name: 'schedule', component: () => import('../views/ScheduleView.vue') },
  { path: '/actualites', name: 'news', component: () => import('../views/NewsView.vue') },
  { path: '/admin/connexion', name: 'admin-login', component: () => import('../views/admin/AdminLogin.vue'), meta: { admin: true, bare: true } },
  { path: '/admin/presentation', name: 'admin-presentation', component: () => import('../views/admin/AdminPresentation.vue'), meta: { admin: true, bare: true, requiresAuth: true } },
  {
    path: '/admin',
    component: () => import('../views/admin/AdminLayout.vue'),
    meta: { admin: true, requiresAuth: true },
    children: [
      { path: '', name: 'admin-dashboard', component: () => import('../views/admin/AdminDashboard.vue') },
      { path: 'participants', name: 'admin-participants', component: () => import('../views/admin/AdminParticipants.vue') },
      { path: 'jeux', name: 'admin-games', component: () => import('../views/admin/AdminGames.vue') },
      { path: 'tirages/:id?', name: 'admin-draws', component: () => import('../views/admin/AdminDraws.vue') },
      { path: 'rencontres', name: 'admin-matches', component: () => import('../views/admin/AdminMatches.vue') },
      { path: 'aujourdhui', name: 'admin-today', component: () => import('../views/admin/AdminToday.vue') },
        { path: 'invisibilite', name: 'admin-invisibility', component: () => import('../views/admin/AdminInvisibility.vue') },
        { path: 'football', name: 'admin-football', component: () => import('../views/admin/AdminFootball.vue') },
      { path: 'suggestions', name: 'admin-suggestions', component: () => import('../views/admin/AdminSuggestions.vue') },
      { path: 'notifications', name: 'admin-notifications', component: () => import('../views/admin/AdminNotifications.vue') },
      { path: 'emails', name: 'admin-emails', component: () => import('../views/admin/AdminEmails.vue') },
      { path: 'parametres', name: 'admin-settings', component: () => import('../views/admin/AdminSettings.vue') },
      { path: 'journal', name: 'admin-audit', component: () => import('../views/admin/AdminAudit.vue') }
    ]
  },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue') }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    if (to.hash) return { el: to.hash, behavior: 'smooth', top: 90 }
    return { top: 0 }
  }
})

router.beforeEach(async (to) => {
  if (to.matched.some((r) => r.meta.requiresParticipant)) {
    if (participantAuth.loggedIn) return true
    return { name: 'participant-login', query: { redirect: to.fullPath } }
  }
  if (!to.matched.some((r) => r.meta.requiresAuth)) return true
  try {
    await api.get('/admin/me')
    return true
  } catch {
    return { name: 'admin-login', query: { redirect: to.fullPath } }
  }
})

export default router
