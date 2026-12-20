<template>
  <div>
    <div class="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Tirages & tableaux</h1>
        <p class="text-sm text-forest/60">Tirage au sort, poules, ajustements, validation et publication</p>
      </div>
      <select :value="gameId" class="input lg:w-72" @change="$router.push(`/admin/tirages/${$event.target.value}`)">
        <option value="" disabled>Choisir une discipline</option>
        <option v-for="g in games" :key="g.id" :value="String(g.id)">{{ g.name }} ({{ g.participant_count }})</option>
      </select>
    </div>

    <div v-if="!gameId" class="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <RouterLink v-for="g in games" :key="g.id" :to="`/admin/tirages/${g.id}`" class="card card-hover p-5">
        <div class="flex items-center justify-between">
          <span class="grid h-11 w-11 place-items-center rounded-2xl bg-forest text-lime"><GameIcon :name="g.icon" cls="h-5 w-5" /></span>
          <StatusBadge :status="g.draw_status" kind="draw" />
        </div>
        <p class="mt-4 font-display text-lg font-extrabold">{{ g.name }}</p>
        <p class="text-xs text-forest/50">{{ g.participant_count }} inscrits · {{ formats[g.format] }}</p>
      </RouterLink>
    </div>

    <div v-else-if="board" class="mt-8 space-y-6">
      <div class="card">
        <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div class="flex items-center gap-4">
            <span class="grid h-14 w-14 place-items-center rounded-2xl bg-forest text-lime"><GameIcon :name="game.icon" /></span>
            <div>
              <h2 class="font-display text-2xl font-extrabold">{{ game.name }}</h2>
              <p class="text-sm text-forest/60">{{ game.format_label }} · {{ board.participants.length }} inscrits</p>
            </div>
          </div>
          <StatusBadge :status="game.draw_status" kind="draw" class="self-start px-4 py-2 text-sm md:self-auto" />
        </div>

        <ol class="mt-6 grid gap-2 sm:grid-cols-5">
          <li v-for="(s, i) in workflow" :key="s" :class="['rounded-2xl px-3 py-3 text-center text-xs font-bold transition', i <= stepIndex ? 'bg-forest text-lime' : 'bg-mint text-forest/50']">
            <span class="block font-display text-lg">{{ i + 1 }}</span>{{ s }}
          </li>
        </ol>

        <div class="mt-6 flex flex-wrap items-end gap-3">
          <div v-if="['pools_knockout', 'custom'].includes(game.format)">
            <label class="label">Nombre de poules</label>
            <input v-model.number="poolCount" type="number" min="1" max="32" class="input w-32" :disabled="game.draw_status !== 'none' && game.draw_status !== 'draft'" />
          </div>
          <button v-if="['none', 'draft'].includes(game.draw_status)" class="btn-flame" :disabled="busy || board.participants.length < 2" @click="draw">
            {{ game.draw_status === 'none' ? 'Effectuer le tirage au sort' : 'Refaire le tirage' }}
          </button>
          <button v-if="game.draw_status === 'draft' && board.pools.length && game.format !== 'custom'" class="btn-ghost" :disabled="busy" @click="action('post', 'draw/regenerate', 'Rencontres régénérées')">Régénérer les rencontres</button>
          <button v-if="game.draw_status === 'draft'" class="btn-primary" :disabled="busy" @click="setStatus('validated')">Valider le tirage</button>
          <button v-if="game.draw_status === 'validated'" class="btn-ghost" :disabled="busy" @click="setStatus('draft')">Repasser en brouillon</button>
          <button v-if="game.draw_status === 'validated'" class="btn-primary" :disabled="busy" @click="setStatus('published')">Publier officiellement</button>
          <button v-if="game.draw_status === 'published'" class="btn-ghost" :disabled="busy" @click="setStatus('validated')">Dépublier</button>
          <button v-if="['validated', 'published'].includes(game.draw_status)" class="btn-dark" :disabled="busy" @click="autoSchedule" title="Attribuer automatiquement des dates aux confrontations non programmées (jours ouvrés, créneaux configurés)">Programmer les matchs</button>
          <button v-if="canGenerateKnockout" class="btn-dark" :disabled="busy" @click="knockout">{{ board.bracket.length ? 'Regénérer la phase finale' : 'Générer la phase finale' }}</button>
          <button v-if="game.draw_status !== 'none'" class="btn-danger ml-auto" :disabled="busy" @click="resetDraw">Réinitialiser</button>
        </div>
        <p v-if="board.participants.length < 2" class="mt-3 text-sm text-flame">Au moins 2 inscrits sont nécessaires pour effectuer un tirage.</p>
      </div>

      <div v-if="game.draw_status === 'none'" class="card">
        <h3 class="font-display text-lg font-extrabold">Vérification de la liste avant tirage</h3>
        <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="p in board.participants" :key="p.id" class="flex items-center gap-3 rounded-2xl bg-mint px-3 py-2 text-sm">
            <span class="grid h-8 w-8 place-items-center rounded-full bg-white text-xs font-extrabold">{{ initials(`${p.first_name} ${p.last_name}`) }}</span>
            <span class="min-w-0"><span class="block truncate font-semibold">{{ p.first_name }} {{ p.last_name }}</span><span class="block truncate text-xs text-forest/50">{{ p.email }}</span></span>
          </div>
        </div>
      </div>

      <!-- Dispatching & draft Call of Duty -->
      <CodAdmin v-if="game.game_mode === 'teams'" :game-id="game.id" @changed="loadBoard" />

      <!-- Preuve d'équité du tirage -->
      <div v-if="proof" class="card border-2 border-lime/50">
        <h3 class="flex items-center gap-2 font-display text-lg font-extrabold">
          <svg class="h-5 w-5 text-forest" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>
          Preuve d'équité du tirage
        </h3>
        <div class="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div class="rounded-xl bg-mint p-3">
            <p class="text-xs font-bold uppercase tracking-wide text-forest/50">Graine aléatoire</p>
            <p class="mt-1 font-mono font-bold">{{ proof.seed }}</p>
          </div>
          <div class="rounded-xl bg-mint p-3">
            <p class="text-xs font-bold uppercase tracking-wide text-forest/50">Rejeu vérifiable</p>
            <p class="mt-1 font-bold" :class="proof.valid ? 'text-forest' : 'text-flame'">{{ proof.valid ? 'Tirage intègre — le rejeu reproduit exactement le même ordre' : 'Incohérence détectée !' }}</p>
          </div>
        </div>
        <p v-if="proof.ejected?.length" class="mt-3 rounded-xl bg-flame-100/70 p-3 text-sm">
          <strong>{{ proof.ejected.length }} non retenu(s)</strong> — derniers inscrits au-delà de la capacité du format ({{ proof.retained_order?.length }} retenus).
        </p>
        <p class="mt-2 text-xs text-forest/50">Algorithme : {{ proof.algorithm }}. Tout participant peut vérifier que le tirage n'a pas été modifié après coup.</p>
      </div>

      <div v-if="board.pools.length" class="space-y-4">
        <h3 class="font-display text-xl font-extrabold">{{ game.format === 'league' ? 'Championnat' : 'Poules' }}</h3>
        <div class="grid gap-4 xl:grid-cols-2">
          <div v-for="(pool, pi) in board.pools" :key="pool.id" class="animate-pop" :style="{ animationDelay: `${pi * 120}ms` }">
            <PoolTable :pool="pool" :show-qualified="game.format === 'pools_knockout'" />
            <div v-if="game.draw_status === 'draft' && board.pools.length > 1" class="mt-2 space-y-1 rounded-2xl bg-white p-3">
              <p class="text-xs font-bold uppercase tracking-wider text-forest/50">Ajustement manuel</p>
              <div v-for="row in pool.standings" :key="row.participant_id" class="flex items-center justify-between gap-2 text-sm">
                <span>{{ row.name }}</span>
                <select class="rounded-xl border border-forest/10 px-2 py-1 text-xs" :value="pool.id" @change="move(row.participant_id, $event.target.value)">
                  <option v-for="p in board.pools" :key="p.id" :value="p.id">{{ p.name }}</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- format tables convergentes (ludo, 8 américain) : cliquez une table pour saisir le classement -->
      <div v-if="board.tables" class="card">
        <h3 class="mb-5 font-display text-xl font-extrabold">Tables convergentes <span class="text-sm font-semibold text-forest/50">(cliquez sur une table pour saisir le classement — les 2 premiers avancent)</span></h3>
        <ConvergentBracket :tables="board.tables" clickable @select-table="editingTable = $event" />
      </div>

      <div v-else-if="board.bracket.length" class="card">
        <h3 class="mb-5 font-display text-xl font-extrabold">Tableau convergent <span class="text-sm font-semibold text-forest/50">(cliquez sur une rencontre pour la modifier)</span></h3>
        <ConvergentBracket v-if="game.format === 'branches'" :matches="board.matches" clickable @select="editing = $event" />
        <BracketView v-else :phases="board.bracket" clickable @select="editing = $event" />
      </div>

      <div v-if="otherMatches.length" class="card">
        <div class="mb-4 flex items-center justify-between">
          <h3 class="font-display text-xl font-extrabold">Confrontations ({{ otherMatches.length }})</h3>
          <RouterLink :to="`/admin/rencontres?gameId=${game.id}`" class="text-xs font-bold text-flame">Programmer en masse →</RouterLink>
        </div>
        <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <button v-for="m in otherMatches" :key="m.id" class="text-left" @click="editing = m"><MatchCard :match="m" /></button>
        </div>
      </div>
    </div>

    <Transition enter-from-class="opacity-0" enter-active-class="transition duration-300" leave-to-class="opacity-0" leave-active-class="transition duration-500">
      <div v-if="shuffling" class="fixed inset-0 z-[90] grid place-items-center bg-forest/95 p-6 text-center text-white">
        <div>
          <div class="mx-auto grid h-24 w-24 animate-spin place-items-center rounded-3xl bg-lime text-forest" style="animation-duration: 1.2s"><GameIcon name="dice" cls="h-12 w-12" /></div>
          <p class="mt-8 text-xs font-bold uppercase tracking-[.3em] text-lime">Tirage au sort en cours</p>
          <p class="mt-3 h-12 font-display text-4xl font-extrabold">{{ shuffleName }}</p>
        </div>
      </div>
    </Transition>

    <MatchEditor :match="editing" :participants="board?.participants || []" :phases="board?.phases || []" :pools="board?.pools || []" @close="editing = null" @saved="afterSave" />
    <TableRankEditor :table="editingTable" @close="editingTable = null" @saved="editingTable = null; loadBoard()" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import GameIcon from '../../components/GameIcon.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import PoolTable from '../../components/PoolTable.vue'
