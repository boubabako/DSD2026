<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Suggestions</h1>
    <p class="text-sm text-forest/60">{{ items.length }} suggestion{{ items.length > 1 ? 's' : '' }} reçue{{ items.length > 1 ? 's' : '' }}</p>
    <input v-model="search" class="input mt-6" placeholder="Filtrer les suggestions…" />
    <div class="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <article v-for="(s, i) in filtered" :key="s.id" class="card animate-pop p-5" :style="{ animationDelay: `${(i % 9) * 40}ms` }">
        <p class="whitespace-pre-line text-sm">« {{ s.content }} »</p>
        <div class="mt-4 flex items-center justify-between border-t border-forest/10 pt-3 text-xs">
          <span class="font-bold">{{ s.first_name }} {{ s.last_name }}</span>
          <span class="text-forest/40">{{ formatDateTime(s.updated_at) }}</span>
        </div>
      </article>
      <p v-if="!filtered.length" class="text-forest/50">Aucune suggestion.</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../../api'
import { formatDateTime } from '../../utils'

const items = ref([])
const search = ref('')
const filtered = computed(() => items.value.filter((s) => `${s.content} ${s.first_name} ${s.last_name}`.toLowerCase().includes(search.value.toLowerCase())))
onMounted(async () => { items.value = await api.get('/admin/suggestions') })
</script>
