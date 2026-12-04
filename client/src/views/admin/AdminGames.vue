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
          <p class="font-display text-lg font-extrabold">Choix définitif : NFS ou BLUR</p>
          <p class="text-sm text-white/60">Un seul jeu de course sera proposé. Actuellement : <strong class="text-lime">{{ racing.name }}</strong></p>
        </div>
      </div>
      <div class="flex gap-2">
        <button v-for="c in racingChoices" :key="c.value" :class="['btn-sm btn', racing.name === c.name ? 'bg-lime text-forest' : 'bg-white/10 text-white hover:bg-white/20']" @click="chooseRacing(c.value)">{{ c.label }}</button>
      </div>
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
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AdminModal from '../../components/AdminModal.vue'
import GameIcon from '../../components/GameIcon.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { api } from '../../api'
import { loadOverview, toast , uiConfirm } from '../../store'

const games = ref([])
const formats = ref({})
const form = ref(null)
const error = ref('')
const icons = ['trophy', 'foosball', 'target', 'car', 'fist', 'dice', 'seeds', 'ball', 'gamepad', 'cards', 'chess']
const racingChoices = [{ value: 'nfs', name: 'NEED FOR SPEED', label: 'Need for Speed' }, { value: 'blur', name: 'BLUR', label: 'Blur' }, { value: '', name: 'NFS / BLUR', label: 'Indécis' }]
const racing = computed(() => games.value.find((g) => g.slug === 'racing'))

async function load() {
  const res = await api.get('/admin/games')
  games.value = res.games
  formats.value = res.formats
}
onMounted(load)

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
