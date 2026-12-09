<template>
  <div>
    <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Tableau de bord</h1>
        <p class="text-sm text-forest/60">Vue d’ensemble des festivités TORONTO 2026</p>
      </div>
      <div v-if="d" :class="['chip px-4 py-2', d.registration.open ? 'bg-lime text-forest' : 'bg-flame text-white']">
        <span :class="['h-2 w-2 rounded-full', d.registration.open ? 'bg-forest animate-ping' : 'bg-white']" />
        Inscriptions {{ d.registration.open ? 'ouvertes' : 'clôturées' }}
        <template v-if="d.registration.deadline"> · échéance {{ formatDateTime(d.registration.deadline) }}</template>
      </div>
    </div>

    <div v-if="!d" class="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="i in 8" :key="i" class="h-28 animate-pulse rounded-3xl bg-white" />
    </div>

    <template v-else>
      <div class="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="(k, i) in kpis" :key="k.label" class="card animate-pop p-5" :style="{ animationDelay: `${i * 50}ms` }">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold uppercase tracking-wider text-forest/50">{{ k.label }}</p>
            <span :class="['h-2.5 w-2.5 rounded-full', k.dot]" />
          </div>
          <p class="mt-3 font-display text-4xl font-extrabold"><AnimatedNumber :value="k.value" /></p>
        </div>
      </div>

      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div class="card">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-extrabold">Inscrits par discipline</h2>
            <RouterLink to="/admin/jeux" class="text-xs font-bold text-flame">Gérer →</RouterLink>
          </div>
          <div class="mt-6 space-y-4">
            <div v-for="g in d.perGame" :key="g.id">
              <div class="mb-1.5 flex items-center justify-between gap-2 text-sm">
                <span class="flex items-center gap-2 font-semibold">
                  <GameIcon :name="g.icon" cls="h-4 w-4" />{{ g.name }}
                  <span v-if="!g.active" class="chip bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500">inactif</span>
                </span>
                <span class="flex items-center gap-2">
                  <StatusBadge :status="g.draw_status" kind="draw" />
                  <span class="w-8 text-right font-display font-extrabold">{{ g.count }}</span>
                </span>
              </div>
              <div class="h-3 overflow-hidden rounded-full bg-mint">
                <div class="h-full rounded-full bg-gradient-to-r from-forest via-lime to-flame transition-all duration-1000" :style="{ width: `${max ? (g.count / max) * 100 : 0}%` }" />
              </div>
            </div>
          </div>
        </div>

        <div class="space-y-6">
          <div class="card">
            <h2 class="font-display text-lg font-extrabold">Rencontres</h2>
            <div class="mt-5 flex items-center gap-6">
              <div class="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 36 36" class="h-full w-full -rotate-90">
                  <circle cx="18" cy="18" r="15.9" fill="none" stroke="#F4F8F5" stroke-width="4" />
                  <circle cx="18" cy="18" r="15.9" fill="none" stroke="#B7F000" stroke-width="4" stroke-linecap="round" :stroke-dasharray="`${progress} 100`" class="transition-all duration-1000" />
                </svg>
                <span class="absolute inset-0 grid place-items-center font-display text-xl font-extrabold">{{ Math.round(progress) }}%</span>
              </div>
              <ul class="space-y-2 text-sm">
                <li><strong>{{ d.matches.total }}</strong> rencontres générées</li>
                <li><strong>{{ d.matches.scheduled }}</strong> programmées</li>
                <li><strong class="text-flame">{{ d.matches.live }}</strong> en cours</li>
                <li><strong>{{ d.matches.finished }}</strong> terminées</li>
              </ul>
            </div>
          </div>
          <div class="card">
            <h2 class="font-display text-lg font-extrabold">Dernières inscriptions</h2>
            <ul class="mt-4 space-y-3">
              <li v-for="r in d.recent" :key="r.created_at" class="flex items-center justify-between gap-3 text-sm">
                <span class="flex items-center gap-3">
                  <span class="grid h-8 w-8 place-items-center rounded-full bg-lime-100 text-xs font-extrabold">{{ initials(`${r.first_name} ${r.last_name}`) }}</span>
                  {{ r.first_name }} {{ r.last_name }}
                </span>
                <span class="text-xs text-forest/40">{{ timeAgo(r.created_at) }}</span>
              </li>
              <li v-if="!d.recent.length" class="text-sm text-forest/50">Aucune inscription pour le moment.</li>
            </ul>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AnimatedNumber from '../../components/AnimatedNumber.vue'
import GameIcon from '../../components/GameIcon.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { api } from '../../api'
import { formatDateTime, initials, timeAgo } from '../../utils'

const d = ref(null)
onMounted(async () => { d.value = await api.get('/admin/dashboard') })

const max = computed(() => Math.max(0, ...(d.value?.perGame || []).map((g) => g.count)))
const progress = computed(() => (d.value?.matches.total ? (d.value.matches.finished / d.value.matches.total) * 100 : 0))
const kpis = computed(() => [
  { label: 'Participants', value: d.value.participants, dot: 'bg-lime' },
  { label: 'Inscrits à plusieurs jeux', value: d.value.multi_game, dot: 'bg-forest' },
  { label: 'Suggestions reçues', value: d.value.suggestions, dot: 'bg-flame' },
  { label: 'Modifications', value: d.value.modifications, dot: 'bg-lime' },
  { label: 'Compétitions en préparation', value: d.value.in_preparation, dot: 'bg-flame' },
  { label: 'Compétitions publiées', value: d.value.published, dot: 'bg-forest' },
  { label: 'Rencontres programmées', value: d.value.matches.scheduled, dot: 'bg-lime' },
  { label: 'Rencontres terminées', value: d.value.matches.finished, dot: 'bg-forest' }
])
</script>
