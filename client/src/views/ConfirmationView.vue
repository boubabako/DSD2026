<template>
  <section class="relative overflow-hidden py-14 sm:py-24">
    <ConfettiBurst v-if="session" />
    <HeroDecor />
    <div class="container-x relative max-w-3xl text-center">
      <div class="mx-auto grid h-24 w-24 animate-pop place-items-center rounded-full bg-lime text-forest shadow-[0_0_0_14px_rgba(183,240,0,.25)]">
        <svg class="h-12 w-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="m5 12 5 5L20 7" class="check" /></svg>
      </div>
      <h1 class="section-title mt-8 animate-pop" style="animation-delay: .15s">{{ session?.mode === 'edit' ? 'Modifications enregistrées !' : 'Inscription enregistrée !' }}</h1>
      <p class="mt-4 text-lg text-forest/70 animate-pop" style="animation-delay: .25s">Merci pour votre participation aux festivités TORONTO 2026.</p>

      <div v-if="session?.mode === 'create'" class="card mx-auto mt-10 max-w-lg border-2 border-lime/60 animate-pop" style="animation-delay: .35s">
        <p class="text-xs font-bold uppercase tracking-widest text-forest/60">Votre mot de passe</p>
        <p class="mt-3 text-sm text-forest/70">C’est celui que vous venez de créer. Il vous permettra de modifier votre inscription jusqu’à la clôture. En cas d’oubli, l’administrateur pourra vous en générer un nouveau.</p>
      </div>

      <div v-if="session?.registration" class="card mx-auto mt-6 max-w-lg text-left animate-pop" style="animation-delay: .45s">
        <p class="text-xs font-bold uppercase tracking-widest text-forest/50">Récapitulatif</p>
        <p class="mt-2 font-display text-xl font-extrabold">{{ session.registration.first_name }} {{ session.registration.last_name }}</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <span v-for="g in selectedGames" :key="g.id" class="chip bg-forest py-1.5 text-lime"><GameIcon :name="g.icon" cls="h-4 w-4" />{{ g.name }}</span>
        </div>
      </div>

      <div class="relative mx-auto mt-10 max-w-2xl overflow-hidden rounded-[2rem] bg-forest p-8 text-white animate-pop sm:p-10" style="animation-delay: .55s">
        <div class="pointer-events-none absolute -right-16 -top-16 h-56 w-56 animate-spin-slow rounded-full border-[30px] border-lime/10" />
        <p class="relative font-display text-2xl font-extrabold sm:text-3xl">Préparez-vous à entrer dans la compétition !</p>
        <template v-if="!site.data?.anyPublished">
          <div class="relative mt-6 inline-flex items-center gap-3 rounded-full bg-white/10 px-5 py-2.5 text-sm font-bold">
            <span class="flex gap-1">
              <span v-for="i in 3" :key="i" class="h-2 w-2 animate-bounce rounded-full bg-lime" :style="{ animationDelay: `${i * 0.15}s` }" />
            </span>
            En attente des tirages au sort
          </div>
          <p class="relative mx-auto mt-5 max-w-lg text-white/70">Les tirages au sort sont en préparation. Les poules, vos adversaires ainsi que le calendrier des rencontres seront bientôt disponibles.</p>
          <p v-if="site.data?.settings?.draw_publication_date" class="relative mt-3 text-sm font-semibold text-lime">
            Publication prévisionnelle : {{ formatDate(site.data.settings.draw_publication_date, { dateStyle: 'long' }) }}
          </p>
        </template>
        <template v-else>
          <p class="relative mx-auto mt-5 max-w-lg text-white/70">Des tirages au sort ont été publiés ! Découvrez vos poules, vos adversaires et le calendrier.</p>
          <RouterLink to="/competitions" class="btn-primary relative mt-6">Voir les compétitions</RouterLink>
        </template>
        <div class="relative mt-8 border-t border-white/10 pt-6">
          <p class="font-display text-4xl font-extrabold text-lime sm:text-5xl">30 DÉCEMBRE 2026</p>
          <p class="mt-1 text-sm text-white/60">Date des finales et de la remise des récompenses.</p>
        </div>
      </div>

      <div class="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
        <RouterLink to="/" class="btn-ghost">Retour à l’accueil</RouterLink>
        <RouterLink to="/programme" class="btn-dark">Programme</RouterLink>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import ConfettiBurst from '../components/ConfettiBurst.vue'
import HeroDecor from '../components/HeroDecor.vue'
import GameIcon from '../components/GameIcon.vue'
import { participantSession, site } from '../store'
import { formatDate } from '../utils'

const session = participantSession.load()
const selectedGames = computed(() => (site.data?.games || []).filter((g) => session?.registration?.game_ids?.includes(g.id)))
</script>

<style scoped>
.check { stroke-dasharray: 30; stroke-dashoffset: 30; animation: draw .6s .4s ease forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
</style>
