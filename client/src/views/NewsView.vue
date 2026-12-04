<template>
  <section class="container-x max-w-3xl py-12 sm:py-20">
    <span class="eyebrow">Actualités</span>
    <h1 class="section-title mt-4">Le fil des <span class="text-flame">festivités</span></h1>
    <p class="mt-3 text-forest/60">Tirages, calendrier, résultats : toutes les annonces de l’organisation.</p>

    <div v-if="loading" class="mt-10 space-y-3">
      <div v-for="i in 4" :key="i" class="h-24 animate-pulse rounded-2xl bg-mint" />
    </div>
    <p v-else-if="!items.length" class="mt-10 rounded-3xl bg-mint p-10 text-center text-forest/60">Aucune actualité pour le moment.</p>
    <ol v-else class="relative mt-10 space-y-4 border-l-2 border-lime pl-6">
      <li v-for="(n, i) in items" :key="n.id" v-reveal="(i % 10) * 50" class="relative">
        <span :class="['absolute -left-[35px] top-5 grid h-6 w-6 place-items-center rounded-full ring-4 ring-white', types[n.type]?.dot || 'bg-forest']" />
        <component :is="n.game_slug ? 'RouterLink' : 'div'" :to="n.game_slug ? `/competitions/${n.game_slug}` : undefined" class="card card-hover block p-5">
          <div class="flex flex-wrap items-center gap-2">
            <span :class="['chip', types[n.type]?.chip || 'bg-mint text-forest']">{{ types[n.type]?.label || 'Info' }}</span>
            <span class="text-xs font-semibold text-forest/40">{{ formatDateTime(n.created_at) }}</span>
          </div>
          <h2 class="mt-2 font-display text-lg font-extrabold">{{ n.title }}</h2>
          <p v-if="n.message" class="mt-1 text-sm text-forest/60">{{ n.message }}</p>
        </component>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api'
import { markNewsSeen } from '../store'
import { formatDateTime } from '../utils'

const items = ref([])
const loading = ref(true)
const types = {
  draw: { label: 'Tirage au sort', chip: 'bg-forest text-lime', dot: 'bg-lime' },
  result: { label: 'Résultat', chip: 'bg-flame text-white', dot: 'bg-flame' },
  schedule: { label: 'Calendrier', chip: 'bg-lime-100 text-forest', dot: 'bg-forest' },
  registration: { label: 'Inscriptions', chip: 'bg-flame-100 text-flame-600', dot: 'bg-flame' },
  info: { label: 'Information', chip: 'bg-mint text-forest', dot: 'bg-forest' }
}
onMounted(async () => {
  try { items.value = await api.get('/notifications') } finally { loading.value = false; markNewsSeen() }
})
</script>
