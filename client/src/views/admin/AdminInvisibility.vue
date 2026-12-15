<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Jeu d'invisibilité</h1>
    <p class="text-sm text-forest/60">Collaborateurs, tirage global en grande boucle, découverte individuelle et listes de suivi. Les correspondances sont figées : aucune n'est jamais recalculée.</p>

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
              Boucle de <strong>{{ report.draw.count }}</strong> collaborateurs — générée le {{ formatDateTime(report.draw.createdAt) }}
            </p>
            <p v-else class="mt-1 text-sm text-forest/60">Aucun tirage effectué. Il porte sur <strong>toute la liste des collaborateurs</strong>, même si tout le monde n'est pas encore inscrit.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-if="!report?.draw" class="btn-flame btn-sm" :disabled="busy || !(report?.stats.collaborators >= 2)" @click="generateDraw">Générer le tirage</button>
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
          {{ report.stats.outsideDraw }} collaborateur(s) ajouté(s) après le tirage sont hors de la boucle — aucune correspondance ne leur est attribuée.
        </p>
      </div>

      <!-- Import Excel -->
      <div class="card mt-6">
        <h2 class="font-display text-lg font-extrabold">Gestion des collaborateurs — import Excel</h2>
        <p class="mt-1 text-sm text-forest/60">Fichier .xlsx ou .csv avec les colonnes Nom, Prénom, Adresse e-mail (et Service si disponible). L'import ajoute ou met à jour, sans jamais supprimer.</p>

        <div v-if="!preview" class="mt-4">
          <label :class="['flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition', dragging ? 'border-lime bg-lime/10' : 'border-forest/20 hover:border-lime hover:bg-mint']"
            @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
            <svg class="h-10 w-10 text-forest/30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0-4 4m4-4 4 4" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>
            <span class="mt-2 font-semibold text-forest/70">Glisse le fichier Excel ici ou clique pour le choisir</span>
            <span class="mt-1 text-xs text-forest/40">.xlsx recommandé — .csv accepté — 10 Mo max</span>
            <input type="file" accept=".xlsx,.csv,.xls" class="hidden" @change="onPick" />
          </label>
        </div>

        <!-- Prévisualisation avant validation -->
        <div v-else class="mt-4 animate-pop">
          <div class="flex flex-wrap items-center gap-2">
            <span class="chip bg-forest px-3 py-1.5 text-xs font-bold text-lime">{{ preview.filename }}</span>
            <span class="chip bg-mint px-2.5 py-1 text-xs">{{ preview.stats.total }} lignes</span>
            <span class="chip bg-lime px-2.5 py-1 text-xs font-bold text-forest">{{ preview.stats.valid }} valides ({{ preview.stats.new }} nouveaux, {{ preview.stats.update }} mises à jour)</span>
            <span v-if="preview.stats.duplicate" class="chip bg-flame-100 px-2.5 py-1 text-xs font-bold text-flame-600">{{ preview.stats.duplicate }} doublon(s)</span>
            <span v-if="preview.stats.invalid" class="chip bg-red-100 px-2.5 py-1 text-xs font-bold text-red-600">{{ preview.stats.invalid }} invalide(s)</span>
            <span v-if="preview.stats.absentFromFile" class="chip bg-flame-100 px-2.5 py-1 text-xs font-bold text-flame-600">{{ preview.stats.absentFromFile }} absent(s) du fichier (conservés)</span>
          </div>
          <div class="mt-3 max-h-72 overflow-auto rounded-xl border border-forest/10 scrollbar-thin">
            <table class="table-x min-w-[560px] text-xs">
              <thead class="sticky top-0 bg-mint"><tr><th>Ligne</th><th>Nom</th><th>Prénom</th><th>E-mail</th><th>Service</th><th>Statut</th></tr></thead>
              <tbody>
                <tr v-for="r in preview.rows" :key="r.line" :class="rowCls(r.status)">
                  <td class="!py-1.5">{{ r.line }}</td>
                  <td class="!py-1.5 font-semibold">{{ r.last_name }}</td>
                  <td class="!py-1.5">{{ r.first_name }}</td>
                  <td class="!py-1.5">{{ r.email || '—' }}</td>
                  <td class="!py-1.5">{{ r.department || '—' }}</td>
                  <td class="!py-1.5">{{ statusLabel(r) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="mt-4 flex flex-wrap items-center gap-3">
            <button class="btn-primary" :disabled="busy || !preview.stats.valid" @click="commit">
              {{ busy ? 'Importation…' : `Valider l'import de ${preview.stats.valid} collaborateurs` }}
            </button>
            <button class="btn-ghost" :disabled="busy" @click="preview = null">Annuler</button>
            <p class="text-xs text-forest/50">Les collaborateurs déjà en base sont mis à jour ; aucun n'est supprimé.</p>
          </div>
        </div>

        <!-- Historique des imports -->
        <div v-if="imports.length" class="mt-5 border-t border-forest/10 pt-4">
          <p class="text-xs font-bold uppercase tracking-wide text-forest/50">Historique des imports</p>
          <div class="mt-2 space-y-1.5">
            <div v-for="b in imports" :key="b.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-forest/60">
              <span class="font-semibold text-forest">{{ formatDateTime(b.created_at) }}</span>
              <span class="chip bg-mint px-2 py-0.5">{{ b.filename || 'fichier' }}</span>
              <span>{{ b.valid_rows }} importés · {{ b.total_rows - b.valid_rows }} écartés · par {{ b.imported_by.replace('admin:', '') }}</span>
            </div>
          </div>
        </div>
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

      <!-- Tous les collaborateurs -->
      <div class="card mt-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="font-display text-lg font-extrabold">Tous les collaborateurs <span class="text-sm font-semibold text-forest/40">({{ collaborators.length }})</span></h2>
          <input v-model.trim="search" class="input !w-64" placeholder="Rechercher nom, e-mail, service…" />
        </div>
        <div class="mt-3 max-h-96 overflow-auto scrollbar-thin">
          <table class="table-x min-w-[560px] text-sm">
            <thead class="sticky top-0 bg-white"><tr><th>Nom</th><th>Prénom</th><th>E-mail</th><th>Service</th><th>Statut</th></tr></thead>
            <tbody>
              <tr v-for="c in filteredCollaborators" :key="c.id">
                <td class="!py-1.5 font-semibold">{{ c.last_name }}</td>
                <td class="!py-1.5">{{ c.first_name }}</td>
                <td class="!py-1.5">{{ c.email }}</td>
                <td class="!py-1.5">{{ c.department || '—' }}</td>
                <td class="!py-1.5">
                  <span v-if="c.revealed" class="chip bg-lime px-2 py-0.5 text-[10px] font-bold text-forest">A découvert</span>
                  <span v-else-if="c.registered" class="chip bg-forest px-2 py-0.5 text-[10px] font-bold text-lime">Inscrit</span>
                  <span v-else class="chip bg-mint px-2 py-0.5 text-[10px] font-bold text-forest/50">Non inscrit</span>
                  <span v-if="!c.in_draw" class="chip ml-1 bg-flame-100 px-2 py-0.5 text-[10px] font-bold text-flame-600">hors boucle</span>
                </td>
              </tr>
              <tr v-if="!filteredCollaborators.length"><td colspan="5" class="py-6 text-center text-forest/40">{{ collaborators.length ? 'Aucun résultat.' : 'Aucun collaborateur importé pour le moment.' }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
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

const listTabs = [
  { key: 'A', short: 'A · Inscrits', hint: 'Collaborateurs ayant confirmé leur participation.' },
  { key: 'B', short: 'B · Non inscrits', hint: 'Présents dans le fichier Excel, non inscrits au jeu.' },
  { key: 'C', short: 'C · Sans donneur inscrit', hint: 'Ont participé mais personne d’inscrit ne leur offre — remise des cadeaux à organiser.' },
  { key: 'D', short: 'D · Ont tiré un non-inscrit', hint: 'Leur bénéficiaire ne s’est pas inscrit — prise en charge particulière.' }
]

const statCards = computed(() => {
  const s = report.value?.stats || {}
  return [
    { label: 'Collaborateurs', value: s.collaborators ?? 0, color: 'text-forest' },
    { label: 'Inscrits', value: s.registered ?? 0, color: 'text-forest' },
    { label: 'Non inscrits', value: s.notRegistered ?? 0, color: 'text-flame' },
    { label: 'Ont découvert', value: s.revealed ?? 0, color: 'text-forest' },
    { label: 'Pas encore découvert', value: s.notRevealed ?? 0, color: 'text-forest/60' },
    { label: 'Sans donneur (C)', value: s.withoutRegisteredGiver ?? 0, color: 'text-flame' },
    { label: 'Ont tiré un non-inscrit (D)', value: s.drewNonRegistered ?? 0, color: 'text-flame' },
    { label: 'Hors boucle', value: s.outsideDraw ?? 0, color: 'text-flame' }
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
      : `Le tirage portera sur les ${report.value?.stats.collaborators} collaborateurs du fichier Excel — pas seulement les inscrits. Une fois des invisibles découverts, il deviendra définitivement figé.`,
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
