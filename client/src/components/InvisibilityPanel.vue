<template>
  <section class="card relative overflow-hidden animate-pop !p-0">
    <!-- décor festif -->
    <div class="pointer-events-none absolute -right-10 -top-10 h-40 w-40 animate-spin-slow rounded-full border-[16px] border-lime/15" />
    <div class="pointer-events-none absolute -bottom-12 -left-12 h-36 w-36 rounded-full bg-flame/10 blur-xl" />

    <div class="relative border-b border-lime/30 bg-gradient-to-r from-forest via-forest to-[#0a5c35] p-5">
      <div class="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full bg-lime/20 blur-2xl" />
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-4">
          <span class="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-lime text-forest shadow-lg shadow-lime/30">
            <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /><path d="M12 8s-1.5-4-4-4-2.5 3 0 3h4M12 8s1.5-4 4-4 2.5 3 0 3h-4" /></svg>
          </span>
          <div>
            <h3 class="font-display text-xl font-extrabold text-white">Mon jeu d'invisibilité <span class="text-lime">(Santa Secret)</span></h3>
            <p class="text-xs text-white/60">Un cadeau, un collègue, beaucoup de mystère…</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span v-if="inv" class="chip flex items-center gap-1.5 border border-lime/40 bg-lime/15 px-3 py-1.5 text-xs font-bold text-lime">
            <span class="relative flex h-2 w-2">
              <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-75" />
              <span class="relative inline-flex h-2 w-2 rounded-full bg-lime" />
            </span>
            {{ inv.registeredCount ?? 0 }} inscrit{{ (inv.registeredCount ?? 0) > 1 ? 's' : '' }}
          </span>
          <span class="chip border border-lime/40 bg-white/10 px-3 py-1.5 text-xs font-bold text-lime">
            Distribution des cadeaux : {{ giftLabel }}
          </span>
        </div>
      </div>
    </div>

    <div class="relative p-5 sm:p-6">
      <div v-if="loading" class="h-40 animate-pulse rounded-2xl bg-mint" />

      <!-- Pas encore inscrit -->
      <template v-else-if="inv && !inv.registered">
        <div v-if="!inv.state.open" class="rounded-2xl bg-mint p-5 text-center text-sm text-forest/60">
          Les inscriptions au jeu d'invisibilité sont closes.
        </div>
        <div v-else class="text-center">
          <p class="font-display text-lg font-extrabold text-forest">Le grand jeu mystère de fin d'année t'attend !</p>
          <p class="mx-auto mt-1 max-w-md text-sm text-forest/60">
            Offre anonymement un cadeau à un collègue tiré au sort — et reçois-en un d'un autre collègue mystère. Personne ne sait qui offre à qui…
          </p>
          <button class="btn-flame mt-4" :disabled="busy" @click="register">
            {{ busy ? 'Inscription…' : "Rejoindre le jeu d'invisibilité (Santa Secret)" }}
          </button>
          <p class="mt-2 text-xs text-forest/40">Inscriptions jusqu'au {{ deadlineLabel }}</p>
        </div>
      </template>

      <!-- Inscrit : en attente du tirage -->
      <!-- Retardataire : acceptation obligatoire AVANT l'accès à l'urne -->
      <div v-else-if="inv && inv.registered && inv.mustAccept" class="animate-pop">
        <div class="rounded-3xl border-2 border-flame/40 bg-flame-100/40 p-5">
          <p class="font-display text-xl font-extrabold text-forest">Bienvenue dans le jeu d'invisibilité !</p>
          <p class="mt-1 text-sm text-forest/60">L'organisation vous a inscrit(e) : complétez ce formulaire une fois pour débloquer l'urne et tirer votre invisible.</p>
          <form class="mt-4 grid gap-3 sm:grid-cols-2" @submit.prevent="acceptLate">
            <div class="sm:col-span-2">
              <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Votre numéro de téléphone *</label>
              <input v-model="acceptForm.phone" class="input mt-1" placeholder="0700000000" required maxlength="15" />
            </div>
            <div>
              <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Taille de vêtement</label>
              <input v-model="acceptForm.clothingSize" class="input mt-1" placeholder="L, XL…" maxlength="10" />
            </div>
            <div>
              <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Pointure</label>
              <input v-model="acceptForm.shoeSize" class="input mt-1" placeholder="42…" maxlength="10" />
            </div>
            <div class="sm:col-span-2">
              <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Vos envies de cadeaux</label>
              <textarea v-model="acceptForm.wishlist" class="input mt-1" rows="2" placeholder="Un livre, un accessoire, une gourmandise…" maxlength="500" />
              <p class="mt-1 text-[11px] text-forest/40">Visibles uniquement par la personne qui vous gâtera.</p>
            </div>
            <label class="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-forest/10 bg-white p-3 sm:col-span-2" :class="acceptForm.accept ? '!border-lime' : ''">
              <input v-model="acceptForm.accept" type="checkbox" class="mt-0.5 h-5 w-5 accent-[#003B20]" />
              <span class="text-sm font-semibold text-forest/80">J'accepte de participer au jeu d'invisibilité : je m'engage à offrir un cadeau à la personne que je tirerai, et à garder le secret !</span>
            </label>
            <div class="sm:col-span-2">
              <button type="submit" class="btn-flame w-full" :disabled="acceptBusy || !acceptForm.accept || !acceptForm.phone">
                {{ acceptBusy ? 'Validation…' : 'Valider et accéder à l’urne →' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div v-else-if="inv && inv.registered && !inv.drawReady" class="rounded-2xl bg-mint p-4">
        <div class="flex items-center gap-3 text-sm text-forest/60">
          <span class="flex gap-1">
            <span v-for="i in 3" :key="i" class="h-2 w-2 animate-bounce rounded-full bg-forest/40" :style="{ animationDelay: `${i * 0.15}s` }" />
          </span>
          Tu es bien inscrit ! Le grand tirage n'a pas encore eu lieu — l'urne arrivera ici très bientôt.
        </div>
        <div v-if="inv.state.open" class="mt-3 border-t border-forest/10 pt-3 text-right">
          <button class="btn-ghost btn-sm !text-flame-600" :disabled="busy" @click="unregister">Se désinscrire</button>
        </div>
      </div>

      <!-- Inscrit : tirage prêt, pas encore révélé — URNE EN VERRE CANVAS -->
      <div v-else-if="inv && inv.registered && inv.drawReady && !inv.revealed" class="py-2 text-center">
        <template v-if="inv.hasAssignment">
          <div ref="wrapEl" class="urn-wrap" :class="{ dim: ticketShown }">
            <canvas ref="canvasEl" role="img" aria-label="Urne en verre remplie de tickets" />
            <!-- ticket qui sort de l'urne puis se déplie -->
            <div v-show="ticketShown" ref="ticketEl" class="urn-ticket">
              <div class="paper">
                <div class="sheet">
                  <small>Tu offres un cadeau à</small>
                  <strong ref="ticketNameEl" class="ticket-name">{{ receiverName }}</strong>
                  <em ref="ticketInfoEl" class="ticket-info">{{ receiverInfo }}</em>
                </div>
                <i ref="flapTopEl" class="flap t" /><i ref="flapBottomEl" class="flap b" /><i ref="bandEl" class="band" />
              </div>
            </div>
          </div>

          <p v-if="!animating" class="mt-2 text-sm text-forest/60">
            Regarde les tickets tourbillonner dans l'urne en verre : l'un d'eux porte le nom du collègue à qui tu offriras un cadeau…
          </p>
          <button v-if="!animating" class="btn-flame btn-lg mt-4 animate-pulse" :disabled="busy" @click="reveal">
            Tirer mon invisible
          </button>
          <p v-else class="mt-4 font-display text-lg font-extrabold text-flame animate-pulse">{{ animLabel }}</p>
        </template>
        <div v-else class="rounded-2xl border-2 border-flame/30 bg-flame-100/50 p-4 text-sm text-flame-600">
          Ton inscription est bien enregistrée, mais tu as rejoint la liste des collaborateurs après le tirage : aucune correspondance ne t'a été attribuée. Rapproche-toi de l'administration.
        </div>
      </div>

      <!-- RÉVÉLÉ : le papier déplié -->
      <div v-else-if="inv && inv.revealed && inv.receiver" class="reveal-unfold">
        <div class="relative mx-auto max-w-md overflow-hidden rounded-3xl border-2 border-lime bg-gradient-to-br from-white via-lime/10 to-mint p-6 text-center shadow-soft">
          <div class="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-lime via-flame to-forest" />
          <p class="text-xs font-bold uppercase tracking-[0.25em] text-flame">Ton invisible est…</p>
          <p class="mt-3 font-display text-3xl font-extrabold leading-tight text-forest sm:text-4xl">
            {{ inv.receiver.firstName }} {{ inv.receiver.lastName }}
          </p>
          <p v-if="inv.receiver.department" class="mt-1 text-sm font-semibold text-forest/50">{{ inv.receiver.department }}</p>
          <p class="mt-4 rounded-2xl bg-forest px-4 py-2.5 font-display text-sm font-bold text-lime">
            Tu offres un cadeau à {{ inv.receiver.firstName }} {{ inv.receiver.lastName }} !
          </p>

          <!-- indices pour préparer le cadeau -->
          <div class="mt-4 grid grid-cols-2 gap-2 text-left">
            <div class="rounded-xl bg-white/80 p-3">
              <p class="text-[10px] font-bold uppercase tracking-wide text-forest/40">Taille de vêtement</p>
              <p class="font-display font-extrabold">{{ inv.receiver.clothingSize || '—' }}</p>
            </div>
            <div class="rounded-xl bg-white/80 p-3">
              <p class="text-[10px] font-bold uppercase tracking-wide text-forest/40">Pointure</p>
              <p class="font-display font-extrabold">{{ inv.receiver.shoeSize || '—' }}</p>
            </div>
          </div>
          <div v-if="inv.receiver.wishlist" class="mt-2 rounded-xl bg-white/80 p-3 text-left">
            <p class="text-[10px] font-bold uppercase tracking-wide text-forest/40">Ses envies de cadeaux</p>
            <p class="mt-1 whitespace-pre-line text-sm text-forest/80">{{ inv.receiver.wishlist }}</p>
          </div>
          <p v-else-if="!inv.receiver.clothingSize && !inv.receiver.shoeSize" class="mt-3 text-xs italic text-forest/40">
            {{ inv.receiver.firstName }} n'a pas encore renseigné ses préférences — elles apparaîtront ici.
          </p>
          <p class="mt-4 text-xs text-forest/40">Chuuut… ce nom ne doit rester qu'entre toi et l'urne.</p>
        </div>
      </div>

      <!-- Préférences personnelles -->
      <div v-if="inv && inv.registered" class="mt-6 border-t border-forest/10 pt-5">
        <button class="flex w-full items-center justify-between text-left" @click="prefsOpen = !prefsOpen">
          <span class="font-display font-extrabold">
            Mes préférences cadeaux
            <span class="ml-1 text-xs font-semibold text-forest/40">(visibles uniquement par la personne qui t'a tiré)</span>
          </span>
          <svg :class="['h-5 w-5 text-forest/40 transition', prefsOpen ? 'rotate-180' : '']" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div v-if="prefsOpen" class="mt-4 grid gap-3 animate-pop sm:grid-cols-[120px_120px_1fr]">
          <div>
            <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Taille</label>
            <input v-model="prefs.clothingSize" class="input mt-1" placeholder="L, XL…" maxlength="10" :disabled="!inv.state.preferencesOpen" />
          </div>
          <div>
            <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Pointure</label>
            <input v-model="prefs.shoeSize" class="input mt-1" placeholder="42…" maxlength="10" :disabled="!inv.state.preferencesOpen" />
          </div>
          <div>
            <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Idées de cadeaux</label>
            <input v-model="prefs.wishlist" class="input mt-1" placeholder="Un livre, un accessoire…" maxlength="500" :disabled="!inv.state.preferencesOpen" />
          </div>
          <div class="sm:col-span-3">
            <button v-if="inv.state.preferencesOpen" class="btn-dark btn-sm" :disabled="prefsBusy" @click="savePrefs">
              {{ prefsBusy ? 'Enregistrement…' : 'Enregistrer mes préférences' }}
            </button>
            <p v-else class="text-xs text-forest/40">Les préférences ne sont plus modifiables.</p>
          </div>
        </div>
      </div>
    </div>

    <ConfettiBurst v-if="confetti" :count="200" />
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ConfettiBurst from './ConfettiBurst.vue'
import { api } from '../api'
import { participantAuth, toast, uiConfirm } from '../store'
import { formatDate } from '../utils'

const inv = ref(null)
const loading = ref(true)
const busy = ref(false)
const animating = ref(false)
const animLabel = ref('Les tickets tourbillonnent…')
const confetti = ref(false)
const prefsOpen = ref(false)
const prefsBusy = ref(false)
const prefs = reactive({ clothingSize: '', shoeSize: '', wishlist: '' })
const acceptBusy = ref(false)
const acceptForm = reactive({ phone: '', clothingSize: '', shoeSize: '', wishlist: '', accept: false })

async function acceptLate() {
  acceptBusy.value = true
  try {
    inv.value = await api.post('/registration/invisibility/late-accept', { ...acceptForm }, { token: participantAuth.token })
    toast('Inscription validée — à vous l’urne !')
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    acceptBusy.value = false
  }
}

// urne canvas
const wrapEl = ref(null)
const canvasEl = ref(null)
const ticketEl = ref(null)
const ticketNameEl = ref(null)
const ticketInfoEl = ref(null)
const flapTopEl = ref(null)
const flapBottomEl = ref(null)
const bandEl = ref(null)
const ticketShown = ref(false)
const receiverName = ref('')
const receiverInfo = ref('')

const giftLabel = computed(() => formatDate(inv.value?.state?.giftDate || '2026-12-30', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
const deadlineLabel = computed(() => formatDate(inv.value?.state?.deadline || '2026-12-29T23:59:00.000Z', { day: 'numeric', month: 'long' }))
const urnVisible = computed(() => !!(inv.value && inv.value.registered && inv.value.drawReady && !inv.value.revealed && inv.value.hasAssignment))

// ---------------------------------------------------------------------------
// Moteur de l'urne en verre (canvas) — tickets anonymes tourbillonnant dans le
// bocal, accélération, sortie du ticket gagnant en lueur dorée, particules.
// Pure mise en scène : la correspondance vient du serveur et n'est jamais
// calculée ici.
// ---------------------------------------------------------------------------
const RM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function createUrnEngine(canvas, wrap, onExit) {
  const ctx = canvas.getContext('2d')
  let W = 0, H = 0, cx = 0, T = 0, last = performance.now()
  let tickets = [], parts = [], run = null, raf = 0, dead = false
  const NB_TICKETS = 22

  const mk = () => ({ a: Math.random() * 6.283, w: Math.random(), r: Math.random(), h: Math.random(), rot: Math.random() * 6.283, rs: Math.random() - 0.5, ph: Math.random() * 6.283, s: 0.9 + Math.random() * 0.2 })
  for (let i = 0; i < NB_TICKETS; i++) tickets.push(mk())

  function size() {
    const d = Math.min(devicePixelRatio || 1, 2)
    W = wrap.clientWidth
    H = wrap.clientHeight
    cx = W / 2
    canvas.width = W * d
    canvas.height = H * d
    ctx.setTransform(d, 0, 0, d, 0, 0)
  }

  function body() {
    const p = new Path2D(), y0 = 0.17 * H
    p.moveTo(cx - 0.2 * W, y0)
    p.bezierCurveTo(cx - 0.22 * W, 0.3 * H, cx - 0.42 * W, 0.38 * H, cx - 0.42 * W, 0.58 * H)
    p.bezierCurveTo(cx - 0.42 * W, 0.8 * H, cx - 0.3 * W, 0.88 * H, cx, 0.88 * H)
    p.bezierCurveTo(cx + 0.3 * W, 0.88 * H, cx + 0.42 * W, 0.8 * H, cx + 0.42 * W, 0.58 * H)
    p.bezierCurveTo(cx + 0.42 * W, 0.38 * H, cx + 0.22 * W, 0.3 * H, cx + 0.2 * W, y0)
    p.closePath()
    return p
  }
  const ell = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.2832) }
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
  }

  function pos(k, t, sw) {
    const hh = clamp(k.h * 0.7 + 0.05 + sw * 0.2 * (0.5 + 0.5 * Math.sin(k.a * 2 + k.ph)) + 0.04 * Math.sin(t * 2 + k.ph), 0, 1)
    const y = H * (0.8 - hh * 0.42)
    const b = Math.max(0, Math.sin(Math.PI * clamp((y / H - 0.2) / 0.68, 0, 1)))
    const R = W * 0.3 * (0.35 + 0.65 * b) * (0.35 + 0.65 * k.r)
    return { x: cx + Math.cos(k.a) * R, y: y + Math.sin(k.a) * H * 0.035, d: Math.sin(k.a) }
  }

  // ticket anonyme : papier crème plié avec bande dorée — jamais de nom visible dans l'urne
  function drawT(x, y, rot, sc, sh) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc)
    const w = 46, h = 27
    ctx.fillStyle = 'rgba(0,0,0,.2)'; rr(-w / 2 + 2, -h / 2 + 3, w, h, 4); ctx.fill()
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2)
    g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#efdfb8')
    ctx.fillStyle = g; rr(-w / 2, -h / 2, w, h, 4); ctx.fill()
    ctx.strokeStyle = 'rgba(150,120,60,.55)'; ctx.lineWidth = 0.8; ctx.stroke()
    ctx.beginPath(); ctx.moveTo(-w / 2 + 3, 0); ctx.lineTo(w / 2 - 3, 0); ctx.stroke()
    ctx.fillStyle = '#c9a24b'; ctx.fillRect(-w / 2 + 6, -h / 2, 5, h)
    if (sh < 1) { ctx.fillStyle = 'rgba(15,40,25,' + (0.4 * (1 - sh)) + ')'; rr(-w / 2, -h / 2, w, h, 4); ctx.fill() }
    ctx.restore()
  }

  function drawUrn(sw, el) {
    const y0 = 0.17 * H, B = body()
    let g
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ell(cx, 0.945 * H, 0.3 * W, 0.025 * H); ctx.fill()
    // socle doré
    g = ctx.createLinearGradient(0, 0.87 * H, 0, 0.93 * H); g.addColorStop(0, '#ecd07f'); g.addColorStop(1, '#8f6a20')
    ctx.fillStyle = g; rr(cx - 0.24 * W, 0.875 * H, 0.48 * W, 0.055 * H, 0.02 * H); ctx.fill()
    // verre teinté vert forêt
    g = ctx.createRadialGradient(cx, 0.6 * H, 0.05 * W, cx, 0.6 * H, 0.45 * W)
    g.addColorStop(0, 'rgba(215,240,225,.12)'); g.addColorStop(1, 'rgba(0,59,32,.30)')
    ctx.fillStyle = g; ctx.fill(B)
    // ouverture sombre
    ctx.fillStyle = 'rgba(4,25,14,.5)'; ell(cx, y0, 0.2 * W, 0.03 * H); ctx.fill()
    // tickets dans le volume, triés par profondeur
    ctx.save(); ctx.clip(B)
    tickets.map((k, i) => ({ k, i, p: pos(k, T, sw) }))
      .filter((o) => !(run && run.from && o.i === run.win))
      .sort((a, b) => a.p.d - b.p.d)
      .forEach((o) => drawT(o.p.x, o.p.y, o.k.rot, (0.85 + 0.2 * o.p.d) * o.k.s, 0.5 + 0.5 * o.p.d))
    ctx.restore()
    // ticket gagnant qui monte vers la bouche avec lueur dorée
    if (run && run.from) {
      const p = clamp((el - 2.6) / 1.1, 0, 1), e = easeIO(p)
      let r0 = run.from.rot % 6.283
      if (r0 > 3.1416) r0 -= 6.283
      const x = lerp(run.from.x, cx, e), y = lerp(run.from.y, 0.15 * H, e), sc = lerp(run.from.sc, 1.6, e)
      ctx.save()
      ctx.shadowColor = 'rgba(240,210,110,' + 0.9 * e + ')'; ctx.shadowBlur = 22 * e
      drawT(x, y, lerp(r0, 0, e), sc, 1)
      ctx.restore()
    }
    // contour et reflets du verre
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke(B)
    ctx.save(); ctx.clip(B)
    ;[[-0.41, 0.15, 0.3], [0.3, 0.07, 0.2]].forEach((a) => {
      g = ctx.createLinearGradient(cx + a[0] * W, 0, cx + (a[0] + a[1]) * W, 0)
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,' + a[2] + ')'); g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g; ctx.fillRect(cx + a[0] * W, 0.3 * H, a[1] * W, 0.5 * H)
    })
    ctx.restore()
    // cerclage doré de l'ouverture
    g = ctx.createLinearGradient(cx - 0.2 * W, 0, cx + 0.2 * W, 0)
    g.addColorStop(0, '#8f6a20'); g.addColorStop(0.5, '#f5dc90'); g.addColorStop(1, '#8f6a20')
    ctx.strokeStyle = g; ctx.lineWidth = 7; ell(cx, y0, 0.205 * W, 0.03 * H); ctx.stroke()
    // particules dorées
    parts.forEach((p) => { ctx.fillStyle = 'rgba(240,205,100,' + clamp(p.l, 0, 1) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill() })
  }

  function frame(now) {
    if (dead) return
    const dt = Math.min(0.05, (now - last) / 1e3)
    last = now
    T += dt
    const el = run ? (now - run.t0) / 1e3 : 0
    const sw = run ? (el < 1 ? ease(el) : el < 2.2 ? 1 : el < 3.2 ? 1 - ease(el - 2.2) : 0) : 0
    const S = 0.25 + 7 * sw
    if (run && !run.from && el >= 2.6 && tickets[run.win]) {
      const k = tickets[run.win], p = pos(k, T, sw)
      run.from = { x: p.x, y: p.y, rot: k.rot, sc: (0.85 + 0.2 * p.d) * k.s }
    }
    if (run && !run.rev && el >= 3.7) {
      run.rev = 1
      if (run.win < tickets.length) tickets.splice(run.win, 1)
      for (let i = 0; i < 28; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 90 + Math.random() * 160
        parts.push({ x: cx, y: 0.15 * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1 + Math.random() * 2, l: 1 })
      }
      run.from = null
      onExit && onExit()
    }
    tickets.forEach((k) => { k.a += dt * S * (0.5 + 0.9 * k.w); k.rot += dt * S * 0.8 * k.rs })
    parts.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.l -= dt * 0.9 })
    parts = parts.filter((p) => p.l > 0)
    ctx.clearRect(0, 0, W, H)
    drawUrn(sw, el)
    raf = requestAnimationFrame(frame)
  }

  const ro = new ResizeObserver(size)
  ro.observe(wrap)
  size()
  raf = requestAnimationFrame(frame)

  return {
    start() {
      run = { win: Math.floor(Math.random() * tickets.length), t0: performance.now() }
      if (RM) run.t0 -= 3.8e3
    },
    cancel() { run = null },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect() }
  }
}

