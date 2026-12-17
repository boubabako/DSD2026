<template>
  <section class="relative overflow-hidden py-12 sm:py-20">
    <div class="blob -left-32 top-0 h-80 w-80 bg-lime/50" />
    <div class="blob -right-32 bottom-0 h-80 w-80 bg-flame/30" />
    <div class="container-x relative max-w-3xl">
      <div class="text-center">
        <span class="eyebrow">{{ mode === 'edit' ? 'Modifier mon inscription' : 'Inscription' }}</span>
        <h1 class="section-title mt-4">{{ titles[step] }}</h1>
        <p class="mx-auto mt-3 max-w-xl text-forest/60">{{ subtitles[step] }}</p>
      </div>

      <ol v-if="!directEdit" class="mx-auto mt-10 flex max-w-md items-center">
        <li v-for="(label, i) in stepLabels" :key="label" class="flex flex-1 items-center last:flex-none">
          <span :class="['grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-extrabold transition duration-500', i <= stepIndex ? 'bg-forest text-lime scale-110' : 'bg-mint text-forest/40']">{{ i + 1 }}</span>
          <span v-if="i < stepLabels.length - 1" class="mx-2 h-1 flex-1 overflow-hidden rounded-full bg-mint">
            <span class="block h-full bg-lime transition-all duration-700" :style="{ width: i < stepIndex ? '100%' : '0%' }" />
          </span>
        </li>
      </ol>
      <div v-else class="mt-6 text-center">
        <RouterLink to="/espace" class="text-sm font-bold text-forest/50 hover:text-flame">← Retour à mon espace</RouterLink>
      </div>

      <div v-if="directEdit && locked" class="card mt-6 flex items-center gap-3 border-2 border-flame/30 bg-flame-100/60 text-sm animate-pop">
        <svg class="h-5 w-5 shrink-0 text-flame" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        <span>La date limite d’inscription est dépassée : vos informations et vos jeux ne sont plus modifiables. <strong>Seul votre mot de passe peut encore être changé</strong> ci-dessous.</span>
      </div>

      <div v-if="!site.loaded" class="card mt-10 animate-pulse text-center text-forest/50">Chargement…</div>

      <div v-else-if="!anyVoletOpen && !directEdit" class="card mt-10 text-center animate-pop">
        <div class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-flame-100 text-flame">
          <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        </div>
        <h2 class="mt-5 font-display text-2xl font-extrabold">Les inscriptions sont clôturées</h2>
        <p class="mx-auto mt-2 max-w-md text-forest/60">Il n’est plus possible de s’inscrire ni de modifier une inscription. Suivez les tirages, les poules et le programme des rencontres. Vous pouvez toujours vous connecter à votre espace participant.</p>
        <div class="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <RouterLink to="/connexion" class="btn-primary">Me connecter à mon espace</RouterLink>
          <RouterLink to="/programme" class="btn-ghost">Programme</RouterLink>
        </div>
      </div>

      <Transition v-else mode="out-in" enter-from-class="opacity-0 translate-x-6" enter-active-class="transition duration-500" leave-to-class="opacity-0 -translate-x-6" leave-active-class="transition duration-200">
        <form v-if="step === 'email'" key="email" class="card mt-10" @submit.prevent="checkEmail">
          <label class="label" for="email">Adresse e-mail professionnelle</label>
          <div class="flex flex-col gap-3 sm:flex-row">
            <input id="email" v-model.trim="email" type="email" required autocomplete="email" class="input flex-1" placeholder="prenom.nom@gs2e.ci" />
            <button class="btn-primary" :disabled="loading">{{ loading ? 'Vérification…' : 'Continuer' }}</button>
          </div>
          <p class="mt-3 text-xs text-forest/50">Seules les adresses professionnelles <strong>@gs2e.ci</strong> sont acceptées. Votre adresse e-mail est votre identifiant unique : 1 e-mail = 1 participant. Elle ne sera jamais affichée publiquement.</p>
        </form>

        <form v-else-if="step === 'login'" key="login" class="card mt-10" @submit.prevent="access">
          <div class="mb-5 flex items-center gap-3 rounded-2xl bg-lime-100 p-4 text-sm">
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-forest text-lime">✓</span>
            <span>Une inscription existe déjà pour <strong>{{ email }}</strong>.</span>
          </div>
          <label class="label" for="password">Votre mot de passe</label>
          <PasswordInput id="password" v-model="password" required autocomplete="current-password" />
          <div class="mt-3 text-right">
            <button type="button" class="text-xs font-bold text-flame hover:underline" @click="forgotOpen = !forgotOpen; forgotDone = ''; forgotError = ''">Mot de passe oublié ?</button>
          </div>
          <div v-if="forgotOpen" class="mt-3 animate-pop rounded-2xl border-2 border-lime/50 bg-lime/10 p-4">
            <template v-if="!forgotDone">
              <p class="text-xs font-semibold text-forest/70">Recevez un mot de passe temporaire par e-mail, puis choisissez-en un nouveau à la connexion.</p>
              <div class="mt-2.5 flex flex-col gap-2 sm:flex-row">
                <input v-model.trim="forgotEmail" type="email" required class="input flex-1 !py-2 text-sm" placeholder="prenom.nom@gs2e.ci" />
                <button type="button" class="btn-flame btn-sm shrink-0" :disabled="forgotLoading || !forgotEmail" @click="forgotPassword">{{ forgotLoading ? 'Envoi…' : 'Réinitialiser' }}</button>
              </div>
              <p v-if="forgotError" class="mt-2 flex items-center gap-1.5 text-xs font-semibold text-flame-600">
                <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
                {{ forgotError }}
              </p>
            </template>
            <p v-else class="flex items-start gap-2 text-xs font-semibold text-forest">
              <svg class="mt-0.5 h-4 w-4 shrink-0 text-lime" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m5 12 5 5L20 7" /></svg>
              {{ forgotDone }}
            </p>
          </div>
          <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" class="btn-ghost" @click="reset">Changer d’e-mail</button>
            <button class="btn-primary" :disabled="loading">{{ loading ? 'Vérification…' : 'Accéder à mon inscription' }}</button>
          </div>
        </form>

        <form v-else key="form" class="mt-10 space-y-6" @submit.prevent="submit">
          <div class="card">
            <h2 class="flex items-center gap-3 font-display text-xl font-extrabold"><span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-sm">1</span>Informations personnelles</h2>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="lastName">Nom</label>
                <input id="lastName" v-model.trim="form.lastName" required maxlength="80" autocomplete="family-name" class="input" :disabled="locked && mode === 'edit'" />
              </div>
              <div>
                <label class="label" for="firstName">Prénom</label>
                <input id="firstName" v-model.trim="form.firstName" required maxlength="80" autocomplete="given-name" class="input" :disabled="locked && mode === 'edit'" />
              </div>
              <div>
                <label class="label">Adresse e-mail</label>
                <div class="input flex items-center justify-between bg-mint">
                  <span class="truncate">{{ email }}</span>
                  <button v-if="mode === 'create'" type="button" class="text-xs font-bold text-flame" @click="reset">Modifier</button>
                </div>
              </div>
              <div>
                <label class="label" for="phone">Numéro de téléphone</label>
                <input id="phone" v-model.trim="form.phone" required type="tel" autocomplete="tel" class="input" placeholder="07 00 00 00 00" :disabled="locked && mode === 'edit'" />
              </div>
            </div>
          </div>

          <div v-if="mode === 'create'" class="card">
            <h2 class="flex items-center gap-3 font-display text-xl font-extrabold"><span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-sm">2</span>Créez votre mot de passe</h2>
            <p class="mt-2 text-sm text-forest/60">Il vous permettra de consulter et modifier votre inscription jusqu’à la clôture. Choisissez-le bien !</p>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="newPassword">Mot de passe (8 caractères min.)</label>
                <PasswordInput id="newPassword" v-model="form.password" required minlength="8" autocomplete="new-password" />
              </div>
              <div>
                <label class="label" for="confirmPassword">Confirmation</label>
                <PasswordInput id="confirmPassword" v-model="form.passwordConfirm" required minlength="8" autocomplete="new-password" />
                <p v-if="form.passwordConfirm && form.password !== form.passwordConfirm" class="mt-1 text-xs font-semibold text-flame">Les deux mots de passe ne correspondent pas.</p>
              </div>
            </div>
          </div>

          <div v-if="mode === 'edit'" class="card">
            <h2 class="flex items-center gap-3 font-display text-xl font-extrabold"><span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-sm">+</span>Changer de mot de passe <span class="text-sm font-semibold text-forest/40">(facultatif)</span></h2>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <label class="label" for="pwdCurrent">Mot de passe actuel</label>
                <PasswordInput id="pwdCurrent" v-model="pwd.current" autocomplete="current-password" />
              </div>
              <div>
                <label class="label" for="pwdNext">Nouveau mot de passe (8 caractères min.)</label>
                <PasswordInput id="pwdNext" v-model="pwd.next" minlength="8" autocomplete="new-password" />
              </div>
              <div>
                <label class="label" for="pwdConfirm">Confirmation</label>
                <PasswordInput id="pwdConfirm" v-model="pwd.confirm" minlength="8" autocomplete="new-password" />
                <p v-if="pwd.confirm && pwd.next !== pwd.confirm" class="mt-1 text-xs font-semibold text-flame">Les deux mots de passe ne correspondent pas.</p>
              </div>
            </div>
            <div class="mt-4 flex items-center gap-3">
              <button type="button" class="btn-ghost btn-sm" :disabled="pwdLoading || !pwd.current || pwd.next.length < 8 || pwd.next !== pwd.confirm" @click="changePassword">
                {{ pwdLoading ? 'Modification…' : 'Modifier le mot de passe' }}
              </button>
              <span v-if="pwdDone" class="animate-pop text-sm font-semibold text-forest">Mot de passe modifié !</span>
            </div>
          </div>

          <div class="card">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="flex items-center gap-3 font-display text-xl font-extrabold"><span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-sm">{{ mode === 'create' ? 3 : 2 }}</span>Vos jeux</h2>
              <span class="chip bg-forest text-lime">{{ form.gameIds.length }} sélectionné{{ form.gameIds.length > 1 ? 's' : '' }}</span>
            </div>
            <div class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                v-for="g in games"
                :key="g.id"
                type="button"
                :disabled="isLocked(g)"
                :class="['group flex min-w-0 items-center gap-4 rounded-2xl border-2 p-4 text-left transition duration-300', selected(g.id) ? 'border-forest bg-forest text-white shadow-soft scale-[1.02]' : 'border-forest/10 bg-white hover:border-lime', isLocked(g) ? 'opacity-60' : '']"
                :aria-pressed="selected(g.id)"
                @click="toggle(g.id)"
              >
                <span :class="['grid h-12 w-12 shrink-0 place-items-center rounded-xl transition duration-300', selected(g.id) ? 'bg-lime text-forest rotate-[-8deg]' : 'bg-mint text-forest group-hover:bg-lime-100']">
                  <GameIcon :name="g.icon" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block font-display font-extrabold">{{ g.name }}</span>
                  <span :class="['block truncate text-xs', selected(g.id) ? 'text-white/70' : 'text-forest/50']">{{ isLocked(g) ? 'Tirage effectué – non modifiable' : g.mode_label || g.format_label }}</span>
                </span>
                <span :class="['grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition', selected(g.id) ? 'border-lime bg-lime text-forest' : 'border-forest/20']">
                  <svg v-if="selected(g.id)" class="h-3.5 w-3.5 animate-pop" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><path d="m5 12 5 5L20 7" /></svg>
                </span>
              </button>
            </div>
          </div>

          <!-- Volet football — indépendant des jeux, avec sa propre échéance -->
          <div v-if="mode === 'create' && site.data?.football" class="card border-2" :class="joinFootball ? 'border-lime/60' : 'border-transparent'">
            <button type="button" class="flex w-full items-center justify-between gap-3 text-left" @click="footballOpen ? joinFootball = !joinFootball : null">
              <h2 class="flex items-center gap-3 font-display text-xl font-extrabold">
                <span class="grid h-8 w-8 place-items-center rounded-xl bg-forest text-lime">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9.2" /><path d="M12 7.4 8 10.3l1.5 4.7h5l1.5-4.7z" /></svg>
                </span>
                Match de football <span class="text-sm font-semibold text-forest/40">DSD vs DPEX (facultatif)</span>
              </h2>
              <span v-if="footballOpen" :class="['relative h-7 w-12 shrink-0 rounded-full transition', joinFootball ? 'bg-lime' : 'bg-forest/15']">
                <span :class="['absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', joinFootball ? 'left-6' : 'left-1']" />
              </span>
              <span v-else class="chip bg-mint px-2.5 py-1 text-xs font-bold text-forest/50">Inscriptions closes</span>
            </button>
            <div v-if="joinFootball" class="mt-4 animate-pop">
              <p class="text-sm text-forest/60">Choisis ton équipe et ta catégorie — les listes des quatre équipes seront visibles dans ton espace.</p>
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <div class="grid grid-cols-2 gap-2">
                  <button v-for="t in ['DSD', 'DPEX']" :key="t" type="button" :class="['rounded-2xl border-2 p-3 font-display font-extrabold transition', football.team === t ? 'border-forest bg-forest text-lime' : 'border-forest/10 hover:border-lime']" @click="football.team = t">{{ t }}</button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <button v-for="[v, l] in [['H', 'Hommes'], ['F', 'Femmes']]" :key="v" type="button" :class="['rounded-2xl border-2 p-3 font-display font-extrabold transition', football.sex === v ? 'border-flame bg-flame text-white' : 'border-forest/10 hover:border-lime']" @click="football.sex = v">{{ l }}</button>
                </div>
              </div>
              <p v-if="joinFootball && !football.sex" class="mt-2 text-xs font-semibold text-flame">Choisis ta catégorie (hommes ou femmes) pour valider cette inscription.</p>
            </div>
          </div>

          <!-- Volet jeu d'invisibilité — indépendant, vérification de la liste des collaborateurs -->
          <div v-if="mode === 'create' && site.data?.invisibility" class="card border-2" :class="joinInvisibility ? 'border-lime/60' : 'border-transparent'">
            <button type="button" class="flex w-full items-center justify-between gap-3 text-left" @click="invisibilityOpen ? joinInvisibility = !joinInvisibility : null">
              <h2 class="flex items-center gap-3 font-display text-xl font-extrabold">
                <span class="grid h-8 w-8 place-items-center rounded-xl bg-flame text-white">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
                </span>
                Jeu d'invisibilité <span class="text-flame">(Santa Secret)</span> <span class="text-sm font-semibold text-forest/40">(facultatif)</span>
              </h2>
              <span v-if="invisibilityOpen" :class="['relative h-7 w-12 shrink-0 rounded-full transition', joinInvisibility ? 'bg-lime' : 'bg-forest/15']">
                <span :class="['absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', joinInvisibility ? 'left-6' : 'left-1']" />
              </span>
              <span v-else class="chip bg-mint px-2.5 py-1 text-xs font-bold text-forest/50">Inscriptions closes</span>
            </button>
            <div v-if="joinInvisibility" class="mt-4 animate-pop">
              <p class="text-sm text-forest/60">
                Offre anonymement un cadeau à un collègue tiré au sort… et reçois-en un d'un autre collègue mystère !
                Après le tirage, tu découvriras ton invisible dans ton espace, dans une urne animée, en cliquant sur « Tirer mon invisible ».
              </p>
              <!-- préférences cadeaux : visibles uniquement par la personne qui tirera ce participant -->
              <div class="mt-4 rounded-2xl bg-mint/70 p-4">
                <p class="font-display text-sm font-extrabold text-forest">
                  Tes préférences cadeaux <span class="font-semibold text-forest/40">(facultatif — modifiables plus tard)</span>
                </p>
                <p class="mt-0.5 text-xs text-forest/50">Elles aideront la personne qui te tirera — et ne seront visibles que par elle.</p>
                <div class="mt-3 grid gap-3 sm:grid-cols-[110px_110px_1fr]">
                  <div>
                    <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Taille</label>
                    <input v-model="invPrefs.clothingSize" class="input mt-1" placeholder="L, XL…" maxlength="10" />
                  </div>
                  <div>
                    <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Pointure</label>
                    <input v-model="invPrefs.shoeSize" class="input mt-1" placeholder="42…" maxlength="10" />
                  </div>
                  <div>
                    <label class="text-xs font-bold uppercase tracking-wide text-forest/50">Idées de cadeaux</label>
                    <input v-model="invPrefs.wishlist" class="input mt-1" placeholder="Un livre, un accessoire…" maxlength="500" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Coéquipier babifoot (facultatif — uniquement à l'inscription ; ensuite géré dans l'espace participant) -->
          <div v-if="duoSelected.length && !locked && mode !== 'edit'" class="card animate-pop border-2 border-lime/60">
            <h2 class="flex items-center gap-3 font-display text-xl font-extrabold">
              <span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-forest"><GameIcon name="foosball" cls="h-4 w-4" /></span>
              Coéquipier de babifoot <span class="text-sm font-semibold text-forest/40">(facultatif)</span>
            </h2>
            <p class="mt-2 text-sm text-forest/60">
              Le babifoot se joue <strong>par équipe de 2</strong>. Indiquez l'e-mail de votre coéquipier pour l'inviter par e-mail, ou choisissez-le plus tard dans votre espace participant.
              Un rappel vous sera envoyé avant le début des compétitions si vous n'avez pas d'équipe.
            </p>
            <input v-model="teammateEmail" type="email" class="input mt-4" placeholder="coequipier@gs2e.ci (laisser vide pour choisir plus tard)" />
            <p class="mt-2 text-xs text-forest/50">Astuce : si votre coéquipier vous choisit aussi, l'équipe se forme automatiquement.</p>
          </div>

          <div class="card">
            <h2 class="flex items-center gap-3 font-display text-xl font-extrabold"><span class="grid h-8 w-8 place-items-center rounded-xl bg-lime text-sm">{{ mode === 'create' ? 4 : 3 }}</span>Vos suggestions <span class="text-sm font-semibold text-forest/40">(facultatif)</span></h2>
            <textarea v-model="form.suggestion" rows="4" maxlength="2000" class="input mt-5 resize-y" placeholder="Un nouveau jeu, une amélioration, une idée pour les festivités…" :disabled="locked && mode === 'edit'" />
            <p class="mt-1 text-right text-xs text-forest/40">{{ form.suggestion.length }}/2000</p>
          </div>

          <div v-if="!locked" class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" class="btn-ghost" @click="cancel">{{ locked ? 'Retour' : 'Annuler' }}</button>
            <button class="btn-primary px-10 py-4 text-base" :disabled="loading || (!form.gameIds.length && !(joinFootball && football.team && football.sex) && !joinInvisibility)">
              {{ loading ? 'Enregistrement…' : mode === 'edit' ? 'Enregistrer les modifications' : 'Valider mon inscription' }}
            </button>
          </div>
          <div v-else class="flex justify-start">
            <button type="button" class="btn-ghost" @click="cancel">Retour à mon espace</button>
          </div>
        </form>
      </Transition>

      <p v-if="error" class="mt-5 animate-pop rounded-2xl bg-flame-100 px-5 py-4 text-sm font-semibold text-flame-600" role="alert">{{ error }}</p>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GameIcon from '../components/GameIcon.vue'
