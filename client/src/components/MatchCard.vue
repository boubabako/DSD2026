<template>
  <article class="group rounded-2xl border border-forest/10 bg-white p-4 transition duration-300 hover:-translate-y-0.5 hover:border-lime hover:shadow-soft">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span class="font-semibold text-forest/60">
        <template v-if="showGame && match.game_name">{{ match.game_name }} · </template>{{ match.pool_name || match.phase_name }}
      </span>
      <StatusBadge :status="match.status" />
    </div>
    <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
      <PlayerName :name="match.participant1_name" :winner="isWinner(match.participant1_id)" :lost="isLoser(match.participant1_id)" />
      <div class="text-center">
        <span v-if="hasScore" class="rounded-xl bg-forest px-3 py-1.5 font-display text-lg font-extrabold text-lime tabular-nums">{{ match.score1 ?? '-' }} : {{ match.score2 ?? '-' }}</span>
        <span v-else class="grid h-9 w-9 place-items-center rounded-full bg-flame text-xs font-extrabold text-white transition group-hover:rotate-12">VS</span>
      </div>
      <PlayerName :name="match.participant2_name" align="right" :winner="isWinner(match.participant2_id)" :lost="isLoser(match.participant2_id)" />
    </div>
    <p class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-forest/60">
      <span v-if="match.scheduled_at" class="inline-flex items-center gap-1">
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        {{ formatDateTime(match.scheduled_at) }}
      </span>
      <span v-else>Date à venir</span>
      <span v-if="match.location">· {{ match.location }}</span>
    </p>
  </article>
</template>

<script setup>
import { computed, h } from 'vue'
import StatusBadge from './StatusBadge.vue'
import { formatDateTime } from '../utils'

const props = defineProps({ match: { type: Object, required: true }, showGame: Boolean })
const hasScore = computed(() => props.match.score1 != null || props.match.score2 != null)
const isWinner = (id) => props.match.status === 'finished' && id && props.match.winner_id === id
const isLoser = (id) => props.match.status === 'finished' && id && props.match.winner_id && props.match.winner_id !== id

const PlayerName = (p) => h('div', { class: ['min-w-0', p.align === 'right' ? 'text-right' : ''] }, [
  h('p', {
    class: ['truncate font-bold', p.winner ? 'text-forest' : '', p.lost ? 'text-forest/40' : '', !p.name ? 'italic text-forest/40' : '']
  }, [p.name || 'À déterminer', p.winner ? h('span', { class: 'ml-1 text-flame' }, '★') : null])
])
PlayerName.props = ['name', 'align', 'winner', 'lost']
</script>
