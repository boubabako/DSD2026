<template>
  <div class="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-forest text-white select-none">
    <!-- fond décoratif animé -->
    <div class="pointer-events-none absolute inset-0 overflow-hidden">
      <div class="absolute -left-32 -top-32 h-96 w-96 animate-float rounded-full bg-lime/10 blur-3xl" />
      <div class="absolute -bottom-32 -right-32 h-[30rem] w-[30rem] animate-float rounded-full bg-flame/10 blur-3xl" style="animation-delay: -3s" />
    </div>

    <ConfettiBurst v-if="confettiKey" :key="confettiKey" :count="220" />

    <div v-if="loading" class="relative m-auto text-center">
      <p class="animate-pulse font-display text-3xl font-extrabold">Préparation du bilan…</p>
    </div>
    <p v-else-if="error" class="relative m-auto max-w-lg text-center text-xl font-semibold text-flame">{{ error }}</p>

    <template v-else>
      <!-- barre de contrôle discrète -->
      <div class="relative z-10 flex items-center justify-between px-6 py-4 text-xs font-bold uppercase tracking-widest text-white/40 print:hidden">
        <span>TORONTO GAME 2026 — Bilan</span>
        <div class="flex items-center gap-4">
          <button v-if="slide?.printable" class="rounded-full bg-lime px-4 py-1.5 font-extrabold text-forest transition hover:scale-105" @click.stop="print">🖨 Imprimer / PDF</button>
          <span>{{ current + 1 }} / {{ slides.length }}</span>
          <button class="rounded-full border border-white/20 px-3 py-1 transition hover:bg-white/10" @click.stop="exit">✕ Quitter</button>
        </div>
      </div>

      <!-- diapo courante -->
      <transition name="slide-fade" mode="out-in" @after-enter="onSlideEnter">
        <div :key="current" class="relative z-10 flex-1 overflow-y-auto px-8 pb-16 text-center" @click="next">
          <div class="mx-auto flex min-h-full w-full flex-col items-center justify-center py-4">

          <!-- ═══ TITRE ═══ -->
          <template v-if="slide.type === 'title'">
            <p class="animate-pop text-xl font-bold uppercase tracking-[0.4em] text-lime">Festivités de fin d'année</p>
            <h1 class="mt-6 animate-pop font-display text-[clamp(3rem,9vw,8rem)] font-extrabold leading-none" style="animation-delay:.2s">
              TORONTO<br /><span class="text-flame">GAME 2026</span>
            </h1>
            <p class="mt-8 animate-pop text-2xl font-semibold text-white/70" style="animation-delay:.5s">🏆 Bilan des compétitions 🏆</p>
          </template>

          <!-- ═══ CHIFFRES ═══ -->
          <template v-else-if="slide.type === 'stats'">
            <h2 class="font-display text-4xl font-extrabold text-lime sm:text-5xl">Une édition exceptionnelle</h2>
            <div class="mt-12 grid grid-cols-2 gap-6 lg:grid-cols-4">
              <div v-for="(s, i) in statCards" :key="s.label" class="animate-pop rounded-3xl border-2 border-lime/20 bg-white/5 px-8 py-6 backdrop-blur" :style="{ animationDelay: `${i * 0.25}s` }">
                <p class="font-display text-[clamp(2.5rem,5vw,4.5rem)] font-extrabold text-lime"><AnimatedNumber :value="s.value" /></p>
                <p class="mt-1 text-sm font-bold uppercase tracking-widest text-white/60">{{ s.label }}</p>
              </div>
            </div>
          </template>

          <!-- ═══ POLYVALENTS 5+ JEUX ═══ -->
          <template v-else-if="slide.type === 'polyvalents'">
            <h2 class="font-display text-4xl font-extrabold text-lime sm:text-5xl">🦾 Les plus polyvalents</h2>
            <p class="mt-4 max-w-2xl text-lg text-white/70">Ils se sont inscrits à <strong class="text-lime">au moins 5 jeux</strong> — un engagement exceptionnel !</p>
            <div v-if="data.polyvalents?.length" class="mt-10 grid w-full max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div v-for="(p, i) in data.polyvalents" :key="p.id" class="animate-pop flex items-center justify-between gap-3 rounded-3xl border-2 border-lime/30 bg-white/5 px-5 py-4 backdrop-blur" :style="{ animationDelay: `${i * 0.12}s` }">
                <p class="min-w-0 truncate font-display text-xl font-extrabold">{{ p.name }}</p>
                <span class="shrink-0 rounded-full bg-lime px-3 py-1 font-display text-lg font-extrabold text-forest">{{ p.count }}</span>
              </div>
            </div>
            <p v-else class="mt-10 animate-pop text-xl text-white/60">Aucun participant inscrit à 5 jeux ou plus.</p>
          </template>

          <!-- ═══ PARTICIPATION PAR JEU ═══ -->
          <template v-else-if="slide.type === 'perGame'">
            <h2 class="font-display text-4xl font-extrabold text-lime sm:text-5xl">La participation par discipline</h2>
            <div class="mt-10 w-full max-w-4xl space-y-3 text-left">
              <div v-for="(g, i) in data.perGame" :key="g.name" class="flex items-center gap-4">
                <span class="w-44 shrink-0 truncate text-right text-sm font-extrabold uppercase tracking-wide">{{ g.name }}</span>
                <div class="h-8 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div class="flex h-full items-center rounded-full bg-gradient-to-r from-lime to-flame pl-3 text-sm font-extrabold text-forest transition-all duration-1000"
                       :style="{ width: barWidth(g.count), transitionDelay: `${i * 0.12}s` }">{{ g.count }}</div>
                </div>
              </div>
            </div>
          </template>

          <!-- ═══ GLADIATEURS ═══ -->
          <template v-else-if="slide.type === 'gladiators'">
            <h2 class="font-display text-4xl font-extrabold text-lime sm:text-5xl">⚔️ Les gladiateurs de l'édition</h2>
            <p class="mt-4 max-w-2xl text-lg text-white/70">Ils sont en finale dans <strong class="text-lime">plusieurs jeux</strong> — une performance remarquable !</p>
            <div v-if="data.multiFinalists.length" class="mt-10 grid w-full max-w-4xl gap-4 sm:grid-cols-2">
              <div v-for="(f, i) in data.multiFinalists" :key="f.id" class="animate-pop rounded-3xl border-2 border-lime/30 bg-white/5 p-5 backdrop-blur" :style="{ animationDelay: `${i * 0.2}s` }">
                <p class="font-display text-2xl font-extrabold">{{ f.name }}</p>
                <p class="mt-2 text-sm font-semibold text-lime">{{ f.games.join(' · ') }}</p>
              </div>
            </div>
            <p v-else class="mt-10 animate-pop text-xl text-white/60">Aucun participant n'est encore en finale dans plusieurs jeux — les finales décideront !</p>
          </template>

          <!-- ═══ JEU — VAINQUEUR ═══ -->
          <template v-else-if="slide.type === 'game-won'">
            <p class="text-lg font-bold uppercase tracking-[0.3em] text-lime">{{ slide.game.name }}</p>
            <div class="mt-8 flex items-end justify-center gap-6">
              <div v-if="slide.game.podium.second" class="animate-pop rounded-t-3xl bg-white/10 px-6 pb-4 pt-6" style="animation-delay:.4s">
                <p class="text-4xl">🥈</p>
                <p class="mt-2 max-w-[10rem] truncate font-display text-xl font-extrabold">{{ slide.game.podium.second }}</p>
                <p class="mt-3 font-display text-3xl font-extrabold text-white/40">2<sup>e</sup></p>
              </div>
              <div class="animate-pop rounded-t-3xl bg-gradient-to-b from-lime/30 to-lime/5 px-8 pb-4 pt-8 ring-2 ring-lime" style="animation-delay:.1s">
                <p class="text-6xl">🥇</p>
                <p class="mt-2 max-w-[14rem] font-display text-3xl font-extrabold text-lime">{{ slide.game.podium.first }}</p>
                <p class="mt-4 font-display text-5xl font-extrabold text-lime/60">1<sup>er</sup></p>
              </div>
              <div v-if="slide.game.podium.third" class="animate-pop rounded-t-3xl bg-white/10 px-6 pb-4 pt-5" style="animation-delay:.7s">
                <p class="text-4xl">🥉</p>
                <p class="mt-2 max-w-[10rem] truncate font-display text-lg font-extrabold">{{ slide.game.podium.third }}</p>
                <p class="mt-2 font-display text-2xl font-extrabold text-white/40">3<sup>e</sup></p>
              </div>
            </div>
            <p class="mt-8 animate-pop font-display text-2xl font-extrabold text-flame" style="animation-delay:.9s">👏 CHAMPION{{ slide.game.podium.first && /e\b/.test(slide.game.podium.first) ? '' : '' }} DE {{ slide.game.name }} 👏</p>
          </template>

          <!-- ═══ JEU — FINALISTES ═══ -->
          <template v-else-if="slide.type === 'game-finalists'">
            <p class="text-lg font-bold uppercase tracking-[0.3em] text-lime">{{ slide.game.name }}</p>
            <h2 class="mt-4 font-display text-5xl font-extrabold">LA FINALE</h2>

            <!-- finale à 4 joueurs (tables : ludo, 8 américain) — 2 colonnes de joueurs, VS dans sa colonne centrale -->
            <div v-if="slide.game.finalists.length >= 3" class="mt-10 grid w-full max-w-4xl grid-cols-[1fr_auto_1fr] items-stretch gap-x-4">
              <div class="grid content-between gap-4">
                <div v-for="(f, i) in slide.game.finalists.filter((_, x) => x % 2 === 0)" :key="f.id" class="animate-pop flex flex-1 flex-col justify-center rounded-3xl border-2 border-lime/30 bg-white/5 px-6 py-6 backdrop-blur" :style="{ animationDelay: `${0.15 + i * 0.18}s` }">
                  <p class="font-display text-2xl font-extrabold leading-snug">{{ f.name }}</p>
                </div>
              </div>
              <div class="flex items-center">
                <span class="animate-pop grid h-20 w-20 place-items-center rounded-full bg-flame font-display text-2xl font-extrabold text-white shadow-2xl ring-4 ring-forest" style="animation-delay:.7s">VS</span>
              </div>
              <div class="grid content-between gap-4">
                <div v-for="(f, i) in slide.game.finalists.filter((_, x) => x % 2 === 1)" :key="f.id" class="animate-pop flex flex-1 flex-col justify-center rounded-3xl border-2 border-lime/30 bg-white/5 px-6 py-6 backdrop-blur" :style="{ animationDelay: `${0.35 + i * 0.18}s` }">
                  <p class="font-display text-2xl font-extrabold leading-snug">{{ f.name }}</p>
                </div>
              </div>
            </div>

            <!-- duel classique — VS entre les deux camps -->
            <div v-else class="mt-10 grid w-full max-w-5xl grid-cols-1 items-center gap-6 sm:grid-cols-[1fr_auto_1fr]">
              <div v-if="slide.game.finalists[0]" class="animate-pop rounded-3xl border-2 border-lime/30 bg-white/5 px-8 py-8 backdrop-blur" style="animation-delay:.2s">
                <template v-if="slide.game.finalists[0].members">
                  <p v-for="m in slide.game.finalists[0].members" :key="m.id" :class="m.captain ? 'font-display text-3xl font-extrabold leading-snug' : 'mt-1.5 text-lg font-semibold text-white/60'">
                    {{ m.name }} <span v-if="m.captain && slide.game.finalists[0].members.length > 1" class="ml-1 align-middle text-xs font-bold uppercase tracking-wider text-lime">· capitaine</span>
                  </p>
                </template>
                <p v-else class="font-display text-3xl font-extrabold">{{ slide.game.finalists[0].name }}</p>
              </div>
              <span v-if="slide.game.finalists.length >= 2" class="animate-pop font-display text-6xl font-extrabold text-flame" style="animation-delay:.5s">VS</span>
              <div v-if="slide.game.finalists[1]" class="animate-pop rounded-3xl border-2 border-lime/30 bg-white/5 px-8 py-8 backdrop-blur" style="animation-delay:.5s">
                <template v-if="slide.game.finalists[1].members">
                  <p v-for="m in slide.game.finalists[1].members" :key="m.id" :class="m.captain ? 'font-display text-3xl font-extrabold leading-snug' : 'mt-1.5 text-lg font-semibold text-white/60'">
                    {{ m.name }} <span v-if="m.captain && slide.game.finalists[1].members.length > 1" class="ml-1 align-middle text-xs font-bold uppercase tracking-wider text-lime">· capitaine</span>
                  </p>
                </template>
                <p v-else class="font-display text-3xl font-extrabold">{{ slide.game.finalists[1].name }}</p>
              </div>
            </div>
            <p class="mt-10 animate-pop text-xl font-semibold text-white/60" style="animation-delay:.8s">🏁 Finale à venir — que le meilleur gagne !</p>
          </template>

          <!-- ═══ JEU — EN COURS ═══ -->
          <template v-else-if="slide.type === 'game-pending'">
            <p class="text-lg font-bold uppercase tracking-[0.3em] text-lime">{{ slide.game.name }}</p>
            <p class="mt-8 font-display text-4xl font-extrabold text-white/70">Compétition en cours</p>
            <p class="mt-4 text-lg text-white/50">La finale n'est pas encore connue — elle se joue peut-être en ce moment même !</p>
          </template>

          <!-- ═══ INVISIBILITÉ ═══ -->
          <template v-else-if="slide.type === 'invisibility'">
            <p class="text-7xl animate-wiggle">🎁</p>
            <h2 class="mt-6 font-display text-5xl font-extrabold text-lime">Le jeu d'invisibilité</h2>
            <p class="mt-10 font-display text-[clamp(3rem,8vw,6rem)] font-extrabold"><AnimatedNumber :value="data.totals.invisibility" /></p>
            <p class="mt-2 text-xl font-semibold text-white/70">participants se sont offert des cadeaux en secret</p>
            <p class="mt-8 animate-pop rounded-full border border-lime/30 bg-lime/10 px-8 py-3 text-lg font-bold" style="animation-delay:.6s">Merci à tous les invisibles généreux ! ✨</p>
          </template>

          <!-- ═══ CHAMPIONS DPEX — TREICHVILLE ═══ -->
          <template v-else-if="slide.type === 'dpex'">
            <p class="animate-pop text-6xl">🏆</p>
            <h2 class="mt-4 animate-pop font-display text-4xl font-extrabold text-lime sm:text-5xl" style="animation-delay:.15s">Nos champions DPEX</h2>
            <p class="mt-3 animate-pop text-lg font-bold uppercase tracking-[0.3em] text-flame" style="animation-delay:.3s">Site de Treichville — récompense des premiers</p>
            <div class="mt-8 grid w-full max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div v-for="(w, i) in DPEX_WINNERS" :key="w.game" class="animate-pop rounded-3xl border-2 border-lime/30 bg-white/5 px-5 py-4 backdrop-blur" :style="{ animationDelay: `${0.3 + i * 0.12}s` }">
                <p class="text-xs font-bold uppercase tracking-widest text-white/50">{{ w.game }}</p>
                <p class="mt-1 font-display text-2xl font-extrabold text-lime">{{ w.name }}</p>
              </div>
            </div>
            <p class="mt-8 animate-pop text-lg font-semibold text-white/70" style="animation-delay:1.5s">👏 Félicitations à nos vainqueurs — seuls les premiers sont récompensés ! 👏</p>
          </template>

          <!-- ═══ FOOTBALL DSD/DPEX ═══ -->
          <template v-else-if="slide.type === 'football'">
            <p class="text-6xl animate-wiggle">⚽</p>
            <h2 class="mt-4 font-display text-4xl font-extrabold text-lime sm:text-5xl">DSD ⚡ DPEX — le match de l'amitié</h2>
            <div class="mt-8 max-w-3xl space-y-4 text-lg leading-relaxed text-white/80">
              <p class="animate-pop" style="animation-delay:.2s">Faute de joueurs suffisants, hommes et femmes ont été <strong class="text-lime">mélangés dans un même match</strong> — un moment de sport et de fraternité inoubliable.</p>
              <p class="animate-pop" style="animation-delay:.5s">🎖 <strong>Chaque joueur et joueuse recevra une médaille.</strong></p>
              <p class="animate-pop" style="animation-delay:.8s">🏆 Le trophée reste à Toronto, <strong class="text-flame">dédié au DGA</strong> — une revanche sera reprogrammée pour déterminer qui repartira avec !</p>
            </div>
            <p class="mt-8 animate-pop rounded-full bg-lime px-8 py-3 font-display text-xl font-extrabold text-forest" style="animation-delay:1.1s">{{ data.footballers.length }} médaillés à honorer</p>
          </template>

          <!-- ═══ PALMARÈS IMPRIMABLE ═══ -->
          <template v-else-if="slide.type === 'winners'">
            <div class="print-area w-full max-w-4xl">
              <h2 class="font-display text-4xl font-extrabold text-lime print:text-black">🏆 Palmarès complet</h2>
              <table class="mt-8 w-full border-collapse overflow-hidden rounded-2xl text-left text-lg">
                <thead><tr class="bg-lime/20 text-sm uppercase tracking-widest text-lime print:text-black">
                  <th class="px-4 py-3">Discipline</th><th class="px-4 py-3">🥇 Champion</th><th class="px-4 py-3">🥈 2e</th><th class="px-4 py-3">🥉 3e</th>
                </tr></thead>
                <tbody>
                  <tr v-for="o in data.outcomes" :key="o.name" class="border-t border-white/10">
                    <td class="px-4 py-2.5 font-extrabold">{{ o.name }}</td>
                    <td class="px-4 py-2.5 font-bold text-lime">{{ o.podium?.first || (o.state === 'finalists' ? 'Finale à jouer' : '—') }}</td>
                    <td class="px-4 py-2.5">{{ o.podium?.second || '—' }}</td>
                    <td class="px-4 py-2.5">{{ o.podium?.third || '—' }}</td>
                  </tr>
                </tbody>
              </table>
              <p class="mt-4 text-sm text-white/40 print:text-black/60">Palmarès arrêté au {{ generatedLabel }} — Festivités TORONTO GAME 2026</p>
            </div>
          </template>

          <!-- ═══ MÉDAILLÉS IMPRIMABLE ═══ -->
          <template v-else-if="slide.type === 'medalists'">
            <div class="print-area w-full max-w-4xl">
              <h2 class="font-display text-4xl font-extrabold text-lime print:text-black">🎖 Les médaillés DSD ⚡ DPEX</h2>
              <p class="mt-3 text-white/60 print:text-black/70">Chaque joueur et joueuse du match mixte reçoit une médaille — le trophée reste à Toronto, dédié au DGA.</p>
              <div class="mt-8 columns-2 gap-8 text-left text-lg sm:columns-3">
                <p v-for="f in data.footballers" :key="f.name + f.team" :class="['break-inside-avoid border-b py-1.5', f.played ? 'border-lime/40 font-extrabold text-lime print:font-extrabold' : 'border-white/10 font-semibold text-white/60 print:text-black/50']">
                  {{ f.played ? '🎖 ' : '' }}{{ f.name }} <span class="ml-1 text-xs font-bold opacity-60">{{ f.team }}{{ f.sex === 'F' ? ' · F' : '' }}</span>
                </p>
                <p v-if="!data.footballers.length" class="text-white/50">Liste à compléter — inscriptions football en cours.</p>
              </div>
              <p class="mt-4 text-sm font-semibold text-lime print:text-black">🎖 = a réellement joué le match mixte — médaille assurée</p>
              <p class="mt-4 text-sm text-white/40 print:text-black/60">Festivités TORONTO GAME 2026 — Match de l'amitié DSD ⚡ DPEX</p>
            </div>
          </template>

          <!-- ═══ CLÔTURE ═══ -->
          <template v-else-if="slide.type === 'closing'">
            <p class="animate-pop text-7xl">🎉</p>
            <h2 class="mt-6 animate-pop font-display text-[clamp(2rem,6vw,5rem)] font-extrabold uppercase leading-tight" style="animation-delay:.2s">Merci à tous pour votre<br />participation et votre implication</h2>
            <p class="mt-10 max-w-3xl animate-pop text-2xl font-semibold leading-relaxed text-lime" style="animation-delay:.5s">
              Merci à nos responsables pour ce moment de jeux<br />et pour la fête de ce jour — <span class="text-flame">30 décembre 2026</span>
            </p>
            <p class="mt-10 animate-pop font-display text-3xl font-extrabold text-white" style="animation-delay:.8s">Rendez-vous en 2027 🏆</p>
            <p class="mt-4 animate-pop text-lg text-white/50" style="animation-delay:1s">TORONTO GAME — Festivités de fin d'année</p>
          </template>
          </div>
        </div>
      </transition>

      <!-- zones de navigation -->
      <button class="absolute left-0 top-0 z-20 h-full w-1/6 cursor-w-resize opacity-0 print:hidden" aria-label="précédent" @click.stop="prev" />
      <button class="absolute right-0 top-0 z-20 h-full w-1/6 cursor-e-resize opacity-0 print:hidden" aria-label="suivant" @click.stop="next" />
      <div class="relative z-10 flex items-center justify-center gap-2 pb-5 print:hidden">
        <button class="rounded-full border border-white/20 px-5 py-2 text-sm font-bold transition hover:bg-white/10" @click.stop="prev">← Précédent</button>
        <div class="flex gap-1.5">
          <span v-for="(s, i) in slides" :key="i" :class="['h-2 rounded-full transition-all', i === current ? 'w-6 bg-lime' : 'w-2 bg-white/20 cursor-pointer']" @click.stop="current = i" />
        </div>
        <button class="rounded-full bg-lime px-5 py-2 text-sm font-extrabold text-forest transition hover:scale-105" @click.stop="next">Suivant →</button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AnimatedNumber from '../../components/AnimatedNumber.vue'
