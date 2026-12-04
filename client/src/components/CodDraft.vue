<template>
  <div class="rounded-2xl border-2 border-forest/10 bg-white p-4">
    <div class="flex items-center justify-between gap-2">
      <h4 class="font-display font-extrabold">Draft Call of Duty</h4>
      <GameIcon name="target" cls="h-5 w-5 text-flame" />
    </div>

    <div v-if="loading" class="mt-3 h-16 animate-pulse rounded-xl bg-mint" />
    <template v-else-if="data && data.draft">
      <!-- Mon classement au dispatching -->
      <p v-if="data.draft.myRank" class="mt-2 text-sm">
        Ton classement au dispatching : <strong class="text-flame">#{{ data.draft.myRank }}</strong>
        <span v-if="data.draft.isHost" class="chip ml-1 bg-lime px-2 py-0.5 text-xs font-bold text-forest">Hôte de groupe</span>
      </p>

      <!-- Mon équipe une fois formée -->
      <div v-if="data.team" class="mt-3 animate-pop rounded-xl bg-lime/30 p-3">
        <p class="text-xs font-bold uppercase tracking-wide text-forest/60">Ton équipe — {{ data.team.name }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <span v-for="m in data.team.members" :key="m.id" class="chip bg-forest px-3 py-1.5 text-xs font-bold text-lime">
            {{ m.name }}<span v-if="m.role === 'host'"> ★</span>
          </span>
        </div>
      </div>

      <!-- Mon tour de choix -->
      <div v-if="data.draft.myTurn" class="mt-3 animate-pop rounded-xl border-2 border-flame bg-flame-100/60 p-3">
        <p class="font-display font-extrabold text-flame-600">À toi de choisir !</p>
        <p class="mt-1 text-xs text-forest/60">Sélectionne un coéquipier parmi les joueurs disponibles :</p>
        <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            v-for="p in data.draft.available" :key="p.id"
            class="rounded-xl border-2 border-forest/10 bg-white px-3 py-2 text-left text-sm font-semibold transition hover:border-lime hover:bg-lime/20"
            :disabled="busy" @click="pick(p)"
          >
            {{ p.name }} <span class="text-xs text-forest/40">(#{{ p.rank }})</span>
          </button>
        </div>
      </div>
      <p v-else-if="data.draft.status === 'drafting' && data.draft.currentHostName" class="mt-3 rounded-xl bg-mint p-3 text-sm">
        <span class="mr-2 inline-flex gap-1"><span v-for="i in 3" :key="i" class="h-1.5 w-1.5 animate-bounce rounded-full bg-forest/40" :style="{ animationDelay: `${i * 0.15}s` }" /></span>
        <strong>{{ data.draft.currentHostName }}</strong> est en train de choisir… (tour {{ data.draft.currentTurn + 1 }}/{{ data.draft.totalPicks }})
      </p>
      <p v-else-if="data.draft.status === 'ranking'" class="mt-3 rounded-xl bg-mint p-3 text-sm text-forest/60">
        Le classement du dispatching est en cours de saisie. La draft commencera bientôt.
      </p>

      <!-- Composition des groupes en cours -->
      <div v-if="data.draft.picks.length || data.draft.status !== 'ranking'" class="mt-4">
        <p class="text-xs font-bold uppercase tracking-wide text-forest/60">Groupes</p>
        <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div v-for="h in data.draft.hosts" :key="h.id" class="rounded-xl border border-forest/10 p-2.5 text-sm">
            <p class="font-bold">{{ h.name }} <span class="text-flame">★</span> <span class="text-xs text-forest/40">(#{{ h.rank }})</span></p>
            <ul class="mt-1 space-y-0.5 text-xs text-forest/70">
              <li v-for="pk in data.draft.picks.filter((x) => x.host_id === h.id)" :key="pk.id">+ {{ pk.picked_name }}</li>
              <li v-if="!data.draft.picks.some((x) => x.host_id === h.id)" class="italic text-forest/40">en attente de coéquipiers</li>
            </ul>
          </div>
        </div>
      </div>
    </template>
    <p v-else class="mt-3 text-sm text-forest/50">La partie de dispatching n'a pas encore été organisée. Les équipes seront formées par draft au début des compétitions.</p>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import GameIcon from './GameIcon.vue'
import { api } from '../api'
import { participantAuth, toast , uiConfirm } from '../store'

const props = defineProps({ gameId: { type: Number, required: true } })

const data = ref(null)
const loading = ref(true)
const busy = ref(false)
let timer = null

async function load() {
  try {
    data.value = await api.get(`/registration/cod/${props.gameId}`, { token: participantAuth.token })
  } catch { data.value = null } finally { loading.value = false }
}

async function pick(p) {
  if (!(await uiConfirm({ title: 'Confirmer ton choix', message: `${p.name} rejoindra ton équipe pour la compétition.`, confirmLabel: 'Choisir ce joueur' }))) return
  busy.value = true
  try {
    const res = await api.post('/registration/cod/pick', { gameId: props.gameId, participantId: p.id }, { token: participantAuth.token })
    toast(res.done ? 'Draft terminée — équipes formées !' : `${p.name} rejoint ton équipe !`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

onMounted(() => {
  load()
  timer = setInterval(load, 15000) // suivi en direct de la draft
})
onUnmounted(() => clearInterval(timer))
</script>
