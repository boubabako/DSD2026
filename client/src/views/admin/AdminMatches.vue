<template>
  <div>
    <div class="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Calendrier & résultats</h1>
        <p class="text-sm text-forest/60">Programmez les rencontres, mettez à jour les statuts et saisissez les scores</p>
      </div>
      <button class="btn-primary" :disabled="!filters.gameId" :title="!filters.gameId ? 'Choisissez d’abord une discipline' : ''" @click="openCreate">+ Nouvelle rencontre</button>
    </div>

    <div class="mt-6 grid gap-3 sm:grid-cols-3">
      <select v-model="filters.gameId" class="input">
        <option value="">Toutes les disciplines</option>
        <option v-for="g in games" :key="g.id" :value="String(g.id)">{{ g.name }}</option>
      </select>
      <select v-model="filters.status" class="input">
        <option value="">Tous les statuts</option>
        <option v-for="(s, k) in STATUS" :key="k" :value="k">{{ s.label }}</option>
      </select>
      <label class="input flex cursor-pointer items-center gap-2"><input v-model="onlyUnscheduled" type="checkbox" class="h-4 w-4 accent-[#003B20]" /> Sans date uniquement</label>
    </div>

    <div class="card mt-6 overflow-hidden p-0">
      <div class="overflow-x-auto scrollbar-thin">
        <table class="table-x min-w-[900px]">
          <thead><tr><th>Discipline</th><th>Phase</th><th>Rencontre</th><th>Score</th><th>Date</th><th>Statut</th><th /></tr></thead>
          <tbody>
            <tr v-for="m in visible" :key="m.id" class="cursor-pointer" @click="edit(m)">
              <td class="font-semibold">{{ m.game_name }}</td>
              <td class="text-xs text-forest/60">{{ m.phase_name }}<template v-if="m.pool_name"> · {{ m.pool_name }}</template></td>
              <td>
                <span :class="m.winner_id === m.participant1_id && m.status === 'finished' ? 'font-extrabold' : ''">{{ m.participant1_name || 'À déterminer' }}</span>
                <span class="mx-2 text-flame">vs</span>
                <span :class="m.winner_id === m.participant2_id && m.status === 'finished' ? 'font-extrabold' : ''">{{ m.participant2_name || 'À déterminer' }}</span>
              </td>
              <td class="font-display font-extrabold tabular-nums">{{ m.score1 != null ? `${m.score1} - ${m.score2}` : '–' }}</td>
              <td class="whitespace-nowrap text-xs">{{ m.scheduled_at ? formatDateTime(m.scheduled_at) : 'Non programmée' }}<p v-if="m.location" class="text-forest/50">{{ m.location }}</p></td>
              <td><StatusBadge :status="m.status" /></td>
              <td class="text-right"><span class="text-xs font-bold text-flame">Modifier →</span></td>
            </tr>
            <tr v-if="!visible.length"><td colspan="7" class="py-10 text-center text-forest/50">Aucune rencontre. Effectuez d’abord un tirage au sort dans « Tirages & tableaux ».</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <MatchEditor :match="editing" :participants="board?.participants || []" :phases="board?.phases || []" :pools="board?.pools || []" @close="editing = null" @saved="afterSave" />

    <AdminModal :open="!!createForm" title="Nouvelle rencontre" @close="createForm = null">
      <form v-if="createForm && board" class="grid gap-4 sm:grid-cols-2" @submit.prevent="create">
        <div>
          <label class="label">Phase</label>
          <select v-model="createForm.phase_id" class="input">
            <option :value="null">—</option>
            <option v-for="p in board.phases" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div>
          <label class="label">Poule</label>
          <select v-model="createForm.pool_id" class="input">
            <option :value="null">—</option>
            <option v-for="p in board.pools" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div v-for="slot in [1, 2]" :key="slot">
          <label class="label">Adversaire {{ slot }}</label>
          <select v-model="createForm[`participant${slot}_id`]" class="input">
            <option :value="null">À déterminer</option>
            <option v-for="p in board.participants" :key="p.id" :value="p.id">{{ p.first_name }} {{ p.last_name }}</option>
          </select>
        </div>
        <div><label class="label">Date et heure</label><input v-model="createForm.scheduled_at" type="datetime-local" class="input" /></div>
        <div><label class="label">Lieu</label><input v-model="createForm.location" class="input" /></div>
        <div class="sm:col-span-2">
          <label class="label">Nouvelle phase personnalisée (facultatif)</label>
          <div class="flex gap-2"><input v-model="newPhase" class="input" placeholder="Ex. Match pour la 3e place" /><button type="button" class="btn-ghost btn-sm" @click="addPhase">Créer</button></div>
        </div>
        <div class="flex justify-end gap-2 sm:col-span-2">
          <button type="button" class="btn-ghost" @click="createForm = null">Annuler</button>
          <button class="btn-primary">Créer la rencontre</button>
        </div>
      </form>
    </AdminModal>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AdminModal from '../../components/AdminModal.vue'
import MatchEditor from '../../components/MatchEditor.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { api } from '../../api'
import { toast } from '../../store'
import { STATUS, formatDateTime, fromLocalInput } from '../../utils'

const route = useRoute()
const router = useRouter()
const games = ref([])
const matches = ref([])
const board = ref(null)
const editing = ref(null)
const createForm = ref(null)
const newPhase = ref('')
const onlyUnscheduled = ref(false)
const filters = reactive({ gameId: route.query.gameId || '', status: '' })

const visible = computed(() => matches.value.filter((m) => !onlyUnscheduled.value || !m.scheduled_at))

async function load() {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  matches.value = await api.get(`/admin/matches?${qs}`)
}
const loadBoard = async (id) => { board.value = await api.get(`/admin/games/${id}/board`) }

onMounted(async () => {
  games.value = (await api.get('/admin/games')).games
  load()
})
watch(filters, () => { router.replace({ query: filters.gameId ? { gameId: filters.gameId } : {} }); load() })

async function edit(m) {
  if (board.value?.game.id !== m.game_id) await loadBoard(m.game_id)
  editing.value = m
}

async function afterSave() {
  await load()
  if (editing.value) editing.value = matches.value.find((m) => m.id === editing.value.id) || null
}

async function openCreate() {
  await loadBoard(filters.gameId)
  createForm.value = { phase_id: board.value.phases[0]?.id || null, pool_id: null, participant1_id: null, participant2_id: null, scheduled_at: '', location: '' }
}

async function addPhase() {
  if (!newPhase.value.trim()) return
  const phase = await api.post(`/admin/games/${filters.gameId}/phases`, { name: newPhase.value })
  await loadBoard(filters.gameId)
  createForm.value.phase_id = phase.id
  newPhase.value = ''
  toast('Phase créée')
}

async function create() {
  try {
    await api.post('/admin/matches', { ...createForm.value, game_id: Number(filters.gameId), scheduled_at: fromLocalInput(createForm.value.scheduled_at) })
    toast('Rencontre créée')
    createForm.value = null
    load()
  } catch (err) { toast(err.message, 'error') }
}
</script>