import ConfettiBurst from '../../components/ConfettiBurst.vue'
import { api } from '../../api'

const router = useRouter()
// champions DPEX du site de Treichville — récompenses internes des premiers
// (liste établie par l'organisation, indépendante des résultats saisis sur la plateforme)
const DPEX_WINNERS = [
  { game: 'Babifoot', name: 'Mme KASSI' },
  { game: 'NFS / Blur / Crash', name: 'ALLA' },
  { game: 'Tekken', name: 'Christian' },
  { game: 'Ludo', name: 'Mme KASSI' },
  { game: 'Awalé', name: 'ADOLPHE' },
  { game: 'Scrabble', name: 'ADOLPHE' },
  { game: '8 Américain', name: 'GUILLAUME' },
  { game: 'Jeu de dames', name: 'SYLVAIN' },
  { game: 'PES', name: 'CARL' }
]
const data = ref(null)
const loading = ref(true)
const error = ref('')
const current = ref(0)
const confettiKey = ref('')
const barsReady = ref(false)
const print = () => globalThis.window.print()

const slides = computed(() => {
  if (!data.value) return []
  const list = [
    { type: 'title' },
    { type: 'stats' },
    { type: 'perGame' },
    { type: 'polyvalents' },
    { type: 'gladiators' }
  ]
  for (const g of data.value.outcomes) {
    if (g.state === 'won') list.push({ type: 'game-won', game: g })
    else if (g.state === 'finalists') list.push({ type: 'game-finalists', game: g })
    else list.push({ type: 'game-pending', game: g })
  }
  list.push(
    { type: 'invisibility' },
    { type: 'dpex' },
    { type: 'football' },
    { type: 'winners', printable: true },
    { type: 'medalists', printable: true },
    { type: 'closing' }
  )
  return list
})

