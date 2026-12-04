<template>
  <section class="container-x py-12 sm:py-20">
    <div class="max-w-2xl" v-reveal>
      <span class="eyebrow">Compétitions</span>
      <h1 class="section-title mt-4">Toutes les <span class="text-flame">disciplines</span></h1>
      <p class="mt-3 text-forest/60">Poules, adversaires, résultats, classements et tableaux finaux. Les informations de chaque discipline sont publiées après validation du tirage au sort.</p>
    </div>

    <div v-if="loading" class="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      <div v-for="i in 6" :key="i" class="h-56 animate-pulse rounded-3xl bg-mint" />
    </div>
    <p v-else-if="error" class="mt-10 rounded-2xl bg-flame-100 p-5 font-semibold text-flame-600">{{ error }}</p>

    <template v-else>
      <div v-if="!games.some((g) => g.published)" v-reveal class="mt-10 flex flex-col items-center gap-4 rounded-3xl bg-forest p-8 text-center text-white sm:flex-row sm:text-left">
        <span class="grid h-14 w-14 shrink-0 animate-wiggle place-items-center rounded-2xl bg-lime text-forest"><GameIcon name="dice" cls="h-7 w-7" /></span>
        <div>
          <p class="font-display text-xl font-extrabold">Les tirages au sort sont en préparation</p>
          <p class="text-sm text-white/70">Revenez bientôt pour découvrir les poules et le calendrier des rencontres.</p>
        </div>
      </div>

      <div class="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <component
          :is="g.published ? 'RouterLink' : 'div'"
          v-for="(g, i) in games"
          :key="g.id"
          v-reveal="i * 70"
          :to="g.published ? `/competitions/${g.slug}` : undefined"
          :class="['group relative overflow-hidden rounded-3xl border p-6 transition duration-300', g.published ? 'border-forest/10 bg-white shadow-soft hover:-translate-y-1 hover:border-lime' : 'border-dashed border-forest/20 bg-mint/60']"
        >
          <div class="flex items-start justify-between gap-3">
            <span :class="['grid h-14 w-14 place-items-center rounded-2xl transition duration-500 group-hover:rotate-[-10deg]', g.published ? 'bg-forest text-lime' : 'bg-white text-forest/50']">
              <GameIcon :name="g.icon" cls="h-7 w-7" />
            </span>
            <span :class="['chip', g.published ? 'bg-lime text-forest' : 'bg-white text-forest/60']">{{ g.published ? 'Publié' : 'En préparation' }}</span>
          </div>
          <h2 class="mt-5 font-display text-2xl font-extrabold">{{ g.name }}</h2>
          <p v-if="g.description" class="mt-2 text-sm leading-relaxed text-forest/70">{{ g.description }}</p>
          <p class="mt-2 flex items-center gap-1.5 text-xs font-semibold text-forest">
            <GameIcon :name="g.game_mode === 'solo' ? 'trophy' : 'foosball'" cls="h-3.5 w-3.5 text-flame" />
            {{ g.mode_label || g.format_label }}
          </p>
          <p class="mt-1 text-xs text-forest/50">{{ g.participant_count }} participant{{ g.participant_count > 1 ? 's' : '' }} inscrit{{ g.participant_count > 1 ? 's' : '' }}</p>
          <template v-if="g.published && g.matches">
            <div class="mt-5">
              <div class="mb-1.5 flex justify-between text-xs font-bold text-forest/60">
                <span>Progression</span><span>{{ g.matches.finished }}/{{ g.matches.total }} rencontres</span>
              </div>
              <div class="h-2.5 overflow-hidden rounded-full bg-mint">
                <div class="h-full rounded-full bg-gradient-to-r from-lime to-flame transition-all duration-1000" :style="{ width: `${g.matches.total ? (g.matches.finished / g.matches.total) * 100 : 0}%` }" />
              </div>
            </div>
            <p class="mt-4 text-xs font-semibold text-forest/50">
              {{ g.matches.next_at ? `Prochaine rencontre : ${formatDateTime(g.matches.next_at)}` : 'Calendrier à venir' }}
            </p>
            <span class="mt-5 inline-flex items-center gap-1 text-sm font-bold text-flame transition group-hover:gap-3">Voir la compétition →</span>
          </template>
        </component>
      </div>
    </template>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import GameIcon from '../components/GameIcon.vue'
import { api } from '../api'
import { formatDateTime } from '../utils'

const games = ref([])
const loading = ref(true)
const error = ref('')
onMounted(async () => {
  try { games.value = await api.get('/competitions') } catch (err) { error.value = err.message } finally { loading.value = false }
})
</script>
