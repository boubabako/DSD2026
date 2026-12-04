<template>
  <Teleport to="body">
    <Transition name="confirm">
      <div v-if="state.open" class="fixed inset-0 z-[95] grid place-items-center p-5" @keydown.esc="resolve(false)">
        <div class="absolute inset-0 bg-forest/70 backdrop-blur-sm" @click="resolve(false)" />
        <div class="confirm-card relative w-full max-w-md overflow-hidden rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
          <!-- décor -->
          <div :class="['absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-20', state.danger ? 'bg-red-400' : 'bg-lime']" />
          <div :class="['absolute -bottom-12 -left-12 h-28 w-28 rounded-full opacity-10', state.danger ? 'bg-flame' : 'bg-forest']" />

          <div class="relative flex items-start gap-4">
            <span :class="['confirm-icon grid h-14 w-14 shrink-0 place-items-center rounded-2xl', state.danger ? 'bg-red-100 text-red-600' : 'bg-lime-100 text-forest']">
              <svg v-if="state.danger" class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
              <svg v-else class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></svg>
            </span>
            <div class="min-w-0">
              <h3 class="font-display text-xl font-extrabold text-forest">{{ state.title }}</h3>
              <p class="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-forest/60">{{ state.message }}</p>
            </div>
          </div>

          <div class="relative mt-6 flex justify-end gap-3">
            <button class="btn-ghost" @click="resolve(false)">{{ state.cancelLabel || 'Annuler' }}</button>
            <button :class="state.danger ? 'btn-danger' : 'btn-primary'" @click="resolve(true)">
              {{ state.confirmLabel || 'Confirmer' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { confirmState as state, resolveConfirm } from '../store'

const resolve = resolveConfirm
</script>

<style scoped>
.confirm-enter-active { transition: opacity .25s ease; }
.confirm-leave-active { transition: opacity .3s ease; }
.confirm-enter-from, .confirm-leave-to { opacity: 0; }
.confirm-enter-active .confirm-card {
  animation: confirm-pop .35s cubic-bezier(.34, 1.56, .64, 1);
}
.confirm-leave-active .confirm-card {
  animation: confirm-out .25s ease forwards;
}
.confirm-enter-active .confirm-icon {
  animation: confirm-icon-wiggle .5s .15s ease;
}
@keyframes confirm-pop {
  from { transform: scale(.85) translateY(24px); opacity: 0; }
  to { transform: scale(1) translateY(0); opacity: 1; }
}
@keyframes confirm-out {
  to { transform: scale(.9) translateY(12px); opacity: 0; }
}
@keyframes confirm-icon-wiggle {
  0%, 100% { transform: rotate(0); }
  25% { transform: rotate(-10deg) scale(1.1); }
  55% { transform: rotate(8deg) scale(1.05); }
  80% { transform: rotate(-4deg); }
}
</style>