const slide = computed(() => slides.value[current.value])
const statCards = computed(() => data.value ? [
  { label: 'Participants', value: data.value.totals.participants },
  { label: 'Disciplines', value: data.value.totals.games },
  { label: 'Rencontres jouées', value: data.value.totals.encounters },
  { label: 'Multi-compétiteurs', value: data.value.totals.multiGame }
] : [])
const generatedLabel = computed(() => data.value ? new Date(data.value.generatedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '')

function barWidth(count) {
  const max = Math.max(...data.value.perGame.map((g) => g.count), 1)
  return barsReady.value ? `${Math.max(8, (count / max) * 100)}%` : '0%'
}
function next() { if (current.value < slides.value.length - 1) current.value++ }
function prev() { if (current.value > 0) current.value-- }
function exit() { router.push({ name: 'admin-dashboard' }) }

function onSlideEnter() {
  barsReady.value = false
  requestAnimationFrame(() => requestAnimationFrame(() => { barsReady.value = true }))
  // confettis sur le titre et les victoires
  if (slide.value && (slide.value.type === 'title' || slide.value.type === 'game-won' || slide.value.type === 'dpex' || slide.value.type === 'closing')) {
    confettiKey.value = `${current.value}-${Date.now()}`
  } else confettiKey.value = ''
}

function onKey(e) {
  if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); next() }
  else if (['ArrowLeft', 'ArrowUp', 'PageDown-x', 'PageUp'].includes(e.key)) { e.preventDefault(); prev() }
  else if (e.key === 'Escape') exit()
  else if (e.key === 'Home') current.value = 0
  else if (e.key === 'End') current.value = slides.value.length - 1
}

onMounted(async () => {
  try {
    data.value = await api.get('/admin/presentation')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
  globalThis.window.addEventListener('keydown', onKey)
  // confettis d'ouverture
  setTimeout(onSlideEnter, 100)
})
onBeforeUnmount(() => globalThis.window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.slide-fade-enter-active { transition: all .45s cubic-bezier(.22, 1, .36, 1); }
.slide-fade-leave-active { transition: all .25s ease; }
.slide-fade-enter-from { opacity: 0; transform: translateX(60px) scale(.97); }
.slide-fade-leave-to { opacity: 0; transform: translateX(-40px) scale(.98); }

@media print {
  .print\:hidden { display: none !important; }
  div[class*='fixed'] { position: static !important; background: white !important; color: black !important; }
  .print-area { color: black !important; }
  .print-area * { color: black !important; border-color: #ddd !important; }
  .print-area table { font-size: 12pt; }
  .print-area thead tr { background: #eee !important; }
}
</style>
