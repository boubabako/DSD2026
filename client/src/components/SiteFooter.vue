<template>
  <footer class="relative mt-24 overflow-hidden bg-forest text-white">
    <div class="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-lime/20 blur-3xl" />
    <div class="overflow-hidden border-b border-white/10 py-4">
      <div class="flex w-max animate-marquee gap-10 whitespace-nowrap font-display text-2xl font-extrabold uppercase text-white/15">
        <span v-for="n in 2" :key="n" class="flex gap-10">
          <span v-for="g in words" :key="g + n">{{ g }} <span class="text-lime/40">✦</span></span>
        </span>
      </div>
    </div>
    <div class="container-x grid gap-10 py-14 md:grid-cols-3">
      <div>
        <p class="font-display text-2xl font-extrabold">TORONTO <span class="text-lime">2026</span></p>
        <p class="mt-3 max-w-xs text-sm text-white/60">Plateforme officielle des jeux et concours des festivités de fin d’année des départements DSD et DPEX, sur le site de Toronto.</p>
      </div>
      <div>
        <p class="text-xs font-bold uppercase tracking-widest text-lime">Grande finale</p>
        <p class="mt-3 font-display text-3xl font-extrabold">30 décembre 2026</p>
        <p class="mt-1 text-sm text-white/60">Finales et remise des récompenses</p>
      </div>
      <div class="flex flex-col gap-2 text-sm">
        <RouterLink to="/competitions" class="text-white/70 hover:text-lime">Compétitions</RouterLink>
        <RouterLink to="/programme" class="text-white/70 hover:text-lime">Programme général</RouterLink>
        <RouterLink to="/inscription" class="text-white/70 hover:text-lime">Mon inscription</RouterLink>
        <RouterLink to="/admin" class="text-white/40 hover:text-lime">Espace organisateur</RouterLink>
      </div>
    </div>
    <p class="border-t border-white/10 py-5 text-center text-xs text-white/40">© 2026 Départements DSD & DPEX — Site de Toronto — Vos coordonnées personnelles ne sont jamais rendues publiques.</p>
  </footer>
</template>

<script setup>
const words = ['Babifoot', 'Call of Duty', 'Racing', 'Tekken', 'Ludo', 'Awalé', 'PES', 'Fair-play', 'Ambiance']
</script>
