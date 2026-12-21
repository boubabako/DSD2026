<template>
  <div>
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">E-mails</h1>
        <p class="text-sm text-forest/60">Alertes automatiques envoyées aux participants : inscription, mot de passe, tirages publiés, matchs programmés et rappels.</p>
      </div>
      <div class="flex gap-2">
        <RouterLink to="/admin/parametres" class="btn-ghost btn-sm">Configurer le SMTP</RouterLink>
        <button class="btn-dark btn-sm" :disabled="retrying" @click="retry">{{ retrying ? '…' : 'Renvoyer les échecs' }}</button>
      </div>
    </div>

    <!-- Statistiques -->
    <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div v-for="s in statCards" :key="s.label" class="card !p-4 text-center">
        <p class="font-display text-2xl font-extrabold" :class="s.cls">{{ s.value }}</p>
        <p class="text-xs font-semibold uppercase tracking-wide text-forest/50">{{ s.label }}</p>
      </div>
    </div>

    <!-- Quotas Resend -->
    <div v-if="quota" class="card mt-5 border-2 border-forest/10">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-display font-extrabold">Quotas Resend (offre gratuite)</h2>
        <span class="text-xs text-forest/50">les e-mails excédentaires sont mis en file et renvoyés automatiquement</span>
      </div>
      <div class="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <div class="flex justify-between text-xs font-bold text-forest/60"><span>Aujourd'hui</span><span>{{ quota.sent_today }}/{{ quota.daily_limit }}</span></div>
          <div class="mt-1 h-2.5 overflow-hidden rounded-full bg-mint">
            <div class="h-full rounded-full transition-all duration-700" :class="quota.sent_today >= quota.daily_limit * 0.9 ? 'bg-flame' : 'bg-forest'" :style="{ width: `${Math.min(100, (quota.sent_today / quota.daily_limit) * 100)}%` }" />
          </div>
        </div>
        <div>
          <div class="flex justify-between text-xs font-bold text-forest/60"><span>Ce mois</span><span>{{ quota.sent_month }}/{{ quota.monthly_limit }}</span></div>
          <div class="mt-1 h-2.5 overflow-hidden rounded-full bg-mint">
            <div class="h-full rounded-full transition-all duration-700" :class="quota.sent_month >= quota.monthly_limit * 0.9 ? 'bg-flame' : 'bg-lime'" :style="{ width: `${Math.min(100, (quota.sent_month / quota.monthly_limit) * 100)}%` }" />
          </div>
        </div>
      </div>
      <p v-if="quota.pending" class="mt-2 text-xs font-semibold text-flame">{{ quota.pending }} e-mail(s) en file d'attente — priorité aux mots de passe et convocations.</p>
    </div>

    <!-- Envoi non configuré -->
    <div v-if="smtpInfo && !smtpActive" class="card mt-5 flex items-start gap-3 border-2 border-flame/30 bg-flame-100/50 text-sm">
      <svg class="h-5 w-5 shrink-0 text-flame" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
      <span><strong>Envoi non configuré.</strong> Les e-mails sont enregistrés en mode simulation : ils apparaissent ici mais ne sont pas réellement envoyés. Renseignez la clé API Resend ou un serveur SMTP dans <RouterLink to="/admin/parametres" class="font-bold underline">Paramètres</RouterLink> pour activer l'envoi réel.</span>
    </div>
    <div v-else-if="smtpInfo && resendActive" class="card mt-5 flex items-start gap-3 border-2 border-lime bg-lime/20 text-sm">
      <svg class="h-5 w-5 shrink-0 text-forest" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 13 4 4L19 7" /></svg>
      <span><strong>Resend actif.</strong> Les e-mails sont réellement envoyés via l’API Resend au nom de <strong>TORONTO 2026</strong>.</span>
    </div>

    <!-- Test d'envoi -->
    <form class="card mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" @submit.prevent="sendTest">
      <div class="flex-1">
        <label class="label">Envoyer un e-mail de test</label>
        <input v-model.trim="testTo" type="email" required class="input" placeholder="prenom.nom@gs2e.ci" />
        <p class="mt-1 text-[11px] text-forest/40">« Tester » passe par le canal normal (Resend) — « Tester le SMTP » force le passage par Zoho/le serveur SMTP configuré.</p>
      </div>
      <button class="btn-primary" :disabled="testing">{{ testing ? 'Envoi…' : 'Tester' }}</button>
      <button type="button" class="btn-dark" :disabled="testingSmtp" @click.prevent="sendTestSmtp">{{ testingSmtp ? 'Test SMTP…' : 'Tester le SMTP' }}</button>
    </form>
    <!-- diagnostic SMTP détaillé -->
    <div v-if="smtpDiag" :class="['card mt-3 border-2 text-sm animate-pop', smtpDiag.result === 'sent' ? 'border-lime bg-lime/20' : 'border-red-300 bg-red-50']">
      <p class="font-extrabold">{{ smtpDiag.result === 'sent' ? '✓ SMTP opérationnel — e-mail envoyé via le serveur SMTP !' : '✗ Étape « ' + smtpDiag.step + ' » en échec' }}</p>
      <p v-if="smtpDiag.error" class="mt-1 font-mono text-xs text-red-600">{{ smtpDiag.error }}</p>
      <p v-if="smtpDiag.hint" class="mt-1 font-semibold">{{ smtpDiag.hint }}</p>
      <p v-if="smtpDiag.result === 'sent'" class="mt-1 text-forest/60">Vérifiez la boîte de réception du destinataire (et les spams). Le relais SMTP prendra automatiquement le relais quand le quota Resend sera atteint.</p>
    </div>

    <!-- Diffusion groupée -->
    <details class="card mt-5">
      <summary class="cursor-pointer font-display font-extrabold">Diffusion à tous les participants</summary>
      <form class="mt-4 space-y-3" @submit.prevent="broadcast">
        <div><label class="label">Sujet</label><input v-model="bc.subject" required maxlength="200" class="input" placeholder="Ex : Les compétitions commencent jeudi !" /></div>
        <div><label class="label">Message</label><textarea v-model="bc.message" rows="4" required maxlength="5000" class="input" placeholder="Votre message à tous les participants…" /></div>
        <div class="flex items-center justify-between">
          <p class="text-xs text-forest/50">Le message sera envoyé à tous les inscrits, précédé de « Bonjour [prénom] ».</p>
          <button class="btn-dark" :disabled="bcasting">{{ bcasting ? 'Envoi…' : 'Diffuser' }}</button>
        </div>
      </form>
    </details>

    <!-- Journal -->
    <div class="mt-6 flex flex-wrap items-center gap-3">
      <input v-model.trim="q" class="input max-w-xs" placeholder="Rechercher un destinataire…" @input="load" />
      <select v-model="statusFilter" class="input max-w-[180px]" @change="load">
        <option value="">Tous statuts</option>
        <option value="sent">Envoyés</option>
        <option value="simulated">Simulés</option>
        <option value="pending">En attente</option>
        <option value="deferred">Différés</option>
        <option value="cancelled">Annulés</option>
        <option value="failed">Échecs</option>
      </select>
      <!-- actions groupées sur la sélection -->
      <div v-if="selected.size" class="flex flex-wrap items-center gap-2 rounded-2xl bg-forest px-3 py-2 text-white animate-pop">
        <span class="text-xs font-bold">{{ selected.size }} sélectionné(s)</span>
        <button class="rounded-full bg-flame px-3 py-1 text-xs font-bold transition hover:scale-105" :disabled="actionBusy" @click="bulk('cancel')">Annuler l'envoi</button>
        <button class="rounded-full bg-lime px-3 py-1 text-xs font-bold text-forest transition hover:scale-105" :disabled="actionBusy" @click="bulk('requeue')">Remettre en file</button>
        <button class="rounded-full bg-red-500 px-3 py-1 text-xs font-bold transition hover:scale-105" :disabled="actionBusy" @click="bulk('delete')">Supprimer</button>
        <button class="text-xs font-bold text-white/60 hover:text-white" @click="selected = new Set()">✕</button>
      </div>
    </div>

    <div class="card mt-4 overflow-hidden !p-0">
      <div class="overflow-x-auto scrollbar-thin">
        <table class="table-x min-w-[700px]">
          <thead><tr>
            <th class="w-8"><input type="checkbox" class="h-4 w-4 accent-[#003B20]" :checked="allChecked" @change="toggleAll" /></th>
            <th>Destinataire</th><th>Sujet</th><th>Type</th><th>Statut</th><th>Date</th>
          </tr></thead>
          <tbody>
            <tr v-for="e in items" :key="e.id" :class="selected.has(e.id) ? 'bg-lime/10' : ''">
              <td><input type="checkbox" class="h-4 w-4 accent-[#003B20]" :checked="selected.has(e.id)" @change="toggle(e.id)" /></td>
              <td class="font-semibold">{{ e.recipient }}</td>
              <td class="max-w-[300px] truncate">{{ e.subject }}</td>
              <td><span class="chip bg-mint px-2 py-0.5 text-[11px]">{{ typeLabels[e.type] || e.type }}</span></td>
              <td>
                <span :class="['chip px-2 py-0.5 text-[11px] font-bold', statusCls[e.status]]">{{ statusLabels[e.status] }}</span>
                <p v-if="e.error" class="mt-1 max-w-[200px] truncate text-[11px] text-red-500" :title="e.error">{{ e.error }}</p>
              </td>
              <td class="text-xs text-forest/50">{{ formatDateTime(e.created_at) }}</td>
            </tr>
            <tr v-if="!items.length"><td colspan="6" class="py-10 text-center text-forest/40">Aucun e-mail pour le moment.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { api } from '../../api'
