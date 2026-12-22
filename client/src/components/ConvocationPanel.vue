<template>
  <div class="card border-2 border-flame/40">
    <div class="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
      <div>
        <h2 class="font-display text-xl font-extrabold">📣 Convocations — venir jouer ou forfait</h2>
        <p class="mt-1 text-sm text-forest/60">
          Sélectionnez un jeu et un nombre de personnes : ils reçoivent une convocation par e-mail (à valider dans l'onglet E-mails)
          <strong>avec avertissement de forfait</strong>, plus une notification dans l'application.
        </p>
      </div>
    </div>

    <div class="mt-4 grid gap-3 sm:grid-cols-[1fr_130px_130px]">
      <div>
        <label class="label">Jeu</label>
        <select v-model="gameId" class="input" @change="loadCandidates">
          <option value="" disabled>Choisir un jeu…</option>
          <option v-for="g in games" :key="g.id" :value="g.id">{{ g.name }}</option>
        </select>
      </div>
      <div>
        <label class="label">Nb de personnes</label>
        <input v-model.number="count" type="number" min="1" max="100" class="input" @input="autoSelect" />
      </div>
      <div>
        <label class="label">Heure exigée</label>
        <input v-model.trim="time" class="input" placeholder="14h00" />
      </div>
    </div>
    <div class="mt-3">
      <label class="label">Message complémentaire (optionnel)</label>
      <input v-model.trim="message" class="input" placeholder="Ex : rendez-vous à l'espace jeux, apportez votre badge…" maxlength="300" />
    </div>

    <!-- liste des candidats avec sélection automatique des N premiers -->
    <div v-if="loadingList" class="mt-4 text-sm text-forest/50">Chargement des participants…</div>
    <div v-else-if="candidates.length" class="mt-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-extrabold">
          {{ selected.size }} sélectionné(s) / {{ candidates.length }} joueurs actifs
          <span class="ml-1 text-xs font-semibold text-forest/40">(triés par prochaine rencontre programmée)</span>
        </p>
        <div class="flex gap-2 text-xs">
          <button class="font-bold text-forest underline" @click="selectAll">Tous</button>
          <button class="font-bold text-flame underline" @click="selected = new Set()">Aucun</button>
        </div>
      </div>
      <div class="mt-2 grid max-h-64 gap-1 overflow-y-auto scrollbar-thin sm:grid-cols-2 lg:grid-cols-3">
        <label v-for="c in candidates" :key="c.id" :class="['flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition', selected.has(c.id) ? 'border-lime bg-lime/20 font-semibold' : 'border-forest/10 bg-white']">
          <input type="checkbox" class="h-4 w-4 accent-[#003B20]" :checked="selected.has(c.id)" @change="toggle(c.id)" />
          <span class="min-w-0 flex-1 truncate">{{ c.name }}</span>
          <span v-if="c.nextAt" class="shrink-0 rounded-full bg-mint px-1.5 py-0.5 text-[9px] font-bold text-forest/50">{{ fmtTime(c.nextAt) }}</span>
          <span v-else class="shrink-0 text-[9px] italic text-forest/30">sans prog.</span>
        </label>
      </div>
    </div>
    <p v-else-if="gameId" class="mt-4 text-sm italic text-forest/40">Aucun joueur actif pour ce jeu.</p>

    <div class="mt-4 flex flex-wrap items-center gap-3">
      <button class="btn-flame" :disabled="busy || !selected.size || !time" @click="send">
        {{ busy ? 'Envoi…' : `Convoquer ${selected.size} personne(s) à ${time || '…'}` }}
      </button>
      <p class="text-xs text-forest/40">⚠️ Les e-mails attendront votre validation dans l'onglet E-mails — pensez à y passer ensuite.</p>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api'
import { toast, uiConfirm } from '../store'

const games = ref([])
const gameId = ref('')
const count = ref(4)
const time = ref('')
const message = ref('')
const candidates = ref([])
const selected = ref(new Set())
const loadingList = ref(false)
const busy = ref(false)

function fmtTime(iso) {
  const d = new Date(iso)
  return d.toLocaleDateString('fr-FR', { weekday: 'short' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}
function toggle(id) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
function selectAll() {
  selected.value = new Set(candidates.value.map((c) => c.id))
}
// sélection automatique des N premiers (les plus urgents : prochaine rencontre d'abord)
function autoSelect() {
  selected.value = new Set(candidates.value.slice(0, Math.max(0, count.value)).map((c) => c.id))
}
async function loadCandidates() {
  if (!gameId.value) return
  loadingList.value = true
  try {
    const res = await api.get(`/admin/convocations/candidates?gameId=${gameId.value}`)
    candidates.value = res.candidates
    autoSelect()
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    loadingList.value = false
  }
}
async function send() {
  const names = candidates.value.filter((c) => selected.value.has(c.id)).slice(0, 5).map((c) => c.name).join(', ')
  if (!(await uiConfirm({
    title: `Convoquer ${selected.value.size} personne(s) à ${time.value} ?`,
    message: `Les e-mails « présence exigée — absent = forfait » seront mis en file de validation pour : ${names}${selected.value.size > 5 ? '…' : ''}. Une notification apparaît aussi dans l'application.`,
    confirmLabel: 'Convoquer'
  }))) return
  busy.value = true
  try {
    const res = await api.post('/admin/convocations', {
      gameId: gameId.value,
      participantIds: [...selected.value],
      time: time.value,
      message: message.value
    })
    toast(`${res.count} convocation(s) créées — validez-les dans l'onglet E-mails !`)
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try {
    const res = await api.get('/admin/games')
    games.value = (res.games || res || []).filter((g) => g.active !== false)
  } catch { games.value = [] }
})
</script>
