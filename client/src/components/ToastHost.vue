<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:pr-6">
    <TransitionGroup name="list">
      <div v-for="t in toasts" :key="t.id" :class="['pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold shadow-soft', styles[t.type] || styles.success]" role="status">
        <span class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/25 text-xs">{{ t.type === 'error' ? '!' : '✓' }}</span>
        <span>{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
import { toasts } from '../store'

const styles = {
  success: 'bg-forest text-white',
  error: 'bg-flame text-white',
  info: 'bg-lime text-forest'
}
</script>