import BracketView from '../../components/BracketView.vue'
import ConvergentBracket from '../../components/ConvergentBracket.vue'
import TableRankEditor from '../../components/TableRankEditor.vue'
import MatchCard from '../../components/MatchCard.vue'
import MatchEditor from '../../components/MatchEditor.vue'
import CodAdmin from '../../components/CodAdmin.vue'
import { api } from '../../api'
import { loadOverview, toast , uiConfirm } from '../../store'
import { initials } from '../../utils'

const route = useRoute()
const games = ref([])
const formats = ref({})
const board = ref(null)
const proof = ref(null)
const busy = ref(false)
const poolCount = ref(2)
const editing = ref(null)
const editingTable = ref(null)
const shuffling = ref(false)
const shuffleName = ref('')

const gameId = computed(() => route.params.id || '')
const game = computed(() => board.value?.game)
const workflow = ['Vérification', 'Tirage', 'Ajustements', 'Validation', 'Publication']
const stepIndex = computed(() => ({ none: 0, draft: 2, validated: 3, published: 4 })[game.value?.draw_status] ?? 0)
const otherMatches = computed(() => (board.value?.matches || []).filter((m) => !m.is_bye && m.phase_kind !== 'knockout'))
const canGenerateKnockout = computed(() => ['pools_knockout', 'custom'].includes(game.value?.format) && game.value?.draw_status !== 'none' && board.value?.pools.length)