import { toast , uiConfirm } from '../../store'
import { formatDateTime } from '../../utils'

const items = ref([])
const stats = ref({})
const quota = ref(null)
const q = ref('')
const statusFilter = ref('')
const testTo = ref('')
const testing = ref(false)
const retrying = ref(false)
const bcasting = ref(false)
const smtpInfo = ref(null)
const bc = reactive({ subject: '', message: '' })

const typeLabels = { registration: 'Inscription', password: 'Mot de passe', draw: 'Tirage', match: 'Match', 'match-reminder': 'Rappel match', reminder: 'Rappel', broadcast: 'Diffusion', test: 'Test', info: 'Info' }
const statusLabels = { sent: 'Envoyé', simulated: 'Simulé', pending: 'En attente', deferred: 'Différé', cancelled: 'Annulé', failed: 'Échec' }
const statusCls = { sent: 'bg-lime text-forest', simulated: 'bg-mint text-forest/60', pending: 'bg-flame-100 text-flame-600', deferred: 'bg-flame-100 text-flame-600', cancelled: 'bg-mint text-forest/40 line-through', failed: 'bg-red-50 text-red-600' }

// sélection multiple + actions groupées (annuler / remettre en file / supprimer)
const selected = ref(new Set())
const actionBusy = ref(false)
const allChecked = computed(() => items.value.length > 0 && items.value.every((e) => selected.value.has(e.id)))
function toggle(id) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
function toggleAll() {
  selected.value = allChecked.value ? new Set() : new Set(items.value.map((e) => e.id))
}
async function bulk(action) {
  const ids = [...selected.value]
  const labels = { cancel: 'annuler l’envoi de', requeue: 'remettre en file', delete: 'supprimer définitivement' }
  if (!(await uiConfirm({
    title: `${labels[action][0].toUpperCase()}${labels[action].slice(1)} ${ids.length} e-mail(s) ?`,
    message: action === 'cancel' ? 'Ils ne partiront jamais (réversible en les remettant en file).' : action === 'delete' ? 'Les lignes disparaîtront du journal — irréversible.' : 'Ils repartiront lors du prochain cycle d’envoi.',
    confirmLabel: 'Confirmer',
    danger: action !== 'requeue'
  }))) return
  actionBusy.value = true
  try {
    const res = await api.post(`/admin/emails/${action}`, { ids })
    toast(`${res.cancelled || res.requeued || res.deleted || 0} e-mail(s) traité(s)`)
    selected.value = new Set()
    load()
  } catch (err) { toast(err.message, 'error') } finally { actionBusy.value = false }
}

