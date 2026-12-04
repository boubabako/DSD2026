<template>
  <div class="flex gap-2 sm:gap-3">
    <div v-for="u in units" :key="u.label" :class="['min-w-[64px] rounded-2xl px-3 py-3 text-center sm:min-w-[78px]', dark ? 'bg-white/10 text-white' : 'bg-white text-forest shadow-soft']">
      <Transition mode="out-in" enter-from-class="-translate-y-2 opacity-0" enter-active-class="transition duration-300" leave-to-class="translate-y-2 opacity-0" leave-active-class="transition duration-200">
        <span :key="u.value" class="block font-display text-2xl font-extrabold tabular-nums sm:text-3xl">{{ String(u.value).padStart(2, '0') }}</span>
      </Transition>
      <span :class="['text-[10px] font-bold uppercase tracking-widest', dark ? 'text-lime' : 'text-forest/50']">{{ u.label }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({ target: { type: [String, Date], required: true }, dark: Boolean })
const now = ref(Date.now())
let timer
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))

const units = computed(() => {
  const diff = Math.max(0, new Date(props.target).getTime() - now.value)
  const s = Math.floor(diff / 1000)
  return [
    { label: 'Jours', value: Math.floor(s / 86400) },
    { label: 'Heures', value: Math.floor((s % 86400) / 3600) },
    { label: 'Min', value: Math.floor((s % 3600) / 60) },
    { label: 'Sec', value: s % 60 }
  ]
})
</script>
