<template>
  <div>
    <div v-if="loading" class="flex items-center justify-center gap-2 py-8 text-sm text-forest/50">
      <span class="flex gap-1"><span v-for="i in 3" :key="i" class="h-2 w-2 animate-bounce rounded-full bg-forest/40" :style="{ animationDelay: `${i * 0.15}s` }" /></span>
      Chargement de l'arbre…
    </div>
    <p v-else-if="error" class="rounded-xl bg-mint p-4 text-sm text-forest/50">{{ error }}</p>
    <template v-else-if="board">
      <ConvergentBracket v-if="board.tables" :tables="board.tables" />
      <ConvergentBracket v-else-if="board.game?.format === 'branches' && board.matches?.length" :matches="board.matches" />
      <div v-else-if="board.bracket?.length" class="overflow-x-auto pb-2">
        <BracketView :phases="board.bracket" />
      </div>
      <div v-else class="rounded-xl bg-mint p-4 text-sm text-forest/50">
        <template v-if="board.pools?.length">Ce jeu se joue en poules — le tableau final apparaîtra ici une fois généré.</template>
        <template v-else>Le tirage n'est pas encore publié pour cette discipline.</template>
      </div>
      <!-- progression -->
      <div v-if="progress.total" class="mt-4 flex items-center gap-3">
        <div class="h-2 flex-1 overflow-hidden rounded-full bg-mint">
          <div class="h-full rounded-full bg-gradient-to-r from-lime to-flame transition-all duration-1000" :style="{ width: `${(progress.done / progress.total) * 100}%` }" />
        </div>
        <span class="shrink-0 text-xs font-bold text-forest/50">{{ progress.done }}/{{ progress.total }} jouées</span>
      </div>
    </template>
  </div>
</template>

<script setup>
// Arbre d'une compétition en lecture seule — utilisé dans l'espace participant
// et sur la page programme. Aucune interaction de saisie n'est possible ici.
import { computed, onMounted, ref } from 'vue'
import ConvergentBracket from './ConvergentBracket.vue'
import BracketView from './BracketView.vue'
import { api } from '../api'

const props = defineProps({ slug: { type: String, required: true } })
const board = ref(null)
const loading = ref(true)
const error = ref('')

const progress = computed(() => {
  if (!board.value) return { done: 0, total: 0 }
  if (board.value.tables) {
    const all = [...(board.value.tables.branches?.A || []).flat(), ...(board.value.tables.branches?.B || []).flat(), board.value.tables.final, board.value.tables.third].filter(Boolean)
    return { done: all.filter((t) => t.status === 'finished').length, total: all.length }
  }
  const ms = (board.value.matches || []).filter((m) => !m.is_bye)
  return { done: ms.filter((m) => m.status === 'finished').length, total: ms.length }
})

onMounted(async () => {
  try {
    board.value = await api.get(`/competitions/${props.slug}`)
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
})
</script>
