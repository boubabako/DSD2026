<template>
  <header :class="['fixed inset-x-0 top-0 z-50 transition duration-300', scrolled || open ? 'bg-white/85 shadow-soft backdrop-blur-xl' : 'bg-transparent']">
    <div class="container-x flex h-16 items-center justify-between sm:h-20">
      <RouterLink to="/" class="group flex items-center gap-2.5" @click="open = false">
        <span class="grid h-10 w-10 place-items-center rounded-2xl bg-forest text-lime transition group-hover:rotate-[-8deg] group-hover:scale-110">
          <GameIcon name="trophy" cls="h-5 w-5" />
        </span>
        <span class="leading-tight">
          <span class="block font-display text-lg font-extrabold">TORONTO <span class="text-flame">2026</span></span>
          <span class="hidden text-[11px] font-semibold uppercase tracking-widest text-forest/50 sm:block">Festivités de fin d’année</span>
        </span>
      </RouterLink>

      <nav class="hidden items-center gap-1 lg:flex">
        <RouterLink v-for="l in links" :key="l.to" :to="l.to" class="relative rounded-full px-4 py-2 text-sm font-semibold text-forest/70 transition hover:text-forest" active-class="!text-forest bg-mint" :exact-active-class="l.exact ? '!text-forest bg-mint' : ''">
          {{ l.label }}
        </RouterLink>
      </nav>

      <div class="flex items-center gap-2">
        <RouterLink to="/actualites" class="relative grid h-10 w-10 place-items-center rounded-full bg-mint transition hover:bg-lime-100" aria-label="Actualités">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
          <span v-if="unread" class="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-flame px-1 text-[10px] font-bold text-white animate-pop">{{ unread }}</span>
        </RouterLink>

        <!-- Connecté : espace + déconnexion -->
        <template v-if="loggedIn">
          <RouterLink to="/espace" class="btn-primary hidden sm:inline-flex">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></svg>
            Mon espace
          </RouterLink>
          <button class="btn-ghost hidden sm:inline-flex" title="Se déconnecter" @click="logout">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
            Déconnexion
          </button>
        </template>

        <!-- Non connecté : connexion + inscription -->
        <template v-else>
          <RouterLink to="/connexion" class="btn-ghost hidden sm:inline-flex">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></svg>
            Mon espace
          </RouterLink>
          <RouterLink v-if="site.data?.registration.open" to="/inscription" class="btn-primary hidden sm:inline-flex">S’inscrire</RouterLink>
        </template>

        <button class="grid h-10 w-10 place-items-center rounded-full bg-forest text-white lg:hidden" :aria-expanded="open" aria-label="Menu" @click="open = !open">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <path v-if="!open" d="M4 7h16M4 12h16M4 17h10" />
            <path v-else d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>

    <Transition enter-from-class="opacity-0 -translate-y-3" enter-active-class="transition duration-300" leave-to-class="opacity-0 -translate-y-3" leave-active-class="transition duration-200">
      <nav v-if="open" class="container-x grid gap-1 pb-6 lg:hidden">
        <RouterLink v-for="(l, i) in links" :key="l.to" :to="l.to" class="animate-pop rounded-2xl px-4 py-3 font-semibold hover:bg-mint" :style="{ animationDelay: `${i * 50}ms` }" @click="open = false">
          {{ l.label }}
        </RouterLink>
        <template v-if="loggedIn">
          <RouterLink to="/espace" class="btn-primary mt-2" @click="open = false">Mon espace</RouterLink>
          <button class="btn-ghost mt-2 inline-flex items-center justify-center gap-2" @click="logout">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
            Déconnexion
          </button>
        </template>
        <template v-else>
          <RouterLink to="/connexion" class="btn-ghost mt-2" @click="open = false">Me connecter</RouterLink>
          <RouterLink v-if="site.data?.registration.open" to="/inscription" class="btn-primary mt-2" @click="open = false">S’inscrire aux compétitions</RouterLink>
        </template>
      </nav>
    </Transition>
  </header>
  <div class="h-16 sm:h-20" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import GameIcon from './GameIcon.vue'
import { newsSeen, participantAuth, site, toast } from '../store'

const router = useRouter()
const loggedIn = computed(() => participantAuth.loggedIn)

const links = computed(() => {
  const base = [
    { to: '/', label: 'Accueil', exact: true },
    { to: '/competitions', label: 'Compétitions' },
    { to: '/programme', label: 'Programme' }
  ]
  if (loggedIn.value) {
    base.push({ to: '/espace', label: 'Mon espace' })
    base.push({ to: '/espace/modifier', label: 'Mon inscription' })
  } else {
    base.push({ to: '/inscription', label: 'Mon inscription' })
  }
  return base
})

const open = ref(false)
const scrolled = ref(false)
const onScroll = () => { scrolled.value = window.scrollY > 10 }
onMounted(() => { onScroll(); window.addEventListener('scroll', onScroll, { passive: true }) })
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))

const unread = computed(() => {
  const list = site.data?.notifications || []
  return list.filter((n) => new Date(n.created_at).getTime() > newsSeen.value).length
})

function logout() {
  participantAuth.clear()
  open.value = false
  toast('Vous êtes déconnecté', 'info')
  router.push('/')
}
</script>
