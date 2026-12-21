<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Jeu d'invisibilité</h1>
    <p class="text-sm text-forest/60">Tirage en grande boucle sur les inscrits volontaires, découverte individuelle et visibilité totale. Les correspondances sont figées : aucune n'est jamais recalculée.</p>

    <div v-if="loading" class="card mt-6 animate-pulse py-12 text-center text-forest/40">Chargement…</div>

    <template v-else>
      <!-- Statistiques -->
      <div class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        <div v-for="s in statCards" :key="s.label" class="card !p-3.5 text-center">
          <p class="font-display text-2xl font-extrabold" :class="s.color">{{ s.value }}</p>
          <p class="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-forest/50">{{ s.label }}</p>
        </div>
      </div>

      <!-- Tirage -->
      <div class="card mt-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-extrabold">Tirage global</h2>
            <p v-if="report?.draw" class="mt-1 text-sm text-forest/60">
              Boucle de <strong>{{ report.draw.count }}</strong> inscrits — générée le {{ formatDateTime(report.draw.createdAt) }}
            </p>
            <p v-else class="mt-1 text-sm text-forest/60">Aucun tirage effectué. Il sera généré <strong>automatiquement juste après la clôture des inscriptions</strong>, sur les inscrits volontaires uniquement — vous pouvez aussi le lancer manuellement ici.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-if="!report?.draw" class="btn-flame btn-sm" :disabled="busy || !(report?.stats.registered >= 2)" @click="generateDraw">Générer le tirage</button>
            <template v-else>
              <button class="btn-ghost btn-sm" :disabled="busy" @click="verify">Vérifier l'intégrité</button>
              <button class="btn-danger btn-sm" :disabled="busy || report.stats.revealed > 0" :title="report.stats.revealed ? 'Impossible : des participants ont déjà découvert leur invisible' : ''" @click="generateDraw">Refaire le tirage</button>
              <button v-if="!report.announced" class="btn-primary btn-sm" :disabled="busy" @click="announce">Annoncer l'ouverture</button>
              <span v-else class="chip bg-lime px-3 py-1.5 text-xs font-bold text-forest">Ouverture annoncée</span>
            </template>
          </div>
        </div>
        <div v-if="report?.draw" class="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-mint p-3 text-xs">
          <span class="font-bold text-forest/60">Empreinte SHA-256 :</span>
          <code class="break-all font-mono text-forest/80">{{ report.draw.proof }}</code>
        </div>
        <div v-if="verifyResult" :class="['mt-3 flex items-center gap-2 rounded-xl p-3 text-sm font-semibold animate-pop', verifyResult.valid && verifyResult.singleLoop ? 'bg-lime/40 text-forest' : 'bg-red-50 text-red-700']">
          <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path v-if="verifyResult.valid" d="m5 12 5 5L20 7" /><path v-else d="M18 6 6 18M6 6l12 12" /></svg>
          {{ verifyResult.valid && verifyResult.singleLoop ? `Intégrité confirmée : boucle unique de ${verifyResult.count} correspondances, empreinte conforme.` : 'ATTENTION : l’empreinte ne correspond pas aux correspondances enregistrées !' }}
        </div>
        <p v-if="report?.stats.outsideDraw" class="mt-3 rounded-xl bg-flame-100 p-3 text-sm font-semibold text-flame-600 animate-pop">
          {{ report.stats.outsideDraw }} participant(s) inscrit(s) après le tirage sont hors de la boucle — aucune correspondance ne leur est attribuée.
        </p>
      </div>

      <!-- Migration depuis l'ancienne plateforme -->
      <div class="card mt-6 border-2 border-lime/50">
        <h2 class="font-display text-lg font-extrabold">Migration — déjà inscrits sur l'ancienne plateforme</h2>
        <p class="mt-1 text-sm text-forest/60">
          Collez les e-mails des personnes déjà inscrites au jeu d'invisibilité sur l'autre plateforme (un par ligne, ou séparés par des virgules).
          Celles qui ont déjà un compte ici seront <strong>inscrites automatiquement</strong> et recevront un e-mail de confirmation leur rappelant de renseigner leurs préférences cadeaux ;
          celles qui n'ont pas de compte recevront une invitation à en créer un.
        </p>
        <div class="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <textarea v-model="migrationText" rows="6" class="input font-mono text-xs" placeholder="prenom.nom@gs2e.ci&#10;autre.collegue@gs2e.ci&#10;…" :disabled="busy" />
            <div class="mt-2 flex flex-wrap gap-2">
              <button class="btn-ghost btn-sm" :disabled="busy || !migrationText.trim()" @click="previewMigration">Analyser</button>
              <button v-if="migrationPreview" class="btn-primary btn-sm" :disabled="busy || !(migrationPreview.total)" @click="commitMigration">
                {{ busy ? 'Migration…' : `Migrer et alerter (${migrationPreview.total})` }}
              </button>
              <button v-if="migrationPreview" class="btn-ghost btn-sm" :disabled="busy" @click="migrationPreview = null">Réinitialiser</button>
            </div>
          </div>
          <div v-if="migrationPreview" class="space-y-2 text-sm animate-pop">
            <div class="flex flex-wrap gap-2">
              <span class="chip bg-lime px-2.5 py-1 text-xs font-bold text-forest">{{ migrationPreview.withAccount.length }} avec compte — inscription auto</span>
              <span class="chip bg-flame-100 px-2.5 py-1 text-xs font-bold text-flame-600">{{ migrationPreview.noAccount.length }} sans compte — invitation</span>
              <span class="chip bg-mint px-2.5 py-1 text-xs font-bold text-forest/60">{{ migrationPreview.alreadyRegistered.length }} déjà inscrit(s) ici</span>
              <span v-if="migrationPreview.invalid.length" class="chip bg-red-100 px-2.5 py-1 text-xs font-bold text-red-600">{{ migrationPreview.invalid.length }} invalide(s)</span>
            </div>
            <div class="max-h-44 space-y-1 overflow-auto rounded-xl bg-mint p-3 text-xs scrollbar-thin">
              <p v-for="m in migrationPreview.withAccount" :key="'w' + m.email"><strong>{{ m.firstName }} {{ m.lastName }}</strong> — {{ m.email }} <span class="text-forest">→ inscrit auto + e-mail</span></p>
              <p v-for="m in migrationPreview.noAccount" :key="'n' + m.email">{{ m.email }} <span class="text-flame-600">→ invitation à créer un compte</span></p>
              <p v-for="m in migrationPreview.alreadyRegistered" :key="'a' + m.email"><strong>{{ m.firstName }} {{ m.lastName }}</strong> — {{ m.email }} <span class="text-forest/50">→ déjà inscrit, rappel préférences</span></p>
              <p v-for="(e, i) in migrationPreview.invalid" :key="'i' + i" class="text-red-600">{{ e }} — invalide ou e-mail non professionnel</p>
            </div>
          </div>
          <p v-else class="self-center text-xs italic text-forest/40">L'analyse classe chaque e-mail sans rien enregistrer ni envoyer.</p>
        </div>
        <div v-if="migrationReport" class="mt-4 rounded-xl bg-lime/30 p-3 text-sm font-semibold animate-pop">
          Migration effectuée : {{ migrationReport.registeredNow }} inscription(s) reprise(s), {{ migrationReport.collaboratorsAdded }} collaborateur(s) ajouté(s),
          {{ migrationReport.mailsWithAccount }} e-mail(s) « déjà inscrit » et {{ migrationReport.mailsNoAccount }} invitation(s) à créer un compte envoyés.
        </div>
      </div>

      <!-- Inscription individuelle par recherche de nom -->
      <div class="card mt-6 border-2 border-forest/15">
        <h2 class="font-display text-lg font-extrabold">Inscrire un participant par son nom</h2>
        <p class="mt-1 text-sm text-forest/60">
          Certains se sont inscrits sur la plateforme avec leur propre compte sans cocher le jeu.
          Cherchez-les par nom ou e-mail : un clic les inscrit au jeu d'invisibilité et leur envoie l'e-mail de confirmation avec le rappel des préférences cadeaux.
        </p>
        <div class="mt-3 flex gap-2">
          <input v-model.trim="peopleQuery" class="input" placeholder="Nom, prénom ou e-mail du participant…" @input="searchPeople" />
        </div>
        <div v-if="peopleQuery.length >= 2" class="mt-3">
          <div v-if="peopleResults.length" class="space-y-2">
            <div v-for="p in peopleResults" :key="p.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border-2 px-4 py-2.5" :class="p.registered ? 'border-lime/50 bg-lime/5' : 'border-forest/10'">
              <p class="font-semibold">{{ p.name }}</p>
              <p class="text-xs text-forest/50">{{ p.email }}</p>
              <span v-if="p.registered" class="chip ml-auto bg-lime px-2.5 py-1 text-[10px] font-bold text-forest">Déjà inscrit au jeu</span>
              <button v-else class="btn-flame btn-sm ml-auto" :disabled="busy" @click="registerOne(p)">Inscrire et alerter</button>
            </div>
          </div>
          <p v-else class="rounded-xl bg-mint p-3 text-sm text-forest/50">Aucun participant trouvé pour « {{ peopleQuery }} ».</p>
        </div>
      </div>

      <!-- Invitation des participants existants -->
      <div class="card mt-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-extrabold">Inviter les participants au jeu</h2>
            <p class="mt-1 text-sm text-forest/60">Envoie un e-mail d'invitation à tous les participants ayant déjà un compte mais pas encore inscrits au jeu d'invisibilité — sans lien, avec instructions simples.</p>
          </div>
          <button class="btn-flame btn-sm" :disabled="busy" @click="inviteAll">Inviter les non-inscrits</button>
        </div>
      </div>

      <!-- Correspondances du tirage (visibilité totale admin) -->
      <div v-if="pairs" class="card mt-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-extrabold">Correspondances du tirage <span class="text-sm font-semibold text-forest/40">({{ pairs.pairs.length }})</span></h2>
            <p class="mt-1 text-sm text-forest/60">Visibilité totale réservée à l'administration : qui offre à qui, et qui a déjà découvert son invisible.</p>
          </div>
          <input v-model.trim="pairSearch" class="input !w-64" placeholder="Rechercher un nom…" />
        </div>
        <div class="mt-3 max-h-96 overflow-auto scrollbar-thin">
          <table class="table-x min-w-[620px] text-sm">
            <thead class="sticky top-0 bg-white"><tr><th>Donneur</th><th>Statut</th><th></th><th>Bénéficiaire</th><th>Service</th><th>Préférences du bénéficiaire</th></tr></thead>
            <tbody>
              <tr v-for="(p, i) in filteredPairs" :key="i">
                <td class="!py-1.5 font-semibold">{{ p.giver.name }}</td>
                <td class="!py-1.5">
                  <span v-if="p.giver.revealed" class="chip bg-lime px-2 py-0.5 text-[10px] font-bold text-forest">A découvert</span>
                  <span v-else-if="p.giver.registered" class="chip bg-forest px-2 py-0.5 text-[10px] font-bold text-lime">Inscrit</span>
                  <span v-else class="chip bg-mint px-2 py-0.5 text-[10px] font-bold text-forest/50">Non inscrit</span>
                </td>
                <td class="!py-1.5 text-forest/40">offre à</td>
                <td class="!py-1.5 font-semibold">{{ p.receiver.name }}</td>
                <td class="!py-1.5 text-xs text-forest/60">{{ p.receiver.department || '—' }}</td>
                <td class="!py-1.5 text-xs text-forest/60">{{ receiverPrefs(p.receiver) }}</td>
              </tr>
              <tr v-if="!filteredPairs.length"><td colspan="6" class="py-6 text-center text-forest/40">Aucune correspondance.</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Listes de suivi -->
      <div class="card mt-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-extrabold">Listes de suivi</h2>
            <p class="mt-1 text-sm text-forest/60">Calculées à partir des données réelles — exportables au format Excel.</p>
          </div>
          <button class="btn-dark btn-sm" @click="download('/admin/invisibility/export', 'jeu-invisibilite-listes.xlsx')">Exporter tout (Excel)</button>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button v-for="t in listTabs" :key="t.key" :class="['rounded-full px-4 py-2 text-sm font-bold transition', tab === t.key ? 'bg-forest text-lime' : 'bg-mint text-forest/60 hover:bg-lime/40']" @click="tab = t.key">
            {{ t.short }} <span class="opacity-70">({{ report?.lists[t.key]?.length ?? 0 }})</span>
          </button>
        </div>
        <div class="mt-2 flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-forest/50">{{ listTabs.find((t) => t.key === tab)?.hint }}</p>
          <button class="btn-ghost btn-sm shrink-0" @click="download(`/admin/invisibility/export?list=${tab}`, `jeu-invisibilite-liste-${tab}.xlsx`)">Exporter cette liste</button>
        </div>
        <div class="mt-3 overflow-x-auto scrollbar-thin">
          <table class="table-x min-w-[520px] text-sm">
            <thead><tr><th>Nom</th><th>Prénom</th><th>E-mail</th><th>Service</th><th v-if="tab !== 'B'">Découvert</th><th v-if="tab === 'C' || tab === 'D'">Collègue concerné</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in report?.lists[tab] || []" :key="r.email + i">
                <td class="!py-1.5 font-semibold">{{ r.last_name }}</td>
                <td class="!py-1.5">{{ r.first_name }}</td>
                <td class="!py-1.5">{{ r.email }}</td>
                <td class="!py-1.5">{{ r.department || '—' }}</td>
                <td v-if="tab !== 'B'" class="!py-1.5">
                  <span :class="['chip px-2 py-0.5 text-[10px] font-bold', r.revealed_at ? 'bg-lime text-forest' : 'bg-mint text-forest/50']">{{ r.revealed_at ? 'Oui' : 'Non' }}</span>
                </td>
                <td v-if="tab === 'C'" class="!py-1.5 text-forest/60">{{ r.giver_first_name }} {{ r.giver_last_name }} <span class="text-xs text-flame-600">(non inscrit)</span></td>
                <td v-if="tab === 'D'" class="!py-1.5 text-forest/60">{{ r.receiver_first_name }} {{ r.receiver_last_name }} <span class="text-xs text-flame-600">(non inscrit)</span></td>
              </tr>
              <tr v-if="!(report?.lists[tab] || []).length"><td colspan="6" class="py-6 text-center text-forest/40">Liste vide.</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Retardataires : chaînes circulaires indépendantes du tirage principal -->
      <LateWaveAdmin class="mt-8" />

    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import LateWaveAdmin from '../../components/LateWaveAdmin.vue'
