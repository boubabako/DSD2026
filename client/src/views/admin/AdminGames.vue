<template>
  <div>
    <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Jeux & formats</h1>
        <p class="text-sm text-forest/60">Disciplines, formats de compétition, poules, qualifications et récompenses</p>
      </div>
      <button class="btn-primary" @click="openForm()">+ Ajouter un jeu</button>
    </div>

    <div v-if="racing" class="mt-6 flex flex-col gap-4 rounded-3xl bg-forest p-6 text-white md:flex-row md:items-center md:justify-between">
      <div class="flex items-center gap-4">
        <span class="grid h-12 w-12 place-items-center rounded-2xl bg-lime text-forest"><GameIcon name="car" /></span>
        <div>
          <p class="font-display text-lg font-extrabold">Choix définitif : NFS, BLUR ou Crash Bandicoot</p>
          <p class="text-sm text-white/60">Un seul jeu de course sera proposé. Actuellement : <strong class="text-lime">{{ racing.name }}</strong></p>
        </div>
      </div>
      <div class="flex gap-2">
        <button v-for="c in racingChoices" :key="c.value" :class="['btn-sm btn', racing.name === c.name ? 'bg-lime text-forest' : 'bg-white/10 text-white hover:bg-white/20']" @click="chooseRacing(c.value)">{{ c.label }}</button>
      </div>
    </div>

    <!-- Conformité des formats après la date limite : participants « hors format » + proposition de structure -->
    <div class="card mt-6 border-2 border-forest/10">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-display text-lg font-extrabold">Conformité des formats de compétition</h2>
          <p class="mt-0.5 text-sm text-forest/60">Participants qui ne rentrent pas dans le format de leur jeu — à juger avant de générer les compétitions.</p>
        </div>
        <button class="btn-primary btn-sm" :disabled="formatBusy" @click="loadFormatReport">{{ formatBusy ? 'Analyse…' : 'Régénérer la proposition' }}</button>
      </div>
      <div v-if="formatReport" class="mt-4 space-y-3">
        <div v-for="fg in formatReport.games" :key="fg.gameId" class="rounded-2xl border p-4" :class="fg.issues.some((i) => i.severity === 'error') ? 'border-flame/40 bg-flame-100/30' : fg.issues.length ? 'border-amber-300 bg-amber-50/50' : 'border-lime/50 bg-lime/5'">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 class="font-display font-extrabold">{{ fg.name }}</h3>
            <span class="chip bg-mint px-2 py-0.5 text-[10px] font-bold text-forest/70">{{ fg.participants }} inscrit{{ fg.participants > 1 ? 's' : '' }}</span>
            <span v-if="fg.proposal" class="text-xs font-semibold text-forest/60">{{ fg.proposal.label }}</span>
          </div>
          <p v-if="fg.proposal?.detail" class="mt-1 text-xs text-forest/50">{{ fg.proposal.detail }}</p>
          <div v-if="fg.issues.length" class="mt-2 space-y-1">
            <div v-for="(iss, k) in fg.issues" :key="k" class="flex items-start gap-2 text-xs" :class="iss.severity === 'error' ? 'text-flame-600 font-semibold' : iss.severity === 'warning' ? 'text-amber-700' : 'text-forest/50'">
              <svg class="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
              <span>{{ iss.player ? `${iss.player.name} (${iss.player.email}) — ` : '' }}{{ iss.label }}</span>
            </div>
          </div>
          <p v-else class="mt-1.5 text-xs font-semibold text-forest/60">Tout le monde rentre dans le format.</p>
        </div>
      </div>
      <p v-else class="mt-3 text-sm text-forest/40">Cliquez sur « Régénérer la proposition » pour analyser les inscrits de chaque jeu.</p>
    </div>

    <div class="mt-6 grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      <article v-for="g in games" :key="g.id" :class="['card p-5 transition', !g.active ? 'opacity-60' : '']">
        <div class="flex items-start gap-4">
          <span class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-forest text-lime"><GameIcon :name="g.icon" /></span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="font-display text-lg font-extrabold">{{ g.name }}</h2>
              <StatusBadge :status="g.draw_status" kind="draw" />
            </div>
            <p class="text-xs font-semibold text-forest/50">{{ formats[g.format] }}</p>
          </div>
          <label class="relative inline-flex cursor-pointer items-center" :title="g.active ? 'Désactiver' : 'Activer'">
            <input type="checkbox" class="peer sr-only" :checked="g.active" @change="toggle(g)" />
            <span class="h-6 w-11 rounded-full bg-forest/15 transition peer-checked:bg-lime" />
            <span class="absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
          </label>
        </div>
        <dl class="mt-5 grid grid-cols-3 gap-2 text-center">
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">Inscrits</dt><dd class="font-display text-xl font-extrabold">{{ g.participant_count }}</dd></div>
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">Poules</dt><dd class="font-display text-xl font-extrabold">{{ ['pools_knockout', 'custom'].includes(g.format) ? g.pool_count : '–' }}</dd></div>
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">Qualifiés/poule</dt><dd class="font-display text-xl font-extrabold">{{ g.format === 'pools_knockout' ? g.qualifiers_per_pool : '–' }}</dd></div>
        </dl>
        <p class="mt-3 text-xs text-forest/50">Récompenses : {{ g.rewards.map((r) => `${r.rank}. ${r.label}`).join(' · ') || 'non définies' }}</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="btn-ghost btn-sm" @click="openForm(g)">Modifier</button>
          <button v-if="g.game_mode === 'duo'" class="btn-ghost btn-sm" @click="openTeams(g)">Équipes</button>
          <RouterLink :to="`/admin/tirages/${g.id}`" class="btn-dark btn-sm">Tirage & tableau</RouterLink>
          <button class="btn-danger btn-sm ml-auto" @click="remove(g)">Supprimer</button>
        </div>
      </article>
    </div>

    <AdminModal :open="!!form" :title="form?.id ? `Modifier ${form.name}` : 'Nouveau jeu'" wide @close="form = null">
      <form v-if="form" class="grid gap-4 md:grid-cols-2" @submit.prevent="save">
        <div><label class="label">Nom</label><input v-model="form.name" required class="input" /></div>
        <div>
          <label class="label">Icône</label>
          <div class="flex flex-wrap gap-2">
            <button v-for="i in icons" :key="i" type="button" :class="['grid h-11 w-11 place-items-center rounded-xl border-2 transition', form.icon === i ? 'border-forest bg-lime' : 'border-forest/10']" @click="form.icon = i"><GameIcon :name="i" cls="h-5 w-5" /></button>
          </div>
        </div>
        <div class="md:col-span-2"><label class="label">Description</label><textarea v-model="form.description" rows="2" class="input" /></div>
        <div>
          <label class="label">Format de compétition</label>
          <select v-model="form.format" class="input" :disabled="form.id && form.draw_status !== 'none'">
            <option v-for="(label, key) in formats" :key="key" :value="key">{{ label }}</option>
          </select>
          <p v-if="form.id && form.draw_status !== 'none'" class="mt-1 text-xs text-flame">Réinitialisez le tirage pour changer le format.</p>
        </div>
        <div><label class="label">Ordre d’affichage</label><input v-model.number="form.sort_order" type="number" min="0" class="input" /></div>
        <div v-if="['pools_knockout', 'custom'].includes(form.format)"><label class="label">Nombre de poules</label><input v-model.number="form.pool_count" type="number" min="1" max="32" class="input" /></div>
        <div v-if="form.format === 'pools_knockout'"><label class="label">Qualifiés par poule</label><input v-model.number="form.qualifiers_per_pool" type="number" min="1" max="16" class="input" /></div>
        <div class="md:col-span-2"><label class="label">Règles / modalités (affichées publiquement)</label><textarea v-model="form.format_notes" rows="3" class="input" placeholder="Durée des matchs, règles de départage, phases de qualification…" /></div>
        <div class="md:col-span-2">
          <label class="label">Récompenses</label>
          <div class="space-y-2">
            <div v-for="(r, i) in form.rewards" :key="i" class="flex gap-2">
              <span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-mint font-display font-extrabold">{{ i + 1 }}</span>
              <input v-model="r.label" class="input" :placeholder="`Récompense ${i + 1}${i ? 'e' : 'er'}`" />
              <button type="button" class="btn-danger btn-sm" @click="form.rewards.splice(i, 1)">✕</button>
            </div>
            <button type="button" class="btn-ghost btn-sm" @click="form.rewards.push({ label: '' })">+ Ajouter un rang</button>
          </div>
        </div>
        <label class="flex items-center gap-2 text-sm font-semibold md:col-span-2"><input v-model="form.active" type="checkbox" class="h-5 w-5 accent-[#003B20]" /> Discipline active (visible et sélectionnable)</label>
        <p v-if="error" class="rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600 md:col-span-2">{{ error }}</p>
        <div class="flex justify-end gap-2 md:col-span-2">
          <button type="button" class="btn-ghost" @click="form = null">Annuler</button>
          <button class="btn-primary">Enregistrer</button>
        </div>
      </form>
    </AdminModal>

    <!-- Suivi des équipes duo (babifoot) : qui est en équipe, qui attend un coéquipier -->
    <AdminModal :open="!!teamsView" :title="`Équipes — ${teamsView?.game?.name || ''}`" wide @close="teamsView = null">
      <div v-if="teamsView" class="space-y-5">
        <dl class="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">Inscrits</dt><dd class="font-display text-xl font-extrabold">{{ teamsView.stats.registered }}</dd></div>
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">Équipes</dt><dd class="font-display text-xl font-extrabold">{{ teamsView.stats.teamCount }}</dd></div>
          <div class="rounded-2xl bg-mint p-3"><dt class="text-[10px] font-bold uppercase text-forest/50">En équipe</dt><dd class="font-display text-xl font-extrabold text-forest">{{ teamsView.stats.inTeam }}</dd></div>
          <div class="rounded-2xl p-3" :class="teamsView.stats.withoutMate ? 'bg-flame-100' : 'bg-mint'">
            <dt class="text-[10px] font-bold uppercase" :class="teamsView.stats.withoutMate ? 'text-flame-600' : 'text-forest/50'">Sans coéquipier</dt>
            <dd class="font-display text-xl font-extrabold" :class="teamsView.stats.withoutMate ? 'text-flame' : ''">{{ teamsView.stats.withoutMate }}</dd>
          </div>
        </dl>

        <!-- Inscrits sans coéquipier — la liste demandée -->
        <div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-display font-extrabold text-flame">En attente d'un coéquipier ({{ teamsView.unmatched.length }})</h3>
            <button v-if="teamsView.unmatched.length" class="btn-flame btn-sm" :disabled="remindBusy" @click="remindUnmatched">
              {{ remindBusy ? 'Envoi…' : `Alerter par e-mail (${teamsView.unmatched.length})` }}
            </button>
          </div>
          <div v-if="teamsView.unmatched.length" class="mt-2 space-y-2">
            <div v-for="p in teamsView.unmatched" :key="p.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border-2 border-flame/25 bg-flame-100/40 px-4 py-2.5">
              <p class="font-semibold">{{ p.name }}</p>
              <p class="text-xs text-forest/50">{{ p.email }}</p>
              <p class="text-xs text-forest/40">inscrit le {{ formatDate(p.registered_at, { day: 'numeric', month: 'short' }) }}</p>
              <div class="ml-auto flex flex-wrap gap-1.5">
                <span v-for="(inv, i) in p.pending_invitations || []" :key="i" class="chip bg-white px-2 py-0.5 text-[10px] font-bold text-forest/60">
                  invitation {{ inv.direction }} — {{ inv.with || inv.direction }}
                </span>
                <span v-if="!p.pending_invitations" class="chip bg-white px-2 py-0.5 text-[10px] font-bold text-flame-600">aucune invitation en cours</span>
              </div>
            </div>
          </div>
          <p v-else class="mt-2 rounded-2xl bg-mint p-3 text-sm text-forest/60">Tout le monde a trouvé un coéquipier !</p>
        </div>

        <!-- Équipes formées -->
        <div>
          <h3 class="font-display font-extrabold">Équipes formées ({{ teamsView.teams.length }})</h3>
          <div v-if="teamsView.teams.length" class="mt-2 grid gap-2 sm:grid-cols-2">
            <div v-for="t in teamsView.teams" :key="t.id" class="rounded-2xl border-2 border-lime bg-lime/10 px-4 py-2.5">
              <p class="font-display text-sm font-extrabold">{{ t.name || 'Équipe sans nom' }}</p>
              <ul class="mt-1 space-y-0.5">
                <li v-for="m in t.members" :key="m.id" class="flex items-center gap-2 text-sm text-forest/80">
                  <span class="h-1.5 w-1.5 rounded-full bg-forest" />{{ m.name }}
                  <span v-if="m.role === 'captain'" class="text-[10px] font-bold uppercase text-forest/40">capitaine</span>
                </li>
              </ul>
            </div>
          </div>
          <p v-else class="mt-2 rounded-2xl bg-mint p-3 text-sm text-forest/60">Aucune équipe formée pour le moment.</p>
        </div>
      </div>
    </AdminModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AdminModal from '../../components/AdminModal.vue'