import PasswordInput from '../components/PasswordInput.vue'
import { api } from '../api'
import { loadOverview, participantAuth, participantSession, site, toast } from '../store'

const route = useRoute()
const router = useRouter()
const directEdit = computed(() => !!route.meta.directEdit)
const step = ref('email')
const mode = ref('create')
const email = ref('')
const password = ref('')
const token = ref('')
const loading = ref(false)
const error = ref('')
const forgotOpen = ref(false)
const forgotEmail = ref('')
const forgotLoading = ref(false)
const forgotDone = ref('')
const forgotError = ref('')

async function forgotPassword() {
  forgotLoading.value = true
  forgotError.value = ''
  try {
    const res = await api.post('/registration/forgot-password', { email: forgotEmail.value })
    forgotDone.value = res.message
  } catch (err) {
    forgotError.value = err.message
  } finally {
    forgotLoading.value = false
  }
}
const originalGames = ref([])
const form = reactive({ firstName: '', lastName: '', phone: '', suggestion: '', gameIds: [], password: '', passwordConfirm: '' })
const pwd = reactive({ current: '', next: '', confirm: '' })
const pwdLoading = ref(false)
const pwdDone = ref(false)
const joinFootball = ref(false)
const joinInvisibility = ref(false)
const invPrefs = reactive({ clothingSize: '', shoeSize: '', wishlist: '' })
const invisibilityEligible = ref(null)
const football = reactive({ team: 'DSD', sex: null })

