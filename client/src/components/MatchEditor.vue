<template>
  <AdminModal :open="!!match" :title="title" wide @close="$emit('close')">
    <div v-if="match" class="grid gap-6 lg:grid-cols-2">
      <form class="space-y-4" @submit.prevent="saveSchedule">
        <h3 class="font-display font-extrabold">Programmation</h3>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="label">Adversaire 1</label>
            <select v-model="f.participant1_id" class="input" :disabled="locked">
              <option :value="null">À déterminer</option>
              <option v-for="p in participants" :key="p.id" :value="p.id">{{ p.first_name }} {{ p.last_name }}</option>
            </select>
          </div>
          <div>
            <label class="label">Adversaire 2</label>
            <select v-model="f.participant2_id" class="input" :disabled="locked">
              <option :value="null">À déterminer</option>
              <option v-for="p in participants" :key="p.id" :value="p.id">{{ p.first_name }} {{ p.last_name }}</option>
            </select>
          </div>
          <div v-if="phases.length">
            <label class="label">Phase</label>
            <select v-model="f.phase_id" class="input">
              <option v-for="p in phases" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </div>
          <div v-if="pools.length">
            <label class="label">Poule</label>
            <select v-model="f.pool_id" class="input">
              <option :value="null">—</option>
              <option v-for="p in pools" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </div>
          <div><label class="label">Date et heure</label><input v-model="f.scheduled_at" type="datetime-local" class="input" /></div>
          <div><label class="label">Lieu / console</label><input v-model="f.location" class="input" placeholder="Salle de réunion, PS5 n°1…" /></div>
          <div class="sm:col-span-2">
            <label class="label">Statut</label>
            <div class="flex flex-wrap gap-2">
              <button v-for="(s, key) in STATUS" :key="key" type="button" :class="['chip border-2 px-3 py-2 transition', f.status === key ? 'border-forest bg-forest text-lime' : 'border-forest/10 bg-white']" @click="f.status = key">{{ s.label }}</button>
            </div>
            <p v-if="f.status === 'finished' && match.status !== 'finished'" class="mt-2 text-xs text-flame">Pour terminer la rencontre, saisissez le résultat ci-contre.</p>
          </div>
        </div>
        <button class="btn-dark w-full" :disabled="busy">Enregistrer la programmation</button>
      </form>

      <form class="space-y-4 rounded-3xl bg-mint p-5" @submit.prevent="saveResult">
        <h3 class="font-display font-extrabold">Résultat</h3>
        <div class="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
          <div>
            <label class="label truncate">{{ name(f.participant1_id) }}</label>
            <input v-model="r.score1" type="number" min="0" class="input text-center font-display text-2xl font-extrabold" />
          </div>
          <span class="pb-4 font-display text-xl font-extrabold">:</span>
          <div>
            <label class="label truncate text-right">{{ name(f.participant2_id) }}</label>
            <input v-model="r.score2" type="number" min="0" class="input text-center font-display text-2xl font-extrabold" />
          </div>
        </div>
        <div>
          <label class="label">Vainqueur</label>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button v-for="opt in winnerOptions" :key="String(opt.id)" type="button" :class="['rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition', r.winner_id === opt.id ? 'border-forest bg-forest text-lime' : 'border-forest/10 bg-white']" @click="r.winner_id = opt.id">
              {{ opt.label }}
            </button>
          </div>
          <p class="mt-2 text-xs text-forest/50">Laissez « Auto » pour déduire le vainqueur du score. Un vainqueur est obligatoire en élimination directe.</p>
        </div>
        <button class="btn-primary w-full" :disabled="busy || !match.participant1_id || !match.participant2_id">Valider le résultat</button>
        <p v-if="!match.participant1_id || !match.participant2_id" class="text-xs text-flame">Enregistrez d’abord les deux adversaires.</p>
        <button v-if="match.status === 'finished'" type="button" class="w-full rounded-2xl border-2 border-flame bg-white px-3 py-2.5 text-sm font-bold text-flame transition hover:bg-flame hover:text-white" :disabled="busy" @click="resetResult">
          ↺ Remettre le résultat à vide
        </button>
        <p v-if="match.status === 'finished'" class="text-xs text-forest/50">Efface le score et le vainqueur, rouvre la rencontre et retire le joueur propagé au tour suivant (sauf si ce match-là est déjà terminé — videz-le d’abord).</p>
      </form>
    </div>
    <p v-if="error" class="mt-4 rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600">{{ error }}</p>
    <div class="mt-6 flex justify-between gap-2 border-t border-forest/10 pt-4">
      <button class="btn-danger btn-sm" @click="remove">Supprimer la rencontre</button>
      <button class="btn-ghost btn-sm" @click="$emit('close')">Fermer</button>
    </div>
  </AdminModal>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import AdminModal from './AdminModal.vue'
