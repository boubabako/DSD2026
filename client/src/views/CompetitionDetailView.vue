<template>
  <section class="py-10 sm:py-16">
    <div class="container-x">
      <RouterLink to="/competitions" class="inline-flex items-center gap-1 text-sm font-bold text-forest/60 hover:text-flame">← Toutes les compétitions</RouterLink>

      <div v-if="loading" class="mt-6 h-64 animate-pulse rounded-[2rem] bg-mint" />
      <div v-else-if="error" class="card mt-8 text-center">
        <p class="font-display text-2xl font-extrabold">{{ error }}</p>
        <RouterLink to="/competitions" class="btn-primary mt-6">Retour</RouterLink>
      </div>

      <template v-else-if="data">
        <header class="relative mt-6 overflow-hidden rounded-[2rem] bg-forest p-8 text-white sm:p-12">
          <div class="pointer-events-none absolute -right-10 -top-10 h-64 w-64 animate-spin-slow rounded-full border-[36px] border-lime/10" />
          <div class="pointer-events-none absolute -bottom-20 left-1/3 h-60 w-60 rounded-full bg-flame/25 blur-3xl" />
          <div class="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div class="flex items-center gap-5">
              <span class="grid h-20 w-20 shrink-0 animate-pop place-items-center rounded-3xl bg-lime text-forest"><GameIcon :name="data.game.icon" cls="h-10 w-10" /></span>
              <div>
                <p class="text-xs font-bold uppercase tracking-widest text-lime">{{ data.game.format_label }}</p>
                <h1 class="font-display text-4xl font-extrabold sm:text-5xl">{{ data.game.name }}</h1>
                <p v-if="data.game.description" class="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">{{ data.game.description }}</p>
                <p v-if="data.game.mode_label" class="mt-1.5 text-xs font-semibold text-lime">{{ data.game.mode_label }}</p>
                <p class="mt-1 text-sm text-white/60">{{ data.participants.length }} participants · {{ playedCount }}/{{ totalCount }} rencontres jouées</p>
                <p v-if="data.game.draw_seed" class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/70" title="Graine du tirage au sort — preuve d'équité vérifiable">
                  <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></svg>
                  Tirage vérifiable · graine {{ data.game.draw_seed }}
                </p>
              </div>
            </div>
            <div v-if="data.podium" class="rounded-2xl bg-white/10 p-4 text-sm">
              <p class="flex items-center gap-2 font-bold text-lime"><GameIcon name="trophy" cls="h-4 w-4" />{{ data.podium.first }}</p>
              <p class="text-white/70">2e · {{ data.podium.second }}</p>
              <p v-if="data.podium.third" class="text-white/70">3e · {{ data.podium.third }}</p>
            </div>
          </div>
          <p v-if="data.game.format_notes" class="relative mt-6 max-w-3xl whitespace-pre-line text-sm text-white/70">{{ data.game.format_notes }}</p>
        </header>

        <div class="sticky top-16 z-30 -mx-4 mt-8 bg-white/85 px-4 py-3 backdrop-blur-xl sm:top-20 sm:mx-0 sm:rounded-full sm:px-2">
          <div class="flex gap-1 overflow-x-auto scrollbar-thin">
            <button v-for="t in tabs" :key="t.key" :class="['relative shrink-0 rounded-full px-5 py-2.5 text-sm font-bold transition', tab === t.key ? 'bg-forest text-lime' : 'text-forest/60 hover:bg-mint']" @click="tab = t.key">
              {{ t.label }}
            </button>
          </div>
        </div>

        <Transition mode="out-in" enter-from-class="opacity-0 translate-y-3" enter-active-class="transition duration-300" leave-to-class="opacity-0" leave-active-class="transition duration-150">
          <div :key="tab" class="mt-8">
            <div v-if="tab === 'pools'" class="space-y-10">
              <div v-for="pool in data.pools" :key="pool.id" class="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
                <PoolTable :pool="pool" :show-qualified="data.game.format === 'pools_knockout'" />
                <div>
                  <h3 class="mb-3 font-display text-lg font-extrabold">Rencontres · {{ pool.name }}</h3>
                  <div class="grid gap-3">
                    <MatchCard v-for="m in poolMatches(pool.id)" :key="m.id" :match="m" />
                    <p v-if="!poolMatches(pool.id).length" class="rounded-2xl bg-mint p-4 text-sm text-forest/60">Les rencontres seront programmées prochainement.</p>
                  </div>
                </div>
              </div>
              <p v-if="data.game.format === 'pools_knockout'" class="text-sm text-forest/50">
                <span class="chip mr-1 bg-lime-100 text-forest">Q</span> Les {{ data.game.qualifiers_per_pool }} premiers de chaque poule sont qualifiés pour la phase finale.
              </p>
            </div>

            <div v-else-if="tab === 'bracket'">
              <ConvergentBracket v-if="data.tables" :tables="data.tables" />
              <ConvergentBracket v-else-if="data.game.format === 'branches' && data.matches.length" :matches="data.matches" />
              <BracketView v-else-if="data.bracket.length" :phases="data.bracket" />
              <EmptyState v-else text="Le tableau final sera généré à l’issue de la phase de poules." />
            </div>

            <div v-else-if="tab === 'matches'" class="space-y-8">
              <!-- format tables convergentes : les rencontres sont les tables elles-mêmes -->
              <template v-if="data.tables">
                <div v-for="group in tableGroups" :key="group.name">
                  <h3 class="mb-3 flex items-center gap-2 font-display text-lg font-extrabold"><span class="h-2 w-2 rounded-full bg-flame" />{{ group.name }}</h3>
                  <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    <div v-for="t in group.tables" :key="t.id" class="rounded-2xl border border-forest/10 bg-white p-4 shadow-soft">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-bold uppercase tracking-wide text-forest/50">{{ t.label }}</span>
                        <span :class="['chip text-[10px]', t.status === 'finished' ? 'bg-forest text-lime' : 'bg-mint text-forest/60']">{{ t.status === 'finished' ? 'Terminée' : 'À jouer' }}</span>
                      </div>
                      <p v-if="t.scheduled_at" class="mt-1 flex items-center gap-1.5 text-xs font-bold text-flame">
                        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                        {{ formatDateTime(t.scheduled_at) }}
                      </p>
                      <p v-else class="mt-1 text-xs italic text-forest/40">horaire à venir</p>
                      <div class="mt-2 flex flex-wrap gap-1.5">
                        <span v-for="p in t.players" :key="p.id" :class="['rounded-full px-2.5 py-1 text-xs font-semibold', p.rank === 1 || p.rank === 2 ? 'bg-lime/30 text-forest ring-1 ring-lime' : 'bg-mint text-forest/70']">
                          <span v-if="p.rank" class="mr-0.5 font-extrabold text-flame">{{ p.rank }}.</span>{{ p.name }}
                        </span>
                        <span v-if="!t.players.length" class="text-xs italic text-forest/40">qualifiés à déterminer</span>
                      </div>
                    </div>
                  </div>
                </div>
                <EmptyState v-if="!tableGroups.length" text="Aucune table programmée pour le moment." />
              </template>
              <template v-else>
                <div v-for="group in matchGroups" :key="group.name">
                  <h3 class="mb-3 flex items-center gap-2 font-display text-lg font-extrabold"><span class="h-2 w-2 rounded-full bg-flame" />{{ group.name }}</h3>
                  <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    <MatchCard v-for="m in group.matches" :key="m.id" :match="m" />
                  </div>
                </div>
                <EmptyState v-if="!matchGroups.length" text="Aucune rencontre programmée pour le moment." />
              </template>
            </div>

            <div v-else-if="tab === 'participants'" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div v-for="(p, i) in data.participants" :key="p.id" v-reveal="(i % 12) * 30" class="flex items-center gap-3 rounded-2xl border border-forest/10 bg-white p-3">
                <span :class="['grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-extrabold', ['bg-lime text-forest', 'bg-forest text-lime', 'bg-flame text-white'][i % 3]]">{{ initials(p.name) }}</span>
                <span class="truncate font-semibold">{{ p.name }}</span>
              </div>
            </div>

            <div v-else-if="tab === 'rewards'" class="grid gap-5 md:grid-cols-2">
              <div v-for="r in data.rewards" :key="r.rank" v-reveal :class="['relative overflow-hidden rounded-3xl p-8', r.rank === 1 ? 'bg-forest text-white' : 'bg-mint']">
                <span :class="['font-display text-7xl font-extrabold', r.rank === 1 ? 'text-lime' : 'text-flame']">{{ r.rank }}<sup class="text-2xl">{{ r.rank === 1 ? 'er' : 'e' }}</sup></span>
                <p class="mt-3 font-display text-xl font-extrabold">{{ r.label }}</p>
                <p v-if="r.rank === 1 && data.podium" class="mt-2 font-semibold text-lime">{{ data.podium.first }}</p>
                <p v-if="r.rank === 2 && data.podium" class="mt-2 font-semibold text-flame">{{ data.podium.second }}</p>
              </div>
              <p class="text-sm text-forest/50 md:col-span-2">Remise des récompenses le mercredi 30 décembre 2026, lors des festivités de fin d’année.</p>
            </div>
          </div>
        </Transition>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import GameIcon from '../components/GameIcon.vue'