const registrationOpen = computed(() => site.data?.registration?.open)
const footballOpen = computed(() => site.data?.football?.open)
const invisibilityOpen = computed(() => site.data?.invisibility?.open)
const anyVoletOpen = computed(() => registrationOpen.value || footballOpen.value || invisibilityOpen.value)
const locked = computed(() => registrationOpen.value === false)

onMounted(async () => {
  if (!directEdit.value) return
  step.value = 'form'
  mode.value = 'edit'
  token.value = participantAuth.token
  loading.value = true
  try {
    const res = await api.get('/registration/me', { token: token.value })
    email.value = res.registration.email
    fill(res.registration)
  } catch (err) {
    if (err.status === 401) {
      participantAuth.clear()
      router.replace({ name: 'participant-login', query: { redirect: '/espace/modifier' } })
    } else error.value = err.message
  } finally {
    loading.value = false
  }
})
const games = computed(() => {
  const list = site.data?.games || []
  return list.filter((g) => g.draw_status === 'none' || originalGames.value.includes(g.id) || form.gameIds.includes(g.id))
})
const stepLabels = ['E-mail', 'Connexion', 'Formulaire']
const stepIndex = computed(() => ({ email: 0, login: 1, form: 2 })[step.value])
const titles = { email: 'Rejoignez la compétition', login: 'Bon retour parmi nous !', form: 'Votre fiche participant' }
const subtitles = {
  email: 'Commencez par saisir votre adresse e-mail professionnelle @gs2e.ci. Nous vérifions si vous êtes déjà inscrit.',
  login: 'Saisissez votre mot de passe pour consulter et modifier votre inscription.',
  form: 'Complétez vos informations et sélectionnez une ou plusieurs disciplines.'
}

