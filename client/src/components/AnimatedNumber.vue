<template>
  <span ref="el" class="tabular-nums">{{ display }}</span>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({ value: { type: Number, default: 0 }, duration: { type: Number, default: 1400 } })
const display = ref(0)
const el = ref(null)
let raf
let observer

function animate(to) {
  cancelAnimationFrame(raf)
  const from = display.value
  const start = performance.now()
  const step = (t) => {
    const p = Math.min(1, (t - start) / props.duration)
    display.value = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)))
    if (p < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) { animate(props.value); observer.disconnect() }
  })
  observer.observe(el.value)
})
watch(() => props.value, (v) => animate(v))
onBeforeUnmount(() => { cancelAnimationFrame(raf); observer?.disconnect() })
</script>
