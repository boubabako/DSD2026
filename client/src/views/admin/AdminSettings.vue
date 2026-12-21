<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Paramètres</h1>
    <p class="text-sm text-forest/60">Événement, échéances, sécurité et compte administrateur</p>

    <div v-if="state" :class="['mt-6 flex flex-col gap-4 rounded-3xl p-6 md:flex-row md:items-center md:justify-between', state.open ? 'bg-lime' : 'bg-flame text-white']">
      <div>
        <p class="font-display text-xl font-extrabold">Inscriptions {{ state.open ? 'ouvertes' : 'clôturées' }}</p>
        <p class="text-sm opacity-80">{{ state.reason === 'manual' ? 'Fermeture manuelle active.' : state.reason === 'deadline' ? 'La date limite est dépassée.' : state.deadline ? `Fermeture automatique le ${formatDateTime(state.deadline)}.` : 'Aucune date limite définie.' }}</p>
      </div>
      <button :class="state.open || form.registrations_closed !== 'true' ? 'btn-dark' : 'btn-primary'" @click="toggleManual">
        {{ form.registrations_closed === 'true' ? 'Rouvrir les inscriptions' : 'Fermer manuellement maintenant' }}
      </button>
    </div>

    <form v-if="loaded" class="mt-6 grid gap-6 xl:grid-cols-2" @submit.prevent="save">
      <div class="card space-y-4">
        <h2 class="font-display text-lg font-extrabold">Événement</h2>
        <div><label class="label">Nom de l’événement</label><input v-model="form.event_title" class="input" /></div>
        <div><label class="label">Accroche</label><input v-model="form.event_tagline" class="input" /></div>
        <div><label class="label">Présentation des festivités</label><textarea v-model="form.event_intro" rows="4" class="input" /></div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div><label class="label">Date de la grande finale</label><input v-model="form.final_date" type="date" class="input" /></div>
          <div><label class="label">Lieu</label><input v-model="form.final_location" class="input" /></div>
        </div>
      </div>

      <div class="space-y-6">
        <div class="card space-y-4">
          <h2 class="font-display text-lg font-extrabold">Échéances</h2>
          <div>
            <label class="label">Date et heure limites d’inscription</label>
            <input v-model="dates.registration_deadline" type="datetime-local" class="input" />
            <p class="mt-1 text-xs text-forest/50">Après cette échéance, les nouvelles inscriptions et les modifications sont bloquées automatiquement.</p>
          </div>
          <div>
            <label class="label">Début des compétitions</label>
            <input v-model="dates.competition_start" type="datetime-local" class="input" />
            <p class="mt-1 text-xs text-forest/50">Date mise en avant sur l’accueil et l’espace participant (prévu : jeudi 17 décembre 2026).</p>
          </div>
          <div>
            <label class="label">Date prévisionnelle de publication des tirages</label>
            <input v-model="dates.draw_publication_date" type="datetime-local" class="input" />
            <p class="mt-1 text-xs text-forest/50">Indicative uniquement : la publication reste une action manuelle par discipline.</p>
          </div>
        </div>
        <div class="card space-y-4">
          <h2 class="font-display text-lg font-extrabold">Match de football</h2>
          <p class="text-xs text-forest/50">Volet indépendant : sa date limite ne dépend pas de la date limite des jeux.</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="label">Fin des inscriptions football</label>
              <input v-model="dates.football_deadline" type="datetime-local" class="input" />
            </div>
            <div>
              <label class="label">Date et heure du match</label>
              <input v-model="dates.football_match_date" type="datetime-local" class="input" />
            </div>
            <div class="sm:col-span-2">
              <label class="label">Lieu du match</label>
              <input v-model="form.football_location" maxlength="200" class="input" placeholder="Cité Laurier 17, en face du site Toronto" />
            </div>
            <label class="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input v-model="footballClosed" type="checkbox" class="h-5 w-5 accent-[#003B20]" /> Fermer manuellement les inscriptions football</label>
          </div>
        </div>
        <div class="card space-y-4">
          <h2 class="font-display text-lg font-extrabold">Jeu d'invisibilité</h2>
          <label class="flex items-start gap-3 rounded-2xl border-2 p-3 text-sm font-semibold" :class="invisibilityEnabled ? 'border-lime bg-lime/10' : 'border-flame/40 bg-flame-100/40'">
            <input v-model="invisibilityEnabled" type="checkbox" class="mt-0.5 h-5 w-5 accent-[#003B20]" />
            <span>
              Volet visible par les participants
              <span class="mt-0.5 block text-xs font-normal text-forest/60">
                Désactivé : le jeu d'invisibilité est totalement masqué (accueil, inscription, espace participant) — l'administration reste accessible pour tout préparer. Activez-le quand le lancement est autorisé : effet immédiat, sans redéploiement.
              </span>
            </span>
          </label>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="label">Fin des inscriptions au jeu</label>
              <input v-model="dates.invisibility_deadline" type="datetime-local" class="input" />
            </div>
            <div>
              <label class="label">Distribution des cadeaux (date affichée, sans heure)</label>
              <input v-model="form.invisibility_gift_date" type="date" class="input" />
            </div>
            <div>
              <label class="label">Ouverture de la découverte <span class="text-forest/40">(vide = dès le tirage)</span></label>
              <input v-model="dates.invisibility_reveal_open" type="datetime-local" class="input" />
            </div>
            <div>
              <label class="label">Fermeture de la découverte</label>
              <input v-model="dates.invisibility_reveal_close" type="datetime-local" class="input" />
            </div>
            <label class="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input v-model="invisibilityClosed" type="checkbox" class="h-5 w-5 accent-[#003B20]" /> Fermer manuellement les inscriptions au jeu</label>
          </div>
        </div>
        <div class="card space-y-4">
          <h2 class="font-display text-lg font-extrabold">E-mails via Resend <span class="chip bg-lime px-2 py-0.5 text-xs text-forest">recommandé</span></h2>
          <p class="text-xs text-forest/50">Aucun serveur SMTP nécessaire : les e-mails partent par l’API Resend. Si la clé est renseignée, elle est utilisée en priorité sur le SMTP ci-dessous.</p>
          <div class="grid gap-3">
            <div><label class="label">Clé API Resend</label><PasswordInput v-model="form.resend_api_key" autocomplete="off" placeholder="re_••••••••" /></div>
            <div><label class="label">Expéditeur affiché</label><input v-model="form.resend_from" class="input" placeholder="TORONTO GAME 2026 <no-reply@jaguarsunsa.com>" /></div>
          </div>
          <div class="mt-4 rounded-2xl border border-forest/10 bg-mint p-4">
            <h3 class="font-display font-extrabold">Secours Brevo <span class="chip bg-lime px-2 py-0.5 text-xs text-forest">recommandé — 300 e-mails/jour gratuits</span></h3>
            <p class="mt-1 text-xs text-forest/50">
              Quand le quota Resend est atteint, les e-mails basculent automatiquement sur Brevo — son API passe en HTTPS, jamais bloquée par l'hébergeur
              (contrairement au SMTP, que Render gratuit interdit). Créez un compte gratuit sur <code>brevo.com</code>, puis une clé dans
              <strong>SMTP &amp; API → Clés API</strong>, et vérifiez votre adresse expéditrice dans <strong>Expéditeurs</strong>.
            </p>
            <div class="mt-2"><label class="label">Clé API Brevo</label><PasswordInput v-model="form.brevo_api_key" autocomplete="off" placeholder="xkeysib-••••••••" /></div>
          </div>
          <div class="rounded-2xl bg-lime/20 border border-lime p-3 text-xs text-forest/70">
            <strong>Domaine vérifié :</strong> le domaine <code>jaguarsunsa.com</code> est vérifié sur Resend — les e-mails partent de <code>TORONTO GAME 2026 &lt;no-reply@jaguarsunsa.com&gt;</code> et peuvent atteindre <strong>toutes les adresses</strong>, y compris les @gs2e.ci des participants.
          </div>
        </div>

        <div class="card space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-extrabold">Serveur d’e-mails (SMTP) <span class="text-xs font-semibold text-forest/40">alternatif</span></h2>
            <label class="flex items-center gap-2 text-sm font-semibold">
              <input v-model="smtpEnabled" type="checkbox" class="h-5 w-5 accent-[#003B20]" />
              Activé
            </label>
          </div>
          <p class="text-xs text-forest/50">Sans SMTP configuré, les e-mails sont enregistrés en mode <strong>simulation</strong> (visibles dans l’onglet E-mails) sans envoi réel.</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="label">Hôte SMTP</label><input v-model="form.smtp_host" class="input" placeholder="smtp.gmail.com" /></div>
            <div><label class="label">Port</label><input v-model="form.smtp_port" type="number" class="input" placeholder="587" /></div>
            <div><label class="label">Utilisateur</label><input v-model="form.smtp_user" class="input" autocomplete="off" placeholder="compte@gs2e.ci" /></div>
            <div><label class="label">Mot de passe SMTP</label><PasswordInput v-model="form.smtp_pass" autocomplete="off" placeholder="••••••••" /></div>
            <div class="sm:col-span-2"><label class="label">Expéditeur affiché</label><input v-model="form.smtp_from" class="input" placeholder="TORONTO GAME 2026 <no-reply@gs2e.ci>" /></div>
          </div>
        </div>
        <div class="card space-y-3 border-2 border-flame/30">
          <h2 class="font-display text-lg font-extrabold">Annonce du match de football</h2>
          <p class="text-sm text-forest/70">
            Envoie à <strong>tous les participants déjà inscrits</strong> un e-mail unique leur présentant le match de football DSD vs DPEX, et les invitant à rejoindre l'activité depuis leur espace personnel. À utiliser une fois, juste après le déploiement.
          </p>
          <div class="flex items-center gap-3">
            <button type="button" class="btn-flame" :disabled="announceBusy || voletsAnnounced" @click="sendAnnounce">
              {{ voletsAnnounced ? 'Annonce déjà envoyée' : announceBusy ? 'Envoi…' : 'Envoyer l’annonce aux participants' }}
            </button>
            <span v-if="voletsAnnounced" class="text-xs font-semibold text-forest/50">Envoyée — l’envoi groupé n’est possible qu’une seule fois.</span>
          </div>
        </div>

        <div class="card space-y-3">
          <h2 class="font-display text-lg font-extrabold">Sécurité des participants</h2>
          <p class="text-sm text-forest/70">Chaque participant choisit son <strong>mot de passe</strong> à l’inscription. En cas d’oubli, réinitialisez-le depuis la fiche du participant (onglet Participants) : il recevra un mot de passe temporaire qu’il pourra modifier après connexion.</p>
        </div>
        <button class="btn-primary w-full py-4">Enregistrer les paramètres</button>
      </div>
    </form>

    <form class="card mt-6 grid max-w-2xl gap-4 sm:grid-cols-2" @submit.prevent="changePassword">
      <h2 class="font-display text-lg font-extrabold sm:col-span-2">Mot de passe administrateur</h2>
      <div><label class="label">Mot de passe actuel</label><PasswordInput v-model="pwd.current" required autocomplete="current-password" /></div>
      <div><label class="label">Nouveau mot de passe (10 caractères min.)</label><PasswordInput v-model="pwd.next" required minlength="10" autocomplete="new-password" /></div>
      <button class="btn-dark sm:col-span-2 sm:justify-self-end">Changer le mot de passe</button>
    </form>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import PasswordInput from '../../components/PasswordInput.vue'
import { api } from '../../api'
import { loadOverview, toast, uiConfirm } from '../../store'
import { formatDateTime, fromLocalInput, toLocalInput } from '../../utils'

const form = reactive({})
const dates = reactive({ registration_deadline: '', draw_publication_date: '', competition_start: '', football_deadline: '', football_match_date: '', invisibility_deadline: '', invisibility_reveal_open: '', invisibility_reveal_close: '' })
const state = ref(null)
const loaded = ref(false)
const pwd = reactive({ current: '', next: '' })
const announceBusy = ref(false)
const voletsAnnounced = ref(false)

async function sendAnnounce() {
  if (!(await uiConfirm({
    title: 'Envoyer l’annonce du match de football ?',
    message: 'Tous les participants déjà inscrits recevront un e-mail leur présentant le match de football DSD vs DPEX.\n\nCet envoi groupé n’est possible qu’une seule fois.',
    confirmLabel: 'Oui, envoyer à tous'
  }))) return
  announceBusy.value = true
  try {
    const res = await api.post('/admin/announce-volets', { confirm: true })
    voletsAnnounced.value = true
    toast(`Annonce envoyée à ${res.recipients} participant${res.recipients > 1 ? 's' : ''} — distribution en cours.`)
  } catch (err) {
    if (/déjà/.test(err.message)) voletsAnnounced.value = true
    toast(err.message, 'error')
  } finally { announceBusy.value = false }
}

const footballClosed = computed({
  get: () => form.football_closed === 'true',
  set: (v) => { form.football_closed = v ? 'true' : 'false' }
})
const invisibilityClosed = computed({
  get: () => form.invisibility_closed === 'true',
  set: (v) => { form.invisibility_closed = v ? 'true' : 'false' }
})
const invisibilityEnabled = computed({
  get: () => form.invisibility_enabled !== 'false',
  set: (v) => { form.invisibility_enabled = v ? 'true' : 'false' }
})
const smtpEnabled = computed({
  get: () => form.smtp_enabled === 'true',
  set: (v) => { form.smtp_enabled = v ? 'true' : 'false' }
})

function apply(res) {
  const typedPass = form.smtp_pass && form.smtp_pass !== '••••••••' ? form.smtp_pass : null
  Object.assign(form, res.settings)
  if (typedPass) form.smtp_pass = typedPass
  dates.registration_deadline = toLocalInput(res.settings.registration_deadline)
  dates.draw_publication_date = toLocalInput(res.settings.draw_publication_date)
  dates.competition_start = toLocalInput(res.settings.competition_start)
  dates.football_deadline = toLocalInput(res.settings.football_deadline)
  dates.football_match_date = toLocalInput(res.settings.football_match_date)
  dates.invisibility_deadline = toLocalInput(res.settings.invisibility_deadline)
  dates.invisibility_reveal_open = toLocalInput(res.settings.invisibility_reveal_open)
  dates.invisibility_reveal_close = toLocalInput(res.settings.invisibility_reveal_close)
  state.value = res.registration
  loaded.value = true
}

onMounted(async () => apply(await api.get('/admin/settings')))

async function persist(extra = {}) {
  try {
    const res = await api.put('/admin/settings', {
      ...form,
      registration_deadline: fromLocalInput(dates.registration_deadline),
      draw_publication_date: fromLocalInput(dates.draw_publication_date),
      competition_start: fromLocalInput(dates.competition_start),
      football_deadline: fromLocalInput(dates.football_deadline),
      football_match_date: fromLocalInput(dates.football_match_date),
      invisibility_deadline: fromLocalInput(dates.invisibility_deadline),
      invisibility_reveal_open: fromLocalInput(dates.invisibility_reveal_open),
      invisibility_reveal_close: fromLocalInput(dates.invisibility_reveal_close),
      ...extra
    })
    apply(res)
    loadOverview(true)
    toast('Paramètres enregistrés')
  } catch (err) { toast(err.message, 'error') }
}

const save = () => persist()
const toggleManual = () => persist({ registrations_closed: form.registrations_closed === 'true' ? 'false' : 'true' })

async function changePassword() {
  try {
    await api.put('/admin/password', pwd)
    Object.assign(pwd, { current: '', next: '' })
    toast('Mot de passe modifié')
  } catch (err) { toast(err.message, 'error') }
}
</script>