let engine = null

async function ensureEngine() {
  if (engine || !urnVisible.value) return
  await nextTick()
  if (!canvasEl.value || !wrapEl.value || engine) return
  engine = createUrnEngine(canvasEl.value, wrapEl.value, onTicketExit)
}

function destroyEngine() {
  engine?.destroy()
  engine = null
}

watch(urnVisible, (v) => { if (v) ensureEngine(); else if (!v && !animating.value) destroyEngine() })

async function load() {
  try {
    inv.value = await api.get('/registration/invisibility', { token: participantAuth.token })
    if (inv.value.preferences) Object.assign(prefs, inv.value.preferences)
    prefsOpen.value = !inv.value.revealed
    if (urnVisible.value) ensureEngine()
  } catch { inv.value = null } finally { loading.value = false }
}

async function unregister() {
  if (!(await uiConfirm({
    title: 'Te désinscrire du jeu d’invisibilité ?',
    message: 'Tu ne participeras plus au Santa Secret. Tu pourras te réinscrire quand tu veux avant la clôture des inscriptions.',
    confirmLabel: 'Me désinscrire',
    danger: true
  }))) return
  busy.value = true
  try {
    const res = await api.del('/registration/invisibility', { token: participantAuth.token })
    toast(res.message || 'Désinscription confirmée')
    inv.value = { ...inv.value, registered: false, revealed: false, receiver: null }
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function register() {
  busy.value = true
  try {
    const res = await api.post('/registration/invisibility', {}, { token: participantAuth.token })
    toast(res.message || 'Inscription confirmée !')
    inv.value = { ...inv.value, ...res }
    prefsOpen.value = true
    if (urnVisible.value) ensureEngine()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

// --- séquence de révélation cinématique -------------------------------------
// 1. clic → appel API (révélation atomique côté serveur) + tourbillon accéléré
// 2. à la sortie du ticket (~3,7 s), le papier jaillit vers le centre
// 3. le ruban doré se brise, les volets se déplient en 3D, le nom apparaît
// 4. pause puis transition vers la carte de résultat persistante + confettis

let apiResult = null
let apiError = null

function onTicketExit() {
  // le ticket gagnant est sorti de l'urne : on affiche le papier avec le vrai nom
  animLabel.value = 'Le ticket jaillit…'
  const show = () => {
    if (apiError) { finishError(apiError); return }
    if (!apiResult) { setTimeout(show, 120); return } // l'API finit presque toujours avant ce point
    receiverName.value = `${apiResult.receiver.firstName} ${apiResult.receiver.lastName}`
    const bits = []
    if (apiResult.receiver.department) bits.push(apiResult.receiver.department)
    if (apiResult.receiver.clothingSize) bits.push(`Taille ${apiResult.receiver.clothingSize}`)
    if (apiResult.receiver.shoeSize) bits.push(`Pointure ${apiResult.receiver.shoeSize}`)
    receiverInfo.value = bits.join(' · ')
    flyAndUnfold()
  }
  show()
}

function flyAndUnfold() {
  const m = RM ? 0.01 : 1
  const tk = ticketEl.value
  const wrap = wrapEl.value
  ticketShown.value = true
  const mouth = wrap.clientHeight * 0.15
  const dy = wrap.clientHeight * 0.5 - mouth
  tk.style.top = mouth + 'px'
  nextTick(() => {
    const fly = tk.animate(
      [{ transform: 'translate(-50%,-50%) scale(.26) rotate(-8deg)', opacity: 1 },
       { transform: `translate(-50%,-50%) translateY(${dy}px) scale(1) rotate(0deg)`, opacity: 1 }],
      { duration: 950 * m, easing: 'cubic-bezier(.2,.85,.25,1)', fill: 'forwards' }
    )
    fly.onfinish = () => unfold(m)
  })
}

function unfold(m) {
  const o = { duration: 800 * m, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'forwards' }
  animLabel.value = ''
  bandEl.value?.animate([{ transform: 'scaleX(1)', opacity: 1 }, { transform: 'scaleX(0)', opacity: 0 }], { duration: 350 * m, fill: 'forwards' })
  flapTopEl.value?.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-180deg)' }], { ...o, delay: 250 * m })
  flapBottomEl.value?.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(180deg)' }], { ...o, delay: 250 * m })
  ticketNameEl.value?.animate(
    [{ opacity: 0, letterSpacing: '.25em', transform: 'translateY(6px)' }, { opacity: 1, letterSpacing: '0', transform: 'none' }],
    { duration: 700 * m, delay: 700 * m, easing: 'ease-out', fill: 'forwards' }
  )
  const tail = ticketInfoEl.value?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 * m, delay: 1200 * m, fill: 'forwards' })
  const done = () => {
    // pause d'admiration puis transition vers la carte persistante
    confetti.value = true
    setTimeout(() => { confetti.value = false }, 4500)
    setTimeout(() => {
      inv.value = { ...inv.value, revealed: true, receiver: apiResult.receiver }
      animating.value = false
      ticketShown.value = false
      prefsOpen.value = false
      destroyEngine()
    }, 2600 * m + 400)
  }
  if (tail) tail.onfinish = done
  else setTimeout(done, 1300 * m)
}

function finishError(err) {
  engine?.cancel()
  animating.value = false
  ticketShown.value = false
  toast(err?.message || 'Erreur pendant le tirage', 'error')
}

async function reveal() {
  if (busy.value || animating.value) return
  busy.value = true
  animating.value = true
  animLabel.value = 'Les tickets tourbillonnent…'
  apiResult = null
  apiError = null
  engine?.start()
  try {
    const res = await api.post('/registration/invisibility/reveal', {}, { token: participantAuth.token })
    apiResult = res
  } catch (err) {
    apiError = err
    finishError(err)
  } finally { busy.value = false }
}

async function savePrefs() {
  prefsBusy.value = true
  try {
    await api.put('/registration/invisibility/preferences', { ...prefs }, { token: participantAuth.token })
    toast('Préférences enregistrées')
  } catch (err) { toast(err.message, 'error') } finally { prefsBusy.value = false }
}

onMounted(load)
onBeforeUnmount(destroyEngine)
</script>

<style scoped>
/* conteneur de l'urne canvas */
.urn-wrap {
  position: relative;
  width: 100%;
  max-width: 400px;
  margin: 0 auto;
  aspect-ratio: 1 / 1.08;
  user-select: none;
}
.urn-wrap canvas {
  display: block;
  width: 100%;
  height: 100%;
  transition: opacity 0.6s, filter 0.6s;
}
.urn-wrap.dim canvas {
  opacity: 0.3;
  filter: blur(1.5px);
}

/* ticket qui sort de l'urne puis se déplie */
.urn-ticket {
  position: absolute;
  left: 50%;
  top: 0;
  width: min(280px, 74%);
  aspect-ratio: 280 / 160;
  z-index: 5;
  pointer-events: none;
  filter: drop-shadow(0 22px 22px rgba(0, 0, 0, 0.3));
}
.paper {
  position: relative;
  width: 100%;
  height: 100%;
  perspective: 900px;
}
.sheet {
  position: absolute;
  inset: 0;
  border-radius: 12px;
  background: linear-gradient(#fffdf5, #f6ead0);
  border: 1px solid #e0cf9f;
  display: grid;
  place-content: center;
  gap: 8px;
  padding: 14px;
  color: #2a2118;
  text-align: center;
}
.sheet small {
  font-weight: 500;
  font-size: 13px;
  color: #7d6a35;
}
.ticket-name {
  font-family: 'Playfair Display', 'Sora', Georgia, serif;
  font-weight: 700;
  font-size: clamp(20px, 5.4vw, 28px);
  line-height: 1.1;
  opacity: 0;
}
.ticket-info {
  font-size: 13px;
  font-style: normal;
  color: #5b4d2b;
  opacity: 0;
}
.flap {
  position: absolute;
  left: 0;
  right: 0;
  height: 50%;
  backface-visibility: hidden;
  border: 1px solid #d9c690;
}
.flap.t {
  top: 0;
  transform-origin: top;
  border-radius: 12px 12px 0 0;
  background: linear-gradient(#f1e3bd, #e7d5a4);
}
.flap.b {
  bottom: 0;
  transform-origin: bottom;
  border-radius: 0 0 12px 12px;
  background: linear-gradient(#e7d5a4, #d9c58b);
}
.band {
  position: absolute;
  left: -1px;
  right: -1px;
  top: 50%;
  height: 20px;
  margin-top: -10px;
  background: linear-gradient(90deg, #9c7425, #f0d88a, #9c7425);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}

/* la carte de résultat se déplie */
.reveal-unfold {
  animation: unfold 0.9s cubic-bezier(0.2, 1.3, 0.4, 1) both;
  transform-origin: top center;
}
@keyframes unfold {
  0% { transform: perspective(700px) rotateX(-75deg) scaleY(0.25); opacity: 0; }
  60% { transform: perspective(700px) rotateX(8deg) scaleY(1.02); opacity: 1; }
  100% { transform: perspective(700px) rotateX(0deg) scaleY(1); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .reveal-unfold { animation-duration: 0.01s; }
  .urn-wrap canvas { transition: none; }
}
</style>