import { api } from '../../api'
import { toast, uiConfirm } from '../../store'
import { formatDateTime } from '../../utils'

const loading = ref(true)
const busy = ref(false)
const report = ref(null)
const collaborators = ref([])
const imports = ref([])
const preview = ref(null)
const dragging = ref(false)
const verifyResult = ref(null)
const tab = ref('A')
const search = ref('')
const migrationText = ref('')
const migrationPreview = ref(null)
const migrationReport = ref(null)
const pairs = ref(null)
const pairSearch = ref('')
const peopleQuery = ref('')
const peopleResults = ref([])

let searchTimer = null
function searchPeople() {
  clearTimeout(searchTimer)
  if (peopleQuery.value.length < 2) { peopleResults.value = []; return }
  searchTimer = setTimeout(async () => {
    try {
      const res = await api.get(`/admin/invisibility/people?q=${encodeURIComponent(peopleQuery.value)}`)
      peopleResults.value = res.people
    } catch { /* saisie en cours */ }
  }, 300)
}

async function registerOne(p) {
  if (!(await uiConfirm({
    title: `Inscrire ${p.name} au jeu d’invisibilité ?`,
    message: `Il/elle recevra un e-mail « inscription confirmée » avec le rappel de renseigner taille, pointure et préférences cadeaux.`,
    confirmLabel: 'Inscrire et alerter'
  }))) return
  busy.value = true
  try {
    await api.post('/admin/invisibility/register-one', { participantId: p.id })
    toast(`${p.name} inscrit(e) et alerté(e)`)
    p.registered = true
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

const filteredPairs = computed(() => {
  const q = pairSearch.value.toLowerCase()
  const list = pairs.value?.pairs || []
  if (!q) return list
  return list.filter((p) => `${p.giver.name} ${p.receiver.name}`.toLowerCase().includes(q))
})

function receiverPrefs(r) {
  const bits = []
  if (r.clothingSize) bits.push(`taille ${r.clothingSize}`)
  if (r.shoeSize) bits.push(`pointure ${r.shoeSize}`)
  if (r.wishlist) bits.push(r.wishlist.length > 60 ? r.wishlist.slice(0, 60) + '…' : r.wishlist)
  return bits.join(' · ') || '—'
}

async function previewMigration() {
  busy.value = true
  migrationReport.value = null
  try {
    migrationPreview.value = await api.post('/admin/invisibility/migration/preview', { emails: migrationText.value })
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function commitMigration() {
  const n = migrationPreview.value.total
  const recipients = migrationPreview.value.withAccount.length + migrationPreview.value.alreadyRegistered.length + migrationPreview.value.noAccount.length
  if (!(await uiConfirm({
    title: `Migrer ${n} e-mail(s) et envoyer les alertes ?`,
    message: `${migrationPreview.value.withAccount.length} inscription(s) seront reprises automatiquement.\n${recipients} e-mail(s) seront envoyés (confirmation « déjà inscrit » ou invitation à créer un compte).`,
    confirmLabel: 'Migrer et envoyer'
  }))) return
  busy.value = true
  try {
    migrationReport.value = await api.post('/admin/invisibility/migration/commit', { emails: migrationText.value, confirm: true })
    toast('Migration effectuée et alertes envoyées')
    migrationText.value = ''
    migrationPreview.value = null
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function inviteAll() {
  if (!(await uiConfirm({
    title: 'Inviter les participants au jeu d’invisibilité ?',
    message: 'Tous les participants ayant un compte mais pas encore inscrits au jeu recevront un e-mail d’invitation (sans lien, avec instructions simples).',
    confirmLabel: 'Envoyer les invitations'
  }))) return
  busy.value = true
  try {
    const res = await api.post('/admin/invisibility/invite', { confirm: true })
    toast(res.recipients ? `${res.recipients} invitation(s) envoyée(s)` : res.message)
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

// mode volontaires : seuls les inscrits composent la boucle — plus de listes B/C/D
const listTabs = [
  { key: 'A', short: 'Inscrits au jeu', hint: 'Participants inscrits — la boucle du tirage ne contient qu’eux.' }
]

const statCards = computed(() => {
  const s = report.value?.stats || {}
  return [
    { label: 'Inscrits au jeu', value: s.registered ?? 0, color: 'text-forest' },
    { label: 'Ont découvert', value: s.revealed ?? 0, color: 'text-forest' },
    { label: 'Pas encore découvert', value: s.notRevealed ?? 0, color: 'text-forest/60' }
  ]
})

const filteredCollaborators = computed(() => {
  const q = search.value.toLowerCase()
  if (!q) return collaborators.value
  return collaborators.value.filter((c) => `${c.last_name} ${c.first_name} ${c.email} ${c.department}`.toLowerCase().includes(q))
})

async function load() {
  loading.value = true
  try {
    const [rep, cols, imp, prs] = await Promise.all([
      api.get('/admin/invisibility/report'),
      api.get('/admin/invisibility/collaborators'),
      api.get('/admin/invisibility/imports'),
      api.get('/admin/invisibility/pairs')
    ])
    report.value = rep
    collaborators.value = cols
    imports.value = imp
    pairs.value = prs.batch ? prs : null
  } catch (err) { toast(err.message, 'error') } finally { loading.value = false }
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

async function analyze(file) {
  if (!file) return
  if (file.size > 10 * 1024 * 1024) { toast('Fichier trop volumineux (10 Mo maximum)', 'error'); return }
  busy.value = true
  try {
    const content = await readFile(file)
    const parsed = await api.post('/admin/invisibility/import/preview', { filename: file.name, content })
    parsed._content = content
    preview.value = parsed
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}
const onPick = (e) => { analyze(e.target.files[0]); e.target.value = '' }
const onDrop = (e) => { dragging.value = false; analyze(e.dataTransfer.files[0]) }

function rowCls(status) {
  return { new: '', update: 'bg-lime/10', duplicate: 'bg-flame-100/60', invalid: 'bg-red-50' }[status] || ''
}
function statusLabel(r) {
  return { new: 'Nouveau', update: 'Mise à jour', duplicate: r.reason, invalid: r.reason }[r.status] || r.status
}

async function commit() {
  if (!(await uiConfirm({
    title: `Importer ${preview.value.stats.valid} collaborateurs ?`,
    message: `Le fichier « ${preview.value.filename} » sera enregistré définitivement.\n\n${preview.value.stats.new} nouveaux et ${preview.value.stats.update} mises à jour — aucune suppression. Les inscriptions et attributions déjà enregistrées sont conservées.`,
    confirmLabel: "Valider l'import"
  }))) return
  busy.value = true
  try {
    const content = preview.value._content
    const res = await api.post('/admin/invisibility/import/commit', { filename: preview.value.filename, content, confirm: true })
    toast(`${res.imported} collaborateurs importés`)
    preview.value = null
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function generateDraw() {
  const again = !!report.value?.draw
  if (!(await uiConfirm({
    title: again ? 'Refaire entièrement le tirage ?' : 'Générer le tirage global ?',
    message: again
      ? 'Les correspondances actuelles seront remplacées par une nouvelle boucle. Cette action est impossible dès qu’un participant a découvert son invisible.'
      : `Le tirage portera sur les ${report.value?.stats.registered} inscrits volontaires — une grande boucle où chacun offre une fois et reçoit une fois. Une fois des invisibles découverts, il deviendra définitivement figé.`,
    confirmLabel: again ? 'Refaire le tirage' : 'Générer la boucle',
    danger: again
  }))) return
  busy.value = true
  try {
    const res = await api.post('/admin/invisibility/draw', { confirm: true })
    toast(`Boucle de ${res.count} collaborateurs générée`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function verify() {
  verifyResult.value = null
  busy.value = true
  try { verifyResult.value = await api.get('/admin/invisibility/draw/verify') } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function announce() {
  if (!(await uiConfirm({ title: 'Annoncer l’ouverture de la découverte ?', message: 'Tous les inscrits qui n’ont pas encore révélé leur invisible recevront un e-mail (aucun nom de collègue n’y figure) et une notification apparaîtra sur la plateforme.', confirmLabel: 'Envoyer l’annonce' }))) return
  busy.value = true
  try {
    const res = await api.post('/admin/invisibility/announce')
    toast(`Annonce envoyée à ${res.recipients} participant(s)`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function download(url, filename) {
  try { await api.download(url, filename) } catch (err) { toast(err.message, 'error') }
}

onMounted(load)
</script>