import PoolTable from '../components/PoolTable.vue'
import MatchCard from '../components/MatchCard.vue'
import BracketView from '../components/BracketView.vue'
import ConvergentBracket from '../components/ConvergentBracket.vue'
import { api } from '../api'
import { initials, formatDateTime } from '../utils'

const route = useRoute()
const data = ref(null)
const loading = ref(true)
const error = ref('')
const tab = ref('pools')
let timer

const realMatches = computed(() => (data.value?.matches || []).filter((m) => !m.is_bye))
// format tables : les rencontres sont les tables — le compteur les prend en compte
const allTables = computed(() => {
  const tb = data.value?.tables
  if (!tb) return []
  return [...(tb.branches?.A || []).flat(), ...(tb.branches?.B || []).flat(), tb.final, tb.third].filter(Boolean)
})
const playedCount = computed(() => data.value?.tables ? allTables.value.filter((t) => t.status === 'finished').length : realMatches.value.filter((m) => m.status === 'finished').length)
const totalCount = computed(() => data.value?.tables ? allTables.value.length : realMatches.value.length)
const poolMatches = (poolId) => realMatches.value.filter((m) => m.pool_id === poolId)
const matchGroups = computed(() => {
  const groups = new Map()
  for (const m of realMatches.value) {
    const key = m.pool_name ? `${m.phase_name} · ${m.pool_name}` : m.phase_name || 'Rencontres'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(m)
  }
  return [...groups].map(([name, matches]) => ({ name, matches }))
})

