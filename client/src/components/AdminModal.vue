<template>
  <Teleport to="body">
    <Transition enter-from-class="opacity-0" enter-active-class="transition duration-200" leave-to-class="opacity-0" leave-active-class="transition duration-150">
      <div v-if="open" class="fixed inset-0 z-[80] flex items-end justify-center bg-forest/40 p-0 backdrop-blur-sm sm:items-center sm:p-6" @mousedown.self="$emit('close')">
        <div :class="['max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl animate-pop sm:rounded-3xl', wide ? 'max-w-4xl' : 'max-w-xl']" role="dialog" aria-modal="true">
          <div class="mb-5 flex items-start justify-between gap-4">
            <h2 class="font-display text-xl font-extrabold">{{ title }}</h2>
            <button class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-mint hover:bg-lime-100" aria-label="Fermer" @click="$emit('close')">✕</button>
          </div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
defineProps({ open: Boolean, title: { type: String, default: '' }, wide: Boolean })
defineEmits(['close'])
</script>
