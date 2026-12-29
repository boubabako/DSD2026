<template>
  <div class="min-h-screen bg-mint lg:grid lg:grid-cols-[260px_1fr]">
    <aside :class="['fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-forest p-5 text-white transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:w-auto lg:translate-x-0', menu ? 'translate-x-0' : '-translate-x-full']">
      <RouterLink to="/admin" class="flex items-center gap-3 px-2">
        <span class="grid h-10 w-10 place-items-center rounded-2xl bg-lime text-forest"><GameIcon name="trophy" cls="h-5 w-5" /></span>
        <span>
          <span class="block font-display text-lg font-extrabold">TORONTO <span class="text-lime">2026</span></span>
          <span class="block text-[11px] font-semibold uppercase tracking-widest text-white/50">Administration</span>
        </span>
      </RouterLink>
      <nav class="mt-8 flex-1 space-y-1 overflow-y-auto">
        <RouterLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-white/70 transition hover:bg-white/10 hover:text-white"
          :class="isActive(l) ? '!bg-lime !text-forest' : ''"
          @click="menu = false"
        >
          <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" v-html="l.icon" />
          {{ l.label }}
        </RouterLink>
      </nav>
      <div class="mt-4 space-y-2 border-t border-white/10 pt-4">
        <a href="/" target="_blank" class="flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold text-white/60 hover:text-lime">Voir le site ↗</a>
        <button class="flex w-full items-center gap-2 rounded-2xl px-4 py-2 text-left text-sm font-semibold text-white/60 hover:text-flame" @click="logout">
          Déconnexion <span v-if="me" class="text-white/30">({{ me }})</span>
        </button>
      </div>
    </aside>
    <div v-if="menu" class="fixed inset-0 z-40 bg-forest/40 lg:hidden" @click="menu = false" />

    <div class="min-w-0">
      <header class="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-forest/10 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button class="grid h-10 w-10 place-items-center rounded-full bg-forest text-white" aria-label="Menu" @click="menu = true">☰</button>
        <span class="font-display font-extrabold">Administration</span>
        <span class="w-10" />
      </header>
      <main class="p-4 sm:p-6 lg:p-10">
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" :key="$route.path" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GameIcon from '../../components/GameIcon.vue'
import { api } from '../../api'

const route = useRoute()
const router = useRouter()
const menu = ref(false)
const me = ref('')

const links = [
  { to: '/admin', label: 'Tableau de bord', exact: true, icon: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>' },
  { to: '/admin/participants', label: 'Participants', icon: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a7 7 0 0 0-4-6.3"/>' },
  { to: '/admin/jeux', label: 'Jeux & formats', icon: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>' },
  { to: '/admin/tirages', label: 'Tirages & tableaux', icon: '<path d="M3 5h6v4H3zM3 15h6v4H3zM15 10h6v4h-6zM9 7h3v10H9M12 12h3"/>' },
  { to: '/admin/presentation', label: '?? Bilan � Pr�sentation', icon: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4M7 9l3 3 4-4 3 3"/>' },
  { to: '/admin/aujourdhui', label: 'Matchs du jour', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  { to: '/admin/rencontres', label: 'Calendrier & résultats', icon: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14h3"/>' },
  { to: '/admin/invisibilite', label: 'Jeu d\u2019invisibilit\u00e9', icon: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>' },
  { to: '/admin/football', label: 'Football DSD/DPEX', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7l-4 3 1.5 4.5h5L16 10z"/>' },
  { to: '/admin/emails', label: 'E-mails', icon: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6 10-6"/>' },
  { to: '/admin/suggestions', label: 'Suggestions', icon: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>' },
  { to: '/admin/notifications', label: 'Notifications', icon: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>' },
  { to: '/admin/parametres', label: 'Paramètres', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
  { to: '/admin/journal', label: 'Journal d’audit', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>' }
]
const isActive = (l) => (l.exact ? route.path === l.to : route.path.startsWith(l.to))

onMounted(async () => {
  try { me.value = (await api.get('/admin/me')).username } catch { /* handled by router guard */ }
})

async function logout() {
  await api.post('/admin/logout')
  router.replace('/admin/connexion')
}
</script>
