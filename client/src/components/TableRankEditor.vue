<template>
  <AdminModal :open="!!table" :title="table ? `Classement — ${table.label}` : ''" @close="$emit('close')">
    <div v-if="table" class="space-y-4">
      <p class="rounded-xl bg-mint px-4 py-3 text-sm text-forest/70">
        Attribuez le rang de chaque joueur à l'issue de la table. <strong>Les 2 premiers avancent</strong> au tour suivant<template v-if="hasThird">, les autres rejoignent la petite finale</template>.
      </p>
      <div class="space-y-2">
        <div v-for="(p, i) in players" :key="p.id" class="flex items-center gap-3 rounded-2xl border-2 p-3 transition" :class="rankOf(p.id) <= 2 && rankOf(p.id) ? 'border-lime/60 bg-lime/10' : 'border-forest/10'">
          <span class="min-w-0 flex-1 truncate font-semibold">{{ p.name }}</span>
          <div class="flex shrink-0 gap-1">
            <button
              v-for="r in players.length" :key="r"
              type="button"
              :class="['grid h-9 w-9 place-items-center rounded-xl text-sm font-extrabold transition',
                rankOf(p.id) === r ? (r <= 2 ? 'bg-forest text-lime shadow' : 'bg-flame text-white shadow') : 'bg-mint text-forest/50 hover:bg-lime/40']"
              @click="setRank(p.id, r)"
            >{{ r }}</button>
          </div>
        </div>
      </div>
      <p v-if="!complete" class="text-xs font-semibold text-forest/50">Classement complet requis : chaque joueur doit avoir un rang unique.</p>
      <p v-if="error" class="rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600">{{ error }}</p>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
        <button v-if="table.status === 'finished'" type="button" class="rounded-2xl border-2 border-flame bg-white px-3 py-2 text-sm font-bold text-flame transition hover:bg-flame hover:text-white" :disabled="saving" @click="reset">
          ↺ Remettre à zéro
        </button>
        <span v-else></span>
        <div class="flex gap-2">
          <button type="button" class="btn-ghost" @click="$emit('close')">Annuler</button>
          <button class="btn-primary" :disabled="!complete || saving" @click="save">{{ saving ? 'Enregistrement…' : 'Valider le classement' }}</button>
        </div>
      </div>
    </div>
  </AdminModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import AdminModal from './AdminModal.vue'
import { api } from '../api'
import { toast, uiConfirm } from '../store'

const props = defineProps({ table: { type: Object, default: null }, hasThird: { type: Boolean, default: true } })
const emit = defineEmits(['close', 'saved'])

const players = ref([])
const ranks = ref({})
const saving = ref(false)
const error = ref('')

watch(() => props.table, (t) => {
  players.value = t ? [...t.players].sort((a, b) => (a.rank || 99) - (b.rank || 99)) : []
  ranks.value = {}
  if (t) for (const p of t.players) if (p.rank) ranks.value[p.id] = p.rank
  error.value = ''
}, { immediate: true })

const rankOf = (id) => ranks.value[id] || null
function setRank(id, r) {
  // rang unique : si un autre joueur avait ce rang, on échange
  const other = Object.keys(ranks.value).find((k) => ranks.value[k] === r && Number(k) !== id)
  if (other) {
    const prev = ranks.value[id]
    if (prev) ranks.value[other] = prev
    else delete ranks.value[other]
  }
  ranks.value[id] = r
}
const complete = computed(() => players.value.length > 0 && players.value.every((p) => ranks.value[p.id]) && new Set(Object.values(ranks.value)).size === players.value.length)

async function save() {
  saving.value = true
  error.value = ''
  try {
    await api.put(`/admin/tables/${props.table.id}/result`, {
      rankings: players.value.map((p) => ({ participantId: p.id, rank: ranks.value[p.id] }))
    })
    toast('Classement enregistré — les qualifiés avancent')
    emit('saved')
    emit('close')
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

async function reset() {
  if (!(await uiConfirm({
    title: 'Remettre cette table à zéro ?',
    message: 'Les rangs seront effacés, la table rouverte et les joueurs propagés vers les tables suivantes seront retirés (sauf si une table suivante est déjà terminée — remettez-la d’abord à zéro).',
    confirmLabel: 'Remettre à zéro',
    danger: true
  }))) return
  saving.value = true
  error.value = ''
  try {
    await api.post(`/admin/tables/${props.table.id}/reset`)
    toast('Table remise à zéro — classements effacés')
    emit('saved')
    emit('close')
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}
</script>