import GameIcon from '../../components/GameIcon.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { api } from '../../api'
import { loadOverview, toast , uiConfirm } from '../../store'
import { formatDate } from '../../utils'

const games = ref([])
const formats = ref({})
const form = ref(null)
const teamsView = ref(null)
const error = ref('')
const formatReport = ref(null)
const formatBusy = ref(false)

async function loadFormatReport() {
  formatBusy.value = true
  try {
    formatReport.value = await api.get('/admin/format-report')
  } catch (err) { toast(err.message, 'error') } finally { formatBusy.value = false }
}

async function openTeams(g) {
  teamsView.value = null
  try {
    teamsView.value = await api.get(`/admin/games/${g.id}/teams`)
  } catch (err) { toast(err.message, 'error') }
}

const remindBusy = ref(false)
async function remindUnmatched() {
  const n = teamsView.value?.unmatched?.length || 0
  if (!n) return
  if (!(await uiConfirm({
    title: `Alerter ${n} participant${n > 1 ? 's' : ''} sans coéquipier ?`,
    message: 'Chacun recevra un e-mail lui rappelant qu\'il doit inviter un coéquipier pour participer au tournoi de babifoot.',
    confirmLabel: 'Envoyer les rappels'
  }))) return
  remindBusy.value = true
  try {
    const res = await api.post(`/admin/games/${teamsView.value.game.id}/teams/remind`, {})
    toast(res.sent ? `${res.sent} rappel${res.sent > 1 ? 's' : ''} envoyé${res.sent > 1 ? 's' : ''} !` : res.message)
  } catch (err) { toast(err.message, 'error') } finally { remindBusy.value = false }
}
const icons = ['trophy', 'foosball', 'target', 'car', 'fist', 'dice', 'seeds', 'ball', 'gamepad', 'cards', 'chess']
const racingChoices = [{ value: 'nfs', name: 'NEED FOR SPEED', label: 'Need for Speed' }, { value: 'blur', name: 'BLUR', label: 'Blur' }, { value: 'crash', name: 'CRASH BANDICOOT', label: 'Crash Bandicoot' }, { value: '', name: 'NFS / BLUR / CRASH BANDICOOT', label: 'Indécis' }]
const racing = computed(() => games.value.find((g) => g.slug === 'racing'))