async function loadGames() {
  const res = await api.get('/admin/games')
  games.value = res.games
  formats.value = res.formats
}

async function loadBoard() {
  if (!gameId.value) { board.value = null; proof.value = null; return }
  board.value = await api.get(`/admin/games/${gameId.value}/board`)
  poolCount.value = board.value.game.pool_count
  proof.value = null
  if (board.value.game.draw_status !== 'none' && board.value.game.format === 'branches') {
    try { proof.value = await api.get(`/admin/games/${gameId.value}/draw/proof`) } catch { /* pas encore de tirage */ }
  }
}

onMounted(() => { loadGames(); loadBoard() })
watch(gameId, loadBoard)

async function action(method, path, message, body = {}) {
  busy.value = true
  try {
    await api[method](`/admin/games/${gameId.value}/${path}`, body)
    toast(message)
    await Promise.all([loadBoard(), loadGames()])
    loadOverview(true)
    return true
  } catch (err) {
    toast(err.message, 'error')
    return false
  } finally {
    busy.value = false
  }
}

async function draw() {
  if (game.value.draw_status === 'draft' && !(await uiConfirm({ title: 'Refaire le tirage ?', message: 'Les poules et rencontres actuelles seront remplacées.', confirmLabel: 'Refaire le tirage', danger: true }))) return
  shuffling.value = true
  const names = board.value.participants.map((p) => `${p.first_name} ${p.last_name}`)
  const timer = setInterval(() => { shuffleName.value = names[Math.floor(Math.random() * names.length)] }, 90)
  const [ok] = await Promise.all([action('post', 'draw', 'Tirage au sort effectué', { poolCount: poolCount.value }), new Promise((r) => setTimeout(r, 1800))])
  clearInterval(timer)
  shuffling.value = false
  return ok
}

