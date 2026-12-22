<template>
  <div>
    <div class="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Matchs du jour</h1>
        <p class="text-sm text-forest/60">Saisie rapide des résultats, jour par jour, tous jeux confondus</p>
      </div>
      <input type="date" v-model="date" class="input w-auto" @change="load" />
    </div>

    <!-- convocations : sommer des joueurs de venir à telle heure sous peine de forfait -->
    <ConvocationPanel class="mt-5" />

    <!-- navigation rapide entre les jours de compétition -->
    <div v-if="board?.days?.length" class="mt-5 flex gap-2 overflow-x-auto pb-2 scrollbar-thin">
      <button
        v-for="d in board.days" :key="d.date"
        :class="['shrink-0 rounded-2xl px-4 py-2.5 text-xs font-bold transition', date === d.date ? 'bg-forest text-lime shadow-lg' : 'bg-white text-forest/60 hover:bg-mint']"
        @click="date = d.date; load()"
      >
        <span class="block text-[10px] uppercase tracking-wide opacity-70">{{ dayName(d.date) }}</span>
        {{ dayNum(d.date) }} déc <span class="ml-1 rounded-full bg-flame/15 px-1.5 text-[10px] text-flame-600">{{ d.total }}</span>
      </button>
    </div>

    <div v-if="board && !board.games.length" class="card mt-6 text-center">
      <p class="py-6 text-forest/50">Aucune confrontation programmée ce jour.</p>
    </div>

    <div v-else class="mt-6 space-y-6">
      <div v-for="(g, gi) in board?.games || []" :key="g.slug" v-reveal="gi * 80" class="card">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="flex items-center gap-2 font-display text-xl font-extrabold">
            <span class="grid h-9 w-9 place-items-center rounded-xl bg-forest text-lime"><GameIcon :name="iconOf(g.slug)" cls="h-4 w-4" /></span>
            {{ g.name }}
          </h2>
          <span class="chip bg-mint text-forest/60">{{ pendingCount(g) }} en attente</span>
        </div>

        <!-- matchs -->
        <div v-if="g.matches.length" class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <button v-for="m in g.matches" :key="m.id" class="text-left" @click="openMatch(g, m)">
            <div :class="['rounded-2xl border-2 bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-lg', m.status === 'finished' ? 'border-forest/15 opacity-75' : playable(m) ? 'border-lime/50' : 'border-forest/10 opacity-60']">
              <div class="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-forest/40">
                <span>{{ m.label || `Tour ${m.round}` }}</span>
                <span>{{ timeOf(m.scheduled_at) }}</span>
              </div>
              <div :class="['flex items-center justify-between gap-2 py-1 text-sm', won(m, m.participant1_id) ? 'font-extrabold text-forest' : 'font-semibold text-forest/80']">
                <span class="min-w-0 flex-1 truncate">{{ m.participant1_name || '— en attente —' }}</span>
                <span v-if="m.score1 != null" class="rounded-lg bg-forest px-1.5 text-xs font-extrabold text-lime">{{ m.score1 }}</span>
              </div>
              <div :class="['flex items-center justify-between gap-2 py-1 text-sm', won(m, m.participant2_id) ? 'font-extrabold text-forest' : 'font-semibold text-forest/80']">
                <span class="min-w-0 flex-1 truncate">{{ m.participant2_name || '— en attente —' }}</span>
                <span v-if="m.score2 != null" class="rounded-lg bg-forest px-1.5 text-xs font-extrabold text-lime">{{ m.score2 }}</span>
              </div>
              <p v-if="m.status === 'finished'" class="mt-1 text-center text-[10px] font-bold text-forest/40">TERMINÉ — cliquer pour corriger</p>
              <p v-else-if="playable(m)" class="mt-1 text-center text-[10px] font-bold text-flame">Saisir le résultat →</p>
              <p v-else class="mt-1 text-center text-[10px] font-semibold italic text-forest/35">en attente des qualifiés des tours précédents</p>
            </div>
          </button>
        </div>

        <!-- tables -->
        <div v-if="g.tables.length" class="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <button v-for="t in g.tables" :key="t.id" class="text-left" @click="editingTable = t">
            <div :class="['rounded-2xl border-2 bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-lg', t.status === 'finished' ? 'border-forest/15 opacity-75' : 'border-flame/40']">
              <div class="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-forest/40">
                <span>{{ t.label }}</span>
                <span>{{ timeOf(t.scheduled_at) }}</span>
              </div>
              <div v-for="p in t.players" :key="p.id" class="flex items-center gap-2 py-0.5 text-sm">
                <span v-if="p.rank" :class="['grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold', p.rank <= 2 ? 'bg-forest text-lime' : 'bg-forest/10 text-forest/50']">{{ p.rank }}</span>
                <span v-else class="h-5 w-5 shrink-0 rounded-full bg-forest/5" />
                <span class="min-w-0 flex-1 truncate font-semibold text-forest/80">{{ p.name }}</span>
              </div>
              <p v-if="!t.players.length" class="py-1 text-xs italic text-forest/40">qualifiés à déterminer</p>
              <p v-if="t.status === 'finished'" class="mt-1 text-center text-[10px] font-bold text-forest/40">TERMINÉ — cliquer pour corriger</p>
              <p v-else class="mt-1 text-center text-[10px] font-bold text-flame">Saisir le classement →</p>
            </div>
          </button>
        </div>
      </div>
    </div>

    <MatchEditor :match="editing" :participants="editingParticipants" :phases="[]" :pools="[]" @close="editing = null" @saved="editing = null; load()" />
    <TableRankEditor :table="editingTable" @close="editingTable = null" @saved="editingTable = null; load()" />
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import GameIcon from '../../components/GameIcon.vue'
import ConvocationPanel from '../../components/ConvocationPanel.vue'
import MatchEditor from '../../components/MatchEditor.vue'
import TableRankEditor from '../../components/TableRankEditor.vue'
import { api } from '../../api'
import { toast } from '../../store'

const board = ref(null)
const date = ref(new Date().toISOString().slice(0, 10))
const editing = ref(null)
const editingTable = ref(null)
const editingParticipants = ref([])

const playable = (m) => m.participant1_id && m.participant2_id
function openMatch(g, m) {
  editingParticipants.value = g.participants || []
  editing.value = m
}

const won = (m, id) => m.status === 'finished' && id && m.winner_id === id
const pendingCount = (g) => g.matches.filter((m) => m.status !== 'finished' && !m.is_bye).length + g.tables.filter((t) => t.status !== 'finished').length
const timeOf = (iso) => iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) : ''
const dayName = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' })
const dayNum = (iso) => Number(iso.slice(8, 10))
const icons = { babifoot: 'ball', 'call-of-duty': 'target', racing: 'car', tekken: 'gamepad', ludo: 'dice', awale: 'seeds', scrabble: 'letters', cartes: 'cards', dames: 'crown', pes: 'ball' }
const iconOf = (slug) => icons[slug] || 'trophy'

async function load() {
  try {
    board.value = await api.get(`/admin/schedule/day?date=${date.value}`)
  } catch (err) {
    toast(err.message, 'error')
  }
}

onMounted(() => {
  // démarre sur le premier jour de compétition si aujourd'hui est vide
  load().then(() => {
    if (board.value && !board.value.games.length && board.value.days.length && !board.value.days.some((d) => d.date === date.value)) {
      date.value = board.value.days[0].date
      load()
    }
  })
})
</script>