const selected = (id) => form.gameIds.includes(id)
const isLocked = (g) => g.draw_status !== 'none' || locked.value
function toggle(id) {
  if (locked.value) return
  const i = form.gameIds.indexOf(id)
  if (i >= 0) form.gameIds.splice(i, 1)
  else form.gameIds.push(id)
}

function fill(reg) {
  form.firstName = reg.first_name
  form.lastName = reg.last_name
  form.phone = reg.phone
  form.suggestion = reg.suggestion || ''
  form.gameIds = [...reg.game_ids]
  originalGames.value = [...reg.game_ids]
}

function reset() {
  step.value = 'email'
  mode.value = 'create'
  password.value = ''
  token.value = ''
  error.value = ''
  originalGames.value = []
  Object.assign(form, { firstName: '', lastName: '', phone: '', suggestion: '', gameIds: [], password: '', passwordConfirm: '' })
  joinFootball.value = false
  joinInvisibility.value = false
  football.team = 'DSD'
  football.sex = null
  Object.assign(pwd, { current: '', next: '', confirm: '' })
  pwdDone.value = false
}

function cancel() {
  if (directEdit.value) router.push('/espace')
  else reset()
}

async function run(fn) {
  loading.value = true
  error.value = ''
  try { await fn() } catch (err) { error.value = err.message } finally { loading.value = false }
}