import { api } from '../api'
import { toast , uiConfirm } from '../store'
import { STATUS, fromLocalInput, toLocalInput } from '../utils'

const props = defineProps({
  match: { type: Object, default: null },
  participants: { type: Array, default: () => [] },
  phases: { type: Array, default: () => [] },
  pools: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'saved'])
const f = reactive({})
const r = reactive({ score1: '', score2: '', winner_id: null })
const busy = ref(false)
const error = ref('')

watch(() => props.match, (m) => {
  if (!m) return
  error.value = ''
  Object.assign(f, {
    participant1_id: m.participant1_id, participant2_id: m.participant2_id, phase_id: m.phase_id, pool_id: m.pool_id,
    scheduled_at: toLocalInput(m.scheduled_at), location: m.location || '', status: m.status
  })
  Object.assign(r, { score1: m.score1 ?? '', score2: m.score2 ?? '', winner_id: m.status === 'finished' ? m.winner_id : null })
}, { immediate: true })

const locked = computed(() => props.match?.status === 'finished')
const title = computed(() => props.match ? `${props.match.phase_name || 'Rencontre'}${props.match.pool_name ? ` · ${props.match.pool_name}` : ''}` : '')
const name = (id) => {
  const p = props.participants.find((x) => x.id === id)
  return p ? `${p.first_name} ${p.last_name}` : 'À déterminer'
}
const winnerOptions = computed(() => [
  { id: null, label: 'Auto / nul' },
  { id: f.participant1_id, label: name(f.participant1_id) },
  { id: f.participant2_id, label: name(f.participant2_id) }
].filter((o, i) => i === 0 || o.id))

async function run(fn, message) {
  busy.value = true
  error.value = ''
  try {
    await fn()
    toast(message)
    emit('saved')
  } catch (err) { error.value = err.message } finally { busy.value = false }
}

const saveSchedule = () => run(() => api.put(`/admin/matches/${props.match.id}`, { ...f, scheduled_at: fromLocalInput(f.scheduled_at) }), 'Rencontre mise à jour')
const saveResult = () => run(() => api.put(`/admin/matches/${props.match.id}/result`, { ...r, status: 'finished' }), 'Résultat enregistré')
async function resetResult() {
  if (!(await uiConfirm({
    title: 'Remettre ce résultat à vide ?',
    message: 'Le score et le vainqueur seront effacés, la rencontre repassera « À venir » et le joueur propagé au tour suivant sera retiré. Vous pourrez ensuite saisir les rencontres précédentes.',
    confirmLabel: 'Remettre à vide',
    danger: true
  }))) return
  await run(
    () => api.put(`/admin/matches/${props.match.id}/result`, { score1: null, score2: null, winner_id: null, status: 'scheduled' }),
    'Résultat effacé — rencontre rouverte'
  )
}
async function remove() {
  if (!(await uiConfirm({ title: 'Supprimer cette rencontre ?', message: 'La rencontre et son résultat seront définitivement supprimés.', confirmLabel: 'Supprimer', danger: true }))) return
  await run(() => api.del(`/admin/matches/${props.match.id}`), 'Rencontre supprimée')
  emit('close')
}
</script>