// tables convergentes aplaties en groupes de progression pour l'onglet Rencontres
const tableGroups = computed(() => {
  const tb = data.value?.tables
  if (!tb) return []
  const maxRound = Math.max(...(tb.branches?.A || []).length, ...(tb.branches?.B || []).length, 1)
  const groups = []
  const labelOf = (round) => round >= maxRound ? 'Finales de branches' : `Tour ${round}`
  for (let r = 0; r < maxRound; r++) {
    const tables = [...(tb.branches?.A?.[r] || []), ...(tb.branches?.B?.[r] || [])].filter(Boolean)
    if (tables.length) groups.push({ name: labelOf(r + 1), tables })
  }
  const central = [tb.final, tb.third].filter(Boolean)
  if (central.length) groups.push({ name: 'Finale & petite finale', tables: central })
  return groups
})

const tabs = computed(() => {
  const list = []
  if (data.value?.pools.length) list.push({ key: 'pools', label: data.value.game.format === 'league' ? 'Classement' : 'Poules' })
  if (data.value?.bracket.length || data.value?.tables || data.value?.game.format === 'pools_knockout') list.push({ key: 'bracket', label: 'Tableau final' })
  list.push({ key: 'matches', label: 'Rencontres' }, { key: 'participants', label: 'Participants' }, { key: 'rewards', label: 'Récompenses' })
  return list
})

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    data.value = await api.get(`/competitions/${route.params.slug}`)
    error.value = ''
    if (!silent) tab.value = tabs.value[0].key
  } catch (err) {
    if (!silent) error.value = err.message
  } finally {
    loading.value = false
  }
}

onMounted(() => { load(); timer = setInterval(() => load(true), 30000) })
onBeforeUnmount(() => clearInterval(timer))
watch(() => route.params.slug, (slug) => slug && load())

const EmptyState = (p) => h('div', { class: 'rounded-3xl border-2 border-dashed border-forest/15 p-10 text-center text-forest/50' }, p.text)
EmptyState.props = ['text']
</script>