const checkEmail = () => run(async () => {
  const res = await api.post('/registration/check', { email: email.value })
  invisibilityEligible.value = res.invisibility?.eligible ?? null
  if (!res.registration.open && !res.football?.open && !res.invisibility?.open) { await loadOverview(true); return }
  if (!res.exists) { mode.value = 'create'; step.value = 'form'; return }
  mode.value = 'edit'
  step.value = 'login'
  forgotEmail.value = email.value
})

async function doAccess() {
  const res = await api.post('/registration/access', { email: email.value, password: password.value })
  token.value = res.token
  participantAuth.save(res.token)
  fill(res.registration)
  step.value = 'form'
}
const access = () => run(doAccess)

async function changePassword() {
  pwdLoading.value = true
  pwdDone.value = false
  try {
    await api.put('/registration/password', { current: pwd.current, next: pwd.next }, { token: token.value })
    Object.assign(pwd, { current: '', next: '', confirm: '' })
    pwdDone.value = true
    toast('Mot de passe modifié')
  } catch (err) { toast(err.message, 'error') } finally { pwdLoading.value = false }
}

const duoSelected = computed(() => games.value.filter((g) => g.game_mode === 'duo' && form.gameIds.includes(g.id)))
const teammateEmail = ref('')

const submit = () => run(async () => {
  if (mode.value === 'create') {
    if (form.password.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères')
    if (form.password !== form.passwordConfirm) throw new Error('Les deux mots de passe ne correspondent pas')
  }
  if (joinFootball.value && (!football.team || !football.sex)) throw new Error("Choisis ta catégorie (hommes ou femmes) pour le match de football")
  const payload = { firstName: form.firstName, lastName: form.lastName, phone: form.phone, suggestion: form.suggestion, gameIds: form.gameIds, email: email.value }
  if (joinFootball.value) payload.football = { team: football.team, sex: football.sex }
  if (joinInvisibility.value) payload.invisibility = { preferences: { ...invPrefs } }
  const res = mode.value === 'create'
    ? await api.post('/registration', { ...payload, password: form.password })
    : await api.put('/registration/me', payload, { token: token.value })
  participantSession.save({ mode: mode.value, registration: res.registration })
  if (res.token) participantAuth.save(res.token)
  // invitation du coéquipier babifoot si renseignée (meilleur effort — l'inscription est déjà validée)
  const mate = teammateEmail.value.trim()
  if (mate && duoSelected.value.length) {
    const tok = res.token || token.value
    for (const g of duoSelected.value) {
      try {
        const inv = await api.post('/registration/team/invite', { gameId: g.id, email: mate }, { token: tok })
        toast(inv.autoformed ? 'Équipe de babifoot formée — choix mutuel !' : 'Invitation envoyée à votre coéquipier')
      } catch (err) { toast(`Coéquipier : ${err.message}`, 'error') }
    }
  }
  await loadOverview(true)
  if (directEdit.value) {
    toast('Inscription mise à jour')
    router.push('/espace')
  } else {
    router.push({ name: 'confirmation' })
  }
})
</script>
