<template>
  <div>
    <section class="relative -mt-16 overflow-hidden pb-20 pt-28 sm:-mt-20 sm:pb-28 sm:pt-40">
      <HeroDecor />
      <div class="container-x relative">
        <div class="mx-auto max-w-4xl text-center">
          <span v-if="data" class="eyebrow animate-pop">
            <span :class="['h-2 w-2 rounded-full', reg.open ? 'bg-flame animate-ping' : 'bg-forest/40']" />
            {{ reg.open ? 'Inscriptions ouvertes' : 'Inscriptions clôturées' }}
          </span>
          <p class="mt-6 font-display text-lg font-extrabold uppercase tracking-[.3em] text-forest/60 animate-pop" style="animation-delay: .1s">{{ s.event_title || 'Festivités TORONTO 2026' }}</p>
          <h1 class="mt-3 font-display text-5xl font-extrabold leading-[1.02] sm:text-7xl lg:text-8xl">
            <span v-for="(w, i) in titleWords" :key="i" class="inline-block animate-pop" :style="{ animationDelay: `${0.15 + i * 0.12}s` }">
              <span :class="i === titleWords.length - 1 ? 'text-gradient' : ''">{{ w }}</span>&nbsp;
            </span>
          </h1>
          <p class="mx-auto mt-6 max-w-2xl text-base text-forest/70 sm:text-lg animate-pop" style="animation-delay: .5s">{{ s.event_intro }}</p>
          <div class="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row animate-pop" style="animation-delay: .65s">
            <RouterLink v-if="loggedIn" to="/espace" class="btn-primary w-full px-8 py-4 text-base sm:w-auto">
              Accéder à mon espace
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </RouterLink>
            <RouterLink v-else-if="reg.open" to="/inscription" class="btn-primary w-full px-8 py-4 text-base sm:w-auto">
              S’inscrire aux compétitions
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </RouterLink>
            <a href="#jeux" class="btn-ghost w-full px-8 py-4 text-base sm:w-auto">Découvrir les jeux</a>
            <RouterLink to="/programme" class="btn w-full px-8 py-4 text-base text-forest hover:text-flame sm:w-auto">Voir le programme</RouterLink>
          </div>

          <div v-if="data" class="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 animate-pop" style="animation-delay: .75s">
            <div class="group relative overflow-hidden rounded-3xl border-2 border-flame/40 bg-white p-5 text-left shadow-soft transition duration-300 hover:-translate-y-1 hover:border-flame">
              <div class="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-flame/10 transition duration-500 group-hover:scale-150" />
              <p class="relative flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-flame">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                Date limite d’inscription
              </p>
              <p class="relative mt-2 font-display text-2xl font-extrabold text-forest">{{ deadlineLabel }}</p>
              <p class="relative mt-1 text-xs font-semibold text-forest/50">{{ reg.open ? 'Passé ce délai, plus aucune inscription possible !' : 'Les inscriptions sont closes' }}</p>
            </div>
            <div class="group relative overflow-hidden rounded-3xl border-2 border-lime bg-white p-5 text-left shadow-soft transition duration-300 hover:-translate-y-1">
              <div class="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-lime/30 transition duration-500 group-hover:scale-150" />
              <p class="relative flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-forest">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8 2v4M16 2v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>
                Début des compétitions
              </p>
              <p class="relative mt-2 font-display text-2xl font-extrabold text-forest">{{ startLabel }}</p>
              <p class="relative mt-1 text-xs font-semibold text-forest/50">Les rencontres démarrent — soyez prêts !</p>
            </div>
          </div>

          <div v-if="data" class="mt-8 flex flex-col items-center gap-3 animate-pop" style="animation-delay: .85s">
            <p class="text-xs font-bold uppercase tracking-widest text-forest/50">
              {{ reg.open && reg.deadline ? `Clôture des inscriptions · ${formatDate(reg.deadline, { dateStyle: 'long', timeStyle: 'short' })}` : 'Grande finale dans' }}
            </p>
            <CountdownTimer :target="reg.open && reg.deadline ? reg.deadline : finalTarget" />
          </div>
        </div>
      </div>
    </section>

    <section class="container-x">
      <div class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div v-for="(st, i) in stats" :key="st.label" v-reveal="i * 80" class="card text-center">
          <p class="font-display text-4xl font-extrabold" :class="st.cls">
            <AnimatedNumber v-if="typeof st.value === 'number'" :value="st.value" />
            <template v-else>{{ st.value }}</template>
          </p>
          <p class="mt-1 text-xs font-bold uppercase tracking-widest text-forest/50">{{ st.label }}</p>
        </div>
      </div>
    </section>

    <!-- Annonces du moment : football ouvert, invisibilité à tirer -->
    <section class="container-x mt-10">
      <div class="grid gap-4 lg:grid-cols-2">
        <div v-reveal class="group relative overflow-hidden rounded-3xl bg-forest p-6 text-white shadow-soft sm:p-7">
          <div class="pointer-events-none absolute -right-10 -top-10 h-36 w-36 animate-spin-slow rounded-full border-[18px] border-lime/10" />
          <div class="relative flex items-start gap-4">
            <span class="grid h-12 w-12 shrink-0 animate-wiggle place-items-center rounded-2xl bg-lime text-forest"><GameIcon name="ball" cls="h-6 w-6" /></span>
            <div>
              <p class="text-xs font-bold uppercase tracking-widest text-lime">Inscriptions toujours ouvertes — football uniquement</p>
              <p class="mt-2 font-display text-xl font-extrabold leading-snug">Les inscriptions aux jeux sont closes, mais vous pouvez encore rejoindre le match <span class="text-lime">DSD vs DPEX</span> jusqu'au 29 décembre !</p>
              <RouterLink to="/inscription" class="mt-4 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-2.5 text-sm font-extrabold text-forest transition hover:scale-105">
                Rejoindre mon équipe
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
              </RouterLink>
            </div>
          </div>
        </div>
        <div v-reveal="120" class="group relative overflow-hidden rounded-3xl border-2 border-flame/30 bg-flame-100/50 p-6 shadow-soft sm:p-7">
          <div class="pointer-events-none absolute -right-8 -bottom-8 h-32 w-32 rounded-full bg-flame/10 blur-2xl" />
          <div class="relative flex items-start gap-4">
            <span class="grid h-12 w-12 shrink-0 animate-wiggle place-items-center rounded-2xl bg-flame text-white" style="animation-delay: 300ms"><GameIcon name="dice" cls="h-6 w-6" /></span>
            <div>
              <p class="text-xs font-bold uppercase tracking-widest text-flame">Jeu d'invisibilité — c'est parti !</p>
              <p class="mt-2 font-display text-xl font-extrabold leading-snug text-forest">Inscrits au Santa Secret : <span class="text-flame">tirez votre invisible dès maintenant</span> dans votre espace participant — la boucle est lancée !</p>
              <RouterLink to="/espace" class="mt-4 inline-flex items-center gap-2 rounded-full bg-flame px-5 py-2.5 text-sm font-extrabold text-white transition hover:scale-105">
                Tirer mon invisible
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
              </RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Déroulement des jeux — frise chronologique -->
    <section class="container-x py-20">
      <div v-reveal class="max-w-2xl">
        <span class="eyebrow">Déroulement des jeux</span>
        <h2 class="section-title mt-4">Dix jours de <span class="text-flame">compétition</span></h2>
        <p class="mt-3 text-forest/60">Du lundi 21 au mercredi 30 décembre — jamais les week-ends, pause le 25. Toutes les confrontations sont programmées entre 12h30-13h30 et 16h30-19h.</p>
      </div>
      <div class="relative mt-12">
        <div class="absolute bottom-0 left-5 top-0 w-0.5 bg-gradient-to-b from-lime via-flame to-forest sm:left-1/2" />
        <div class="space-y-8">
          <div v-for="(step, i) in timeline" :key="step.date" v-reveal="i * 90" :class="['relative flex gap-5 sm:w-1/2', i % 2 ? 'sm:ml-auto sm:pl-10' : 'sm:flex-row-reverse sm:pr-10 sm:text-right']">
            <span :class="['absolute top-1 z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full border-4 border-white font-display text-xs font-extrabold shadow-lg', step.cls, i % 2 ? '-left-5 sm:-left-5' : '-left-5 sm:left-auto sm:-right-5']">{{ step.day }}</span>
            <div class="ml-10 flex-1 rounded-2xl border border-forest/10 bg-white p-5 shadow-soft transition hover:-translate-y-1 hover:shadow-lg sm:ml-0">
              <p class="text-xs font-bold uppercase tracking-widest" :class="step.accent">{{ step.date }}</p>
              <p class="mt-1 font-display text-lg font-extrabold">{{ step.title }}</p>
              <p class="mt-1 text-sm text-forest/60">{{ step.text }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="jeux" class="container-x scroll-mt-24 py-24">
      <div class="mb-12 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <div v-reveal>
          <span class="eyebrow">Les disciplines</span>
          <h2 class="section-title mt-4">Choisissez vos <span class="text-flame">terrains de jeu</span></h2>
        </div>
        <p v-reveal="100" class="max-w-md text-forest/60">Inscrivez-vous à une ou plusieurs disciplines. Chaque compétition a son propre format, défini par l’organisation.</p>
      </div>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <RouterLink
          v-for="(g, i) in games"
          :key="g.id"
          v-reveal="i * 70"
          v-tilt
          :to="g.published ? `/competitions/${g.slug}` : reg.open ? '/inscription' : '/competitions'"
          class="group relative overflow-hidden rounded-3xl border border-forest/10 bg-white p-6 shadow-soft hover:border-lime"
        >
          <div class="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-lime/0 transition duration-500 group-hover:bg-lime/30 group-hover:scale-150" />
          <div :class="['relative grid h-14 w-14 place-items-center rounded-2xl transition duration-500 group-hover:rotate-[-10deg] group-hover:scale-110', palette[i % 3]]">
            <GameIcon :name="g.icon" cls="h-7 w-7" />
          </div>
          <h3 class="relative mt-5 font-display text-xl font-extrabold">{{ g.name }}</h3>
          <p class="relative mt-2 line-clamp-3 text-sm text-forest/60">{{ g.description }}</p>
          <p v-if="g.mode_label" class="relative mt-2 line-clamp-2 text-xs font-semibold text-forest">{{ g.mode_label }}</p>
          <div class="relative mt-5 flex items-center justify-between">
            <span class="text-xs font-bold text-forest/50">{{ g.participant_count }} inscrit{{ g.participant_count > 1 ? 's' : '' }}</span>
            <span :class="['chip', g.published ? 'bg-forest text-lime' : 'bg-mint text-forest']">{{ g.published ? 'Tirage publié' : g.format_label }}</span>
          </div>
        </RouterLink>
      </div>
    </section>

    <!-- Jeu d'invisibilité (Santa Secret) — volet mis en avant -->
    <section v-if="data?.invisibility" class="relative overflow-hidden bg-forest py-24">
      <div class="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-lime/15 blur-3xl" />
      <div class="pointer-events-none absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-flame/15 blur-3xl" />
      <div class="container-x relative">
        <div class="mx-auto max-w-3xl text-center">
          <span v-reveal class="eyebrow border border-lime/40 bg-white/5 !text-lime">Le grand jeu mystère de fin d'année</span>
          <h2 v-reveal="80" class="font-display mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            Jeu d'invisibilité
            <span class="mt-1 block text-2xl font-extrabold tracking-wide text-lime sm:text-3xl">(SANTA SECRET)</span>
          </h2>
          <p v-reveal="140" class="mx-auto mt-4 max-w-xl text-white/70">
            Chaque participant offre anonymement un cadeau à un collègue tiré au sort — et en reçoit un d'un autre collègue mystère.
            Personne ne sait qui offre à qui… jusqu'à la distribution des cadeaux{{ data.invisibility.giftDate ? ` le ${formatDate(data.invisibility.giftDate, { weekday: 'long', day: 'numeric', month: 'long' })}` : '' }} !
          </p>
        </div>
        <div v-reveal="200" class="mx-auto mt-10 grid max-w-3xl gap-4 sm:grid-cols-3">
          <div class="rounded-3xl border border-white/10 bg-white/5 p-5 text-center backdrop-blur">
            <p class="font-display text-3xl">🎁</p>
            <p class="mt-2 font-display text-sm font-extrabold text-white">1. Inscrivez-vous</p>
            <p class="mt-1 text-xs text-white/60">Renseignez vos préférences cadeaux : taille, pointure, idées.</p>
          </div>
          <div class="rounded-3xl border border-lime/40 bg-lime/10 p-5 text-center backdrop-blur">
            <p class="font-display text-3xl">🏺</p>
            <p class="mt-2 font-display text-sm font-extrabold text-lime">2. Tirez votre invisible</p>
            <p class="mt-1 text-xs text-white/60">Après le tirage, l'urne animée vous révèle votre collègue mystère.</p>
          </div>
          <div class="rounded-3xl border border-white/10 bg-white/5 p-5 text-center backdrop-blur">
            <p class="font-display text-3xl">🎉</p>
            <p class="mt-2 font-display text-sm font-extrabold text-white">3. Offrez en secret</p>
            <p class="mt-1 text-xs text-white/60">Distribution des cadeaux{{ data.invisibility.giftDate ? ` le ${formatDate(data.invisibility.giftDate, { day: 'numeric', month: 'long' })}` : '' }} — suspens garanti.</p>
          </div>
        </div>
        <div v-reveal="260" class="mt-10 flex flex-col items-center gap-3">
          <div class="flex items-center gap-2.5 rounded-full border border-lime/40 bg-white/5 px-5 py-2">
            <span class="relative flex h-2.5 w-2.5">
              <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-75" />
              <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-lime" />
            </span>
            <span class="font-display text-lg font-extrabold text-lime"><AnimatedNumber :value="data.invisibility.registered || 0" /></span>
            <span class="text-sm font-semibold text-white/70">inscrit{{ data.invisibility.registered > 1 ? 's' : '' }} au jeu</span>
          </div>
          <RouterLink :to="loggedIn ? '/espace' : '/inscription'" class="group relative inline-flex items-center gap-3 overflow-hidden rounded-full bg-lime px-8 py-4 font-display text-base font-extrabold text-forest shadow-xl shadow-lime/20 transition hover:scale-105">
            <span>{{ loggedIn ? 'Rejoindre le jeu depuis mon espace' : data.invisibility.open ? 'Participer au Santa Secret' : 'Découvrir le jeu' }}</span>
            <span class="transition group-hover:translate-x-1">→</span>
          </RouterLink>
          <p v-if="data.invisibility.open && data.invisibility.deadline" class="text-xs font-semibold text-lime/80">
            Inscriptions jusqu'au {{ formatDate(data.invisibility.deadline, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }}
          </p>
          <p v-else-if="!data.invisibility.open" class="text-xs font-semibold text-white/50">Les inscriptions sont closes — le tirage approche…</p>
        </div>
      </div>
    </section>

    <!-- Match de football DSD vs DPEX : effectifs publics (noms uniquement) -->
    <section v-if="data?.footballRosters" class="relative overflow-hidden bg-gradient-to-b from-white to-mint py-24">
      <div class="container-x">
        <div v-reveal class="mx-auto max-w-2xl text-center">
          <span class="eyebrow bg-white">Match de football</span>
          <h2 class="section-title mt-4">DSD <span class="text-flame">vs</span> DPEX</h2>
          <p class="mt-3 text-forest/60">
            Le grand match de fin d'année, chez les hommes comme chez les femmes.
            <template v-if="data.settings?.football_match_date">Coup d'envoi le {{ formatDate(data.settings.football_match_date, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }}<template v-if="data.settings?.football_location"> — {{ data.settings.football_location }}</template>.</template>
          </p>
        </div>
        <div class="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div v-for="(r, i) in data.footballRosters" :key="r.key" v-reveal="i * 90" :class="['card animate-pop', r.team === 'DSD' ? 'border-t-4 border-t-forest' : 'border-t-4 border-t-flame']">
            <div class="flex items-center justify-between">
              <h3 class="font-display font-extrabold">{{ r.label }}</h3>
              <span class="chip bg-mint px-2.5 py-1 text-xs font-bold text-forest">{{ r.count }} {{ r.sex === 'F' ? 'joueuse' : 'joueur' }}{{ r.count > 1 ? 's' : '' }}</span>
            </div>
            <ul v-if="r.players.length" class="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
              <li v-for="p in r.players" :key="p.id" class="flex items-center gap-2 text-sm text-forest/80">
                <span :class="['h-1.5 w-1.5 shrink-0 rounded-full', r.team === 'DSD' ? 'bg-forest' : 'bg-flame']" />{{ p.name }}
              </li>
            </ul>
            <p v-else class="mt-3 text-xs italic text-forest/40">{{ r.sex === 'F' ? 'Aucune joueuse inscrite' : 'Aucun joueur inscrit' }} pour le moment.</p>
          </div>
        </div>
        <p v-reveal class="mt-8 text-center text-sm text-forest/60">
          Envie de fouler la pelouse ?
          <RouterLink :to="loggedIn ? '/espace' : '/inscription'" class="font-bold text-flame hover:underline">{{ loggedIn ? 'Rejoignez le match depuis votre espace' : 'Inscrivez-vous au match' }} →</RouterLink>
        </p>
      </div>
    </section>

    <section class="relative overflow-hidden bg-mint py-24">
      <div class="container-x">
        <div v-reveal class="mx-auto max-w-2xl text-center">
          <span class="eyebrow bg-white">Le parcours</span>
          <h2 class="section-title mt-4">De l’inscription <span class="text-flame">au podium</span></h2>
        </div>
        <ol class="relative mt-16 grid gap-6 md:grid-cols-4">
          <div class="absolute left-0 right-0 top-8 hidden h-1 rounded-full bg-gradient-to-r from-lime via-flame to-forest md:block" />
          <li v-for="(step, i) in steps" :key="step.title" v-reveal="i * 120" class="relative rounded-3xl bg-white p-6 shadow-soft">
            <span class="relative -mt-12 mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-forest font-display text-xl font-extrabold text-lime shadow-soft ring-8 ring-mint">{{ i + 1 }}</span>
            <h3 class="font-display text-lg font-extrabold">{{ step.title }}</h3>
            <p class="mt-2 text-sm text-forest/60">{{ step.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <section class="container-x py-24">
      <div v-reveal class="relative overflow-hidden rounded-[2.5rem] bg-forest px-6 py-14 text-white sm:px-14">
        <div class="pointer-events-none absolute -right-20 -top-20 h-80 w-80 animate-spin-slow rounded-full border-[40px] border-lime/10" />
        <div class="pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-flame/30 blur-3xl" />
        <div class="relative grid items-center gap-10 lg:grid-cols-2">
          <div>
            <span class="chip bg-lime text-forest">Grande finale</span>
            <h2 class="mt-5 font-display text-4xl font-extrabold sm:text-6xl">30 DÉCEMBRE <span class="text-lime">2026</span></h2>
            <p class="mt-4 max-w-md text-white/70">Finales de toutes les disciplines et remise des récompenses lors des festivités de fin d’année{{ s.final_location ? ` · ${s.final_location}` : '' }}.</p>
          </div>
          <div class="flex flex-col items-start gap-6 lg:items-end">
            <CountdownTimer :target="finalTarget" dark />
            <RouterLink to="/competitions" class="btn-primary">Suivre les compétitions</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <section v-if="data?.notifications?.length" class="container-x pb-8">
      <div class="mb-8 flex items-end justify-between">
        <h2 v-reveal class="section-title text-3xl sm:text-4xl">Dernières actualités</h2>
        <RouterLink to="/actualites" class="text-sm font-bold text-flame hover:underline">Tout voir →</RouterLink>
      </div>
      <div class="grid gap-4 md:grid-cols-3">
        <article v-for="(n, i) in data.notifications.slice(0, 3)" :key="n.id" v-reveal="i * 80" class="card card-hover">
          <span class="chip bg-flame-100 text-flame-600">{{ newsTypes[n.type] || 'Info' }}</span>
          <h3 class="mt-3 font-display text-lg font-extrabold">{{ n.title }}</h3>
          <p class="mt-1 text-sm text-forest/60">{{ n.message }}</p>
          <p class="mt-3 text-xs font-semibold text-forest/40">{{ timeAgo(n.created_at) }}</p>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import HeroDecor from '../components/HeroDecor.vue'
import CountdownTimer from '../components/CountdownTimer.vue'
import AnimatedNumber from '../components/AnimatedNumber.vue'
import GameIcon from '../components/GameIcon.vue'
import { loadOverview, participantAuth, site } from '../store'
import { formatDate, timeAgo } from '../utils'

const loggedIn = computed(() => participantAuth.loggedIn)

// rafraîchissement léger : le compteur d'inscrits du Santa Secret reste à jour en direct
let refreshTimer
onMounted(() => { refreshTimer = setInterval(() => loadOverview(true), 30000) })
onBeforeUnmount(() => clearInterval(refreshTimer))

const data = computed(() => site.data)
const s = computed(() => data.value?.settings || {})
const reg = computed(() => data.value?.registration || { open: false })
const games = computed(() => data.value?.games || [])
const titleWords = computed(() => (s.value.event_tagline || 'Place à la compétition !').split(' '))
const finalTarget = computed(() => `${s.value.final_date || '2026-12-30'}T08:00:00`)
const deadlineLabel = computed(() => {
  const v = reg.value.deadline || s.value.registration_deadline
  return v ? formatDate(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '14 décembre 2026'
})
const startLabel = computed(() => {
  const v = s.value.competition_start
  return v ? formatDate(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'jeudi 17 décembre 2026'
})
const palette = ['bg-lime text-forest', 'bg-forest text-lime', 'bg-flame text-white']
const newsTypes = { draw: 'Tirage', result: 'Résultat', schedule: 'Calendrier', registration: 'Inscriptions', info: 'Info' }

// déroulement des jeux — édition 2026 (jamais les week-ends, pause le 25, jeudis en demi-journée)
const timeline = [
  { day: '18', date: 'Vendredi 18 décembre', title: 'Clôture des inscriptions jeux', text: 'Les inscriptions aux jeux et concours sont closes — seul le match de football reste ouvert.', cls: 'bg-forest/10 text-forest', accent: 'text-forest/50' },
  { day: '21', date: 'Lundi 21 décembre', title: 'Proclamation du programme & coup d\'envoi', text: 'Publication officielle des tableaux, début des compétitions — et ouverture du tirage d\'invisibilité !', cls: 'bg-forest text-lime', accent: 'text-forest' },
  { day: '23', date: 'Mercredi 23 décembre', title: 'Dispatching Call of Duty', text: 'La grande partie de dispatching départage les 20 joueurs et désigne les 4 hôtes.', cls: 'bg-flame text-white', accent: 'text-flame' },
  { day: '24', date: 'Jeudi 24 décembre (demi-journée)', title: 'Fin de la draft CoD à midi', text: 'Les 4 hôtes complètent leurs équipes de 5 — matchs du matin uniquement.', cls: 'bg-lime text-forest', accent: 'text-forest' },
  { day: '25', date: 'Vendredi 25 décembre', title: 'Pause — jour férié', text: 'Aucune compétition. Joyeux Noël !', cls: 'bg-mint text-forest/40', accent: 'text-forest/40' },
  { day: '28', date: 'Lundi 28 & mardi 29 décembre', title: 'Matchs Call of Duty & dernières confrontations', text: 'Les équipes CoD s\'affrontent par branches — et le mardi, match de football DSD vs DPEX !', cls: 'bg-flame text-white', accent: 'text-flame' },
  { day: '30', date: 'Mercredi 30 décembre', title: 'Finales, podiums & récompenses', text: 'Toutes les finales dont celle de Call of Duty, la proclamation des champions et la remise des récompenses.', cls: 'bg-forest text-lime ring-4 ring-flame/40', accent: 'text-flame' }
]

const stats = computed(() => [
  { label: 'Participants', value: data.value?.participants || 0, cls: 'text-forest' },
  { label: 'Disciplines', value: games.value.length, cls: 'text-flame' },
  { label: 'Inscriptions', value: games.value.reduce((n, g) => n + g.participant_count, 0), cls: 'text-forest' },
  { label: 'Finale', value: '30.12', cls: 'text-flame' }
])

const steps = [
  { title: 'Inscription', text: 'Une adresse e-mail, une fiche. Sélectionnez autant de jeux que vous le souhaitez.' },
  { title: 'Tirage au sort', text: 'L’organisation constitue les poules et les confrontations de chaque discipline.' },
  { title: 'Compétition', text: 'Suivez vos adversaires, les horaires, les résultats et les classements en direct.' },
  { title: 'Finales', text: 'Rendez-vous le 30 décembre 2026 pour les finales et la remise des récompenses.' }
]
</script>
