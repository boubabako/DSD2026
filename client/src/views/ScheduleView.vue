<template>
  <section class="container-x py-12 sm:py-20">
    <div class="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
      <div v-reveal class="max-w-2xl">
        <span class="eyebrow">Programme général</span>
        <h1 class="section-title mt-4">Le calendrier des <span class="text-flame">rencontres</span></h1>
        <p class="mt-3 text-forest/60">Toutes les rencontres publiées, toutes disciplines confondues. Filtrez par jeu, par date ou par phase.</p>
      </div>
      <div v-reveal="100" class="grid gap-3 sm:grid-cols-3 lg:w-[560px]">
        <select v-model="filters.game" class="input py-2.5" aria-label="Jeu">
          <option value="">Tous les jeux</option>
          <option v-for="g in games" :key="g.slug" :value="g.slug">{{ g.name }}</option>
        </select>
        <select v-model="filters.date" class="input py-2.5" aria-label="Date">
          <option value="">Toutes les dates</option>
          <option v-for="d in options.days" :key="d" :value="d">{{ formatDay(d) }}</option>
        </select>
        <select v-model="filters.phase" class="input py-2.5" aria-label="Phase">
          <option value="">Toutes les phases</option>
          <option v-for="p in options.phases" :key="p" :value="p">{{ p }}</option>
        </select>
      </div>
    </div>

    <div v-if="loading" class="mt-10 space-y-3">
      <div v-for="i in 5" :key="i" class="h-24 animate-pulse rounded-2xl bg-mint" />
    </div>
    <div v-else-if="!matches.length" class="mt-12 rounded-3xl border-2 border-dashed border-forest/15 p-12 text-center">
      <p class="font-display text-xl font-extrabold">Aucune rencontre à afficher</p>
      <p class="mt-2 text-sm text-forest/50">Le programme sera publié après validation des tirages au sort.</p>
    </div>

    <div v-else class="mt-10 space-y-10">
      <div v-for="day in grouped" :key="day.key">
        <div class="sticky top-16 z-20 -mx-4 mb-4 flex items-center gap-3 bg-white/90 px-4 py-3 backdrop-blur sm:top-20">
          <span class="grid h-12 w-12 place-items-center rounded-2xl bg-forest text-center font-display leading-none text-lime">
            <span>{{ day.key === 'tbd' ? '?' : new Date(`${day.key}T12:00:00`).getDate() }}</span>
          </span>
          <div>
            <p class="font-display text-lg font-extrabold capitalize">{{ day.key === 'tbd' ? 'Date à définir' : formatDay(day.key) }}</p>
            <p class="text-xs font-semibold text-forest/50">{{ day.matches.length }} rencontre{{ day.matches.length > 1 ? 's' : '' }}</p>
          </div>
        </div>
        <TransitionGroup tag="div" name="list" class="relative space-y-3 border-l-2 border-dashed border-lime pl-5 sm:pl-8">
          <div v-for="m in day.matches" :key="m.id" class="relative">
            <span class="absolute -left-[27px] top-6 h-3 w-3 rounded-full bg-flame ring-4 ring-white sm:-left-[39px]" />
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-[90px_1fr] sm:items-center">
              <p class="font-display text-xl font-extrabold text-forest/70">{{ m.scheduled_at ? formatTime(m.scheduled_at) : '--:--' }}</p>
              <RouterLink :to="`/competitions/${m.game_slug}`" class="block">
                <MatchCard :match="m" show-game />
              </RouterLink>
            </div>
          </div>
        </TransitionGroup>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MatchCard from '../components/MatchCard.vue'
import { api } from '../api'
import { site } from '../store'
import { formatDay, formatTime } from '../utils'

const route = useRoute()
const router = useRouter()
const filters = reactive({ game: route.query.game || '', date: route.query.date || '', phase: route.query.phase || '' })
const matches = ref([])
const options = ref({ days: [], phases: [] })
const loading = ref(true)
const games = computed(() => (site.data?.games || []).filter((g) => g.published))

const grouped = computed(() => {
  const map = new Map()
  for (const m of matches.value) {
    const key = m.day || 'tbd'
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(m)
  }
  return [...map].map(([key, list]) => ({ key, matches: list }))
})

async function load() {
  loading.value = true
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  try {
    const res = await api.get(`/schedule${qs ? `?${qs}` : ''}`)
    matches.value = res.matches
    options.value = res.filters
  } finally {
    loading.value = false
  }
}

watch(filters, () => {
  router.replace({ query: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) })
  load()
})
onMounted(load)
</script>
