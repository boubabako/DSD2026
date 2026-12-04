<template>
  <span :class="['chip', map[status]?.cls]">{{ map[status]?.label || status }}</span>
</template>

<script setup>
import { computed } from 'vue'
import { DRAW_STATUS, STATUS } from '../utils'

const props = defineProps({ status: { type: String, required: true }, kind: { type: String, default: 'match' } })
const map = computed(() => (props.kind === 'draw' ? DRAW_STATUS : STATUS))
</script>
