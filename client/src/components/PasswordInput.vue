<template>
  <div class="relative">
    <input
      :id="id"
      :value="modelValue"
      :type="visible ? 'text' : 'password'"
      :required="required"
      :minlength="minlength"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      class="input w-full pr-12"
      @input="$emit('update:modelValue', $event.target.value)"
    />
    <button
      type="button"
      class="absolute inset-y-0 right-0 grid w-11 place-items-center text-forest/40 transition hover:text-forest"
      :aria-label="visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
      :title="visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
      @click="visible = !visible"
    >
      <svg v-if="visible" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <svg v-else class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9.9 4.24A9.4 9.4 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
        <path d="M6.61 6.61A18.3 18.3 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61" />
        <path d="m2 2 20 20" />
        <path d="M14.12 14.12A3 3 0 0 1 9.88 9.88" />
      </svg>
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  modelValue: { type: String, default: '' },
  id: { type: String, default: '' },
  required: { type: Boolean, default: false },
  minlength: { type: [String, Number], default: null },
  autocomplete: { type: String, default: 'current-password' },
  placeholder: { type: String, default: '••••••••' }
})
defineEmits(['update:modelValue'])

const visible = ref(false)
</script>