async function load() {
  const res = await api.get('/admin/games')
  games.value = res.games
  formats.value = res.formats
}
onMounted(() => { load(); loadFormatReport() })

function openForm(g) {
  error.value = ''
  form.value = g
    ? { ...g, rewards: g.rewards.map((r) => ({ label: r.label })) }
    : { name: '', description: '', icon: 'trophy', format: 'pools_knockout', pool_count: 2, qualifiers_per_pool: 2, format_notes: '', active: true, sort_order: games.value.length + 1, rewards: [{ label: '' }, { label: '' }] }
}

async function save() {
  error.value = ''
  try {
    const saved = form.value.id ? await api.put(`/admin/games/${form.value.id}`, form.value) : await api.post('/admin/games', form.value)
    await api.put(`/admin/games/${saved.id}/rewards`, { rewards: form.value.rewards.map((r, i) => ({ rank: i + 1, label: r.label })) })
    toast('Jeu enregistré')
    form.value = null
    await load()
    loadOverview(true)
  } catch (err) { error.value = err.message }
}

async function toggle(g) {
  try {
    await api.put(`/admin/games/${g.id}`, { ...g, active: !g.active })
    toast(g.active ? `${g.name} désactivé` : `${g.name} activé`)
    await load()
    loadOverview(true)
  } catch (err) { toast(err.message, 'error') }
}

async function chooseRacing(choice) {
  await api.put('/admin/games/racing-choice', { choice })
  toast('Jeu de course mis à jour')
  await load()
  loadOverview(true)
}

async function remove(g) {
  if (!(await uiConfirm({ title: `Supprimer « ${g.name} » ?`, message: 'Les inscriptions à ce jeu, ses poules et ses rencontres seront définitivement supprimées.', confirmLabel: 'Supprimer ce jeu', danger: true }))) return
  await api.del(`/admin/games/${g.id}`)
  toast('Jeu supprimé')
  await load()
  loadOverview(true)
}
</script>