const statCards = computed(() => [
  { label: 'Envoyés', value: stats.value.sent || 0, cls: 'text-forest' },
  { label: 'Simulés', value: stats.value.simulated || 0, cls: 'text-forest/60' },
  { label: 'En attente', value: stats.value.pending || 0, cls: 'text-flame' },
  { label: 'Échecs', value: stats.value.failed || 0, cls: 'text-red-500' }
])

const resendActive = computed(() => !!smtpInfo.value?.resend_api_key)
const smtpActive = computed(() => resendActive.value || (smtpInfo.value?.smtp_enabled === 'true' && smtpInfo.value?.smtp_host))

async function load() {
  const params = new URLSearchParams()
  if (q.value) params.set('q', q.value)
  if (statusFilter.value) params.set('status', statusFilter.value)
  const res = await api.get(`/admin/emails?${params}`)
  items.value = res.emails
  stats.value = res.stats
  quota.value = res.quota || null
}

onMounted(async () => {
  load()
  smtpInfo.value = (await api.get('/admin/settings')).settings
})

async function sendTest() {
  testing.value = true
  try {
    const res = await api.post('/admin/emails/test', { to: testTo.value })
    const msg = { sent: 'E-mail de test envoyé !', simulated: 'Test enregistré (mode simulation)', failed: 'Échec de l’envoi — vérifiez le SMTP', pending: 'En file d’attente' }[res.result]
    toast(msg, res.result === 'failed' ? 'error' : 'success')
    testTo.value = ''
    load()
  } catch (err) { toast(err.message, 'error') } finally { testing.value = false }
}

const testingSmtp = ref(false)
const smtpDiag = ref(null)
async function sendTestSmtp() {
  if (!testTo.value) { toast('Saisissez une adresse de test', 'error'); return }
  testingSmtp.value = true
  smtpDiag.value = null
  try {
    const res = await api.post('/admin/emails/test-smtp', { to: testTo.value })
    smtpDiag.value = res
  } catch (err) {
    smtpDiag.value = { result: 'failed', step: 'requête', error: err.message, hint: '' }
  } finally {
    testingSmtp.value = false
  }
}

async function retry() {
  retrying.value = true
  try {
    const res = await api.post('/admin/emails/retry')
    toast(res.retried ? `${res.retried} e-mail(s) relancé(s)` : 'Aucun e-mail à relancer')
    load()
  } catch (err) { toast(err.message, 'error') } finally { retrying.value = false }
}

async function broadcast() {
  if (!(await uiConfirm({ title: 'Diffusion générale', message: 'Ce message sera envoyé par e-mail à TOUS les participants inscrits.', confirmLabel: 'Diffuser à tous' }))) return
  bcasting.value = true
  try {
    const res = await api.post('/admin/emails/broadcast', bc)
    toast(`${res.queued} e-mail(s) mis en file d’envoi`)
    Object.assign(bc, { subject: '', message: '' })
    load()
  } catch (err) { toast(err.message, 'error') } finally { bcasting.value = false }
}
</script>