async function setStatus(status) {
  const labels = { validated: 'Tirage validé', published: 'Tirage publié : visible par tous', draft: 'Tirage repassé en brouillon' }
  if (status === 'published' && !(await uiConfirm({ title: 'Publier officiellement ?', message: 'Les poules et confrontations seront visibles publiquement et les participants seront notifiés par e-mail.', confirmLabel: 'Publier' }))) return
  return action('post', 'draw/status', labels[status], { status })
}

const move = (participantId, toPoolId) => action('post', 'draw/move', 'Participant déplacé', { participantId, toPoolId })

async function autoSchedule() {
  busy.value = true
  try {
    const res = await api.post(`/admin/games/${gameId.value}/schedule/auto`, {})
    toast(res.count ? `${res.count} confrontation(s) programmée(s) automatiquement` : 'Toutes les confrontations sont déjà programmées')
    await loadBoard()
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busy.value = false
  }
}

async function knockout() {
  let ok = await action('post', 'knockout', 'Phase finale générée')
  if (!ok && (await uiConfirm({ title: 'Rencontres inachevées', message: 'Certaines rencontres de poule ne sont pas terminées. Générer quand même la phase finale avec le classement actuel ?', confirmLabel: 'Générer quand même' }))) {
    ok = await action('post', 'knockout', 'Phase finale générée', { force: true })
  }
}

async function resetDraw() {
  if (!(await uiConfirm({ title: 'Réinitialiser le tirage ?', message: 'Poules, rencontres et résultats de cette discipline seront définitivement supprimés.', confirmLabel: 'Tout réinitialiser', danger: true }))) return
  await action('del', 'draw', 'Tirage réinitialisé')
}

async function afterSave() {
  await loadBoard()
  if (editing.value) editing.value = board.value.matches.find((m) => m.id === editing.value.id) || null
}
</script>
