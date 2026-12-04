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
          <h2 class="font-display text-lg font-extrabold">E-mails via Resend <span class="chip bg-lime px-2 py-0.5 text-xs text-forest">recommandé</span></h2>
          <p class="text-xs text-forest/50">Aucun serveur SMTP nécessaire : les e-mails partent par l’API Resend. Si la clé est renseignée, elle est utilisée en priorité sur le SMTP ci-dessous.</p>
          <div class="grid gap-3">
            <div><label class="label">Clé API Resend</label><PasswordInput v-model="form.resend_api_key" autocomplete="off" placeholder="re_••••••••" /></div>
            <div><label class="label">Expéditeur affiché</label><input v-model="form.resend_from" class="input" placeholder="DSD GAME 2026 <no-reply@jaguarsunsa.com>" /></div>
          </div>
          <div class="rounded-2xl bg-lime/20 border border-lime p-3 text-xs text-forest/70">
            <strong>Domaine vérifié :</strong> le domaine <code>jaguarsunsa.com</code> est vérifié sur Resend — les e-mails partent de <code>DSD GAME 2026 &lt;no-reply@jaguarsunsa.com&gt;</code> et peuvent atteindre <strong>toutes les adresses</strong>, y compris les @gs2e.ci des participants.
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
            <div class="sm:col-span-2"><label class="label">Expéditeur affiché</label><input v-model="form.smtp_from" class="input" placeholder="DSD 2026 <no-reply@gs2e.ci>" /></div>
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
import { loadOverview, toast } from '../../store'
import { formatDateTime, fromLocalInput, toLocalInput } from '../../utils'

const form = reactive({})
const dates = reactive({ registration_deadline: '', draw_publication_date: '', competition_start: '' })
const state = ref(null)
const loaded = ref(false)
const pwd = reactive({ current: '', next: '' })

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
