<template>
  <div class="card">
    <div class="flex items-center justify-between">
      <h3 class="font-display text-xl font-extrabold">Dispatching & draft Call of Duty</h3>
      <GameIcon name="target" cls="h-6 w-6 text-flame" />
    </div>

    <div v-if="loading" class="mt-4 h-24 animate-pulse rounded-2xl bg-mint" />
    <template v-else-if="data">
      <!-- Pas encore de classement -->
      <div v-if="!data.draft">
        <p class="mt-2 text-sm text-forest/60">
          Après la partie de dispatching, cliquez sur les joueurs <strong>dans l'ordre d'arrivée</strong> (le 1er cliqué = 1er du classement).
          {{ data.suggestion ? `Configuration suggérée : ${data.suggestion.hosts} hôtes, équipes de ~${Math.round(data.suggestion.size * 10) / 10}.` : '' }}
        </p>
        <div v-if="data.registered.length < 6" class="mt-3 rounded-xl bg-flame-100 p-3 text-sm font-semibold text-flame-600">
          Au moins 6 inscrits sont nécessaires (actuellement {{ data.registered.length }}).
        </div>
        <template v-else>
          <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <button
              v-for="p in data.registered" :key="p.id"
              :class="['flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold transition', rankOf(p.id) ? 'border-forest bg-forest text-white' : 'border-forest/10 bg-mint hover:border-lime']"
              @click="toggleRank(p.id)"
            >
              <span :class="['grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-extrabold', rankOf(p.id) ? 'bg-lime text-forest' : 'bg-white text-forest/40']">
                {{ rankOf(p.id) || '·' }}
              </span>
              {{ p.name }}
            </button>
          </div>
          <div class="mt-4 flex flex-wrap items-center gap-3">
            <label class="text-sm font-semibold">Hôtes : <input v-model.number="hostsCount" type="number" min="2" max="20" class="input ml-1 inline-block w-20" :placeholder="String(data.suggestion?.hosts || '')" /></label>
            <button class="btn-primary" :disabled="!ranking.length || busy" @click="submitRanking">
              {{ busy ? 'Enregistrement…' : `Valider le classement (${ranking.length}/${data.registered.length} classés)` }}
            </button>
            <button v-if="ranking.length" class="btn-ghost btn-sm" @click="ranking = []">Réinitialiser</button>
          </div>
          <p class="mt-2 text-xs text-forest/50">Les non-classés seront ajoutés à la fin du classement. Les {{ hostsCount || data.suggestion?.hosts }} premiers seront hôtes.</p>
        </template>
      </div>

      <!-- Classement saisi / draft en cours ou terminée -->
      <template v-else>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <span class="chip bg-forest px-3 py-1 text-xs font-bold text-lime">
            {{ data.draft.status === 'ranking' ? 'Classement saisi' : data.draft.status === 'drafting' ? `Draft en cours — tour ${data.draft.current_turn + 1}/${data.draft.totalPicks}` : 'Draft terminée' }}
          </span>
          <span class="chip bg-mint px-3 py-1 text-xs">{{ data.draft.hosts.length }} hôtes · {{ data.draft.ranking.length }} joueurs</span>
          <button v-if="data.draft.status === 'ranking'" class="btn-flame btn-sm" :disabled="busy" @click="start">Lancer la draft</button>
          <button class="btn-danger btn-sm ml-auto" :disabled="busy" @click="reset">Tout réinitialiser</button>
        </div>

        <div v-if="data.draft.status === 'drafting' && data.draft.currentHostName" class="mt-3 animate-pop rounded-xl border-2 border-flame bg-flame-100/60 p-3 text-sm">
          <strong>{{ data.draft.currentHostName }}</strong> doit choisir (notifié par e-mail). En cas d'absence, choisissez à sa place :
          <div class="mt-2 flex flex-wrap gap-2">
            <button v-for="p in data.draft.available" :key="p.id" class="rounded-lg border border-forest/10 bg-white px-2 py-1 text-xs font-semibold hover:border-lime" :disabled="busy" @click="pickFor(p)">
              {{ p.name }}
            </button>
          </div>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div v-for="h in data.draft.hosts" :key="h.id" class="rounded-xl border border-forest/10 p-3 text-sm">
            <p class="font-bold">{{ h.name }} <span class="text-flame">★</span> <span class="text-xs text-forest/40">#{{ h.rank }} au dispatching</span></p>
            <ul class="mt-1 space-y-0.5 text-xs text-forest/70">
              <li v-for="pk in data.draft.picks.filter((x) => x.host_id === h.id)" :key="pk.id">+ {{ pk.picked_name }}</li>
              <li v-if="!data.draft.picks.some((x) => x.host_id === h.id)" class="italic text-forest/40">en attente</li>
            </ul>
          </div>
        </div>

        <details class="mt-3 text-xs text-forest/60">
          <summary class="cursor-pointer font-bold">Classement complet du dispatching</summary>
          <ol class="mt-1 list-decimal pl-5">
            <li v-for="r in data.draft.ranking" :key="r.id">{{ r.name }}{{ data.draft.hosts.some((h) => h.id === r.id) ? ' ★ hôte' : '' }}</li>
          </ol>
        </details>
      </template>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import GameIcon from './GameIcon.vue'
import { api } from '../api'
import { toast , uiConfirm } from '../store'

const props = defineProps({ gameId: { type: Number, required: true } })
const emit = defineEmits(['changed'])

const data = ref(null)
const loading = ref(true)
const busy = ref(false)
const ranking = ref([])
const hostsCount = ref(null)

const rankOf = (id) => {
  const i = ranking.value.indexOf(id)
  return i >= 0 ? i + 1 : null
}
function toggleRank(id) {
  const i = ranking.value.indexOf(id)
  if (i >= 0) ranking.value.splice(i, 1)
  else ranking.value.push(id)
}

async function load() {
  try {
    data.value = await api.get(`/admin/games/${props.gameId}/cod`)
  } catch (err) { toast(err.message, 'error') } finally { loading.value = false }
}

async function submitRanking() {
  busy.value = true
  try {
    const res = await api.post(`/admin/games/${props.gameId}/cod/ranking`, { ranking: ranking.value, hostsCount: hostsCount.value || undefined })
    toast(`Classement enregistré : ${res.hosts} hôtes, équipes de ${res.team_size}`)
    await load()
    emit('changed')
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function start() {
  busy.value = true
  try {
    await api.post(`/admin/games/${props.gameId}/cod/start`, {})
    toast('Draft lancée — le premier hôte a été notifié par e-mail')
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function pickFor(p) {
  busy.value = true
  try {
    await api.post(`/admin/games/${props.gameId}/cod/pick`, { hostId: data.value.draft.currentHost, pickedId: p.id })
    toast(`${p.name} attribué`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function reset() {
  if (!(await uiConfirm({ title: 'Réinitialiser la draft ?', message: 'Le classement du dispatching, tous les choix effectués et les équipes formées seront supprimés.', confirmLabel: 'Tout réinitialiser', danger: true }))) return
  busy.value = true
  try {
    await api.del(`/admin/games/${props.gameId}/cod`)
    ranking.value = []
    toast('Draft réinitialisée')
    await load()
    emit('changed')
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

onMounted(load)
</script>
