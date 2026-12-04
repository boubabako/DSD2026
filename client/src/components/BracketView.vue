<template>
  <div class="overflow-x-auto pb-4 scrollbar-thin">
    <div class="flex min-w-max gap-6 sm:gap-10">
      <div v-for="(phase, r) in phases" :key="phase.id" class="flex w-60 flex-col sm:w-64">
        <div class="mb-4 text-center">
          <span :class="['chip', phaseChipClass(phase, r)]">{{ phase.name }}</span>
        </div>
        <div class="flex flex-1 flex-col justify-around gap-4">
          <div
            v-for="(m, i) in phase.matches"
            :key="m.id"
            v-reveal="r * 120 + i * 40"
            :class="['bracket-match relative', r < phases.length - 1 ? 'has-next' : '']"
          >
            <div :class="['overflow-hidden rounded-2xl border-2 bg-white shadow-soft transition duration-300 hover:-translate-y-0.5', m.status === 'live' ? 'border-flame' : m.status === 'finished' ? 'border-forest/20' : 'border-forest/10', clickable ? 'cursor-pointer hover:border-lime' : '']" @click="clickable && $emit('select', m)">
              <BracketSlot :name="m.participant1_name" :score="m.score1" :win="won(m, m.participant1_id)" :lose="lost(m, m.participant1_id)" :bye="m.is_bye && !m.participant1_id" />
              <div class="h-px bg-forest/10" />
              <BracketSlot :name="m.participant2_name" :score="m.score2" :win="won(m, m.participant2_id)" :lose="lost(m, m.participant2_id)" :bye="m.is_bye && !m.participant2_id" />
            </div>
            <p v-if="m.scheduled_at && !m.is_bye" class="mt-1 text-center text-[11px] font-semibold text-forest/50">{{ formatDateTime(m.scheduled_at) }}</p>
          </div>
        </div>
      </div>
      <div v-if="champion" class="flex w-56 flex-col items-center justify-center">
        <div class="animate-pop rounded-3xl bg-forest p-6 text-center text-white shadow-soft">
          <div class="mx-auto grid h-16 w-16 animate-wiggle place-items-center rounded-full bg-lime text-forest">
            <GameIcon name="trophy" cls="h-8 w-8" />
          </div>
          <p class="mt-3 text-xs font-bold uppercase tracking-widest text-lime">Champion</p>
          <p class="mt-1 font-display text-xl font-extrabold">{{ champion }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, h } from 'vue'
import GameIcon from './GameIcon.vue'
import { formatDateTime } from '../utils'

const props = defineProps({ phases: { type: Array, default: () => [] }, clickable: Boolean })
defineEmits(['select'])

const won = (m, id) => m.status === 'finished' && id && m.winner_id === id
const lost = (m, id) => m.status === 'finished' && id && m.winner_id && m.winner_id !== id
// branche A en vert/lime, branche B en orange, phases finales en flamme
function phaseChipClass(phase, index) {
  const name = phase.name || ''
  if (name.startsWith('Branche A')) return 'bg-forest text-lime ring-2 ring-lime/50'
  if (name.startsWith('Branche B')) return 'bg-flame-100 text-flame-600 ring-2 ring-flame/40'
  if (name.includes('Finale')) return 'bg-flame text-white'
  return index === props.phases.length - 1 ? 'bg-flame text-white' : 'bg-forest text-lime'
}
const champion = computed(() => {
  const final = props.phases[props.phases.length - 1]?.matches[0]
  if (!final || final.status !== 'finished' || !final.winner_id) return null
  return final.winner_id === final.participant1_id ? final.participant1_name : final.participant2_name
})

const BracketSlot = (p) => h('div', {
  class: ['flex items-center justify-between gap-2 px-3 py-2.5 text-sm', p.win ? 'bg-lime-100 font-extrabold' : '', p.lose ? 'text-forest/40' : '']
}, [
  h('span', { class: ['truncate', !p.name ? 'italic text-forest/40' : 'font-semibold'] }, p.name || (p.bye ? 'Exempt' : 'À déterminer')),
  h('span', { class: ['font-display tabular-nums', p.win ? 'text-flame' : ''] }, p.score ?? '')
])
BracketSlot.props = ['name', 'score', 'win', 'lose', 'bye']
</script>

<style scoped>
.bracket-match.has-next::after {
  content: '';
  position: absolute;
  top: 50%;
  right: -1.5rem;
  width: 1.5rem;
  height: 2px;
  background: rgba(0, 59, 32, .15);
}
@media (min-width: 640px) {
  .bracket-match.has-next::after { right: -2.5rem; width: 2.5rem; }
}
</style>
