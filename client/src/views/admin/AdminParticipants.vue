<template>
  <div>
    <div class="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Participants</h1>
        <p class="text-sm text-forest/60">{{ list.length }} participant{{ list.length > 1 ? 's' : '' }} {{ search || gameId ? 'trouvé(s)' : 'inscrit(s)' }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button class="btn-ghost btn-sm" @click="exportList('csv')">Exporter CSV</button>
        <button class="btn-dark btn-sm" @click="exportList('xlsx')">Exporter Excel</button>
      </div>
    </div>

    <div class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_240px]">
      <input v-model="search" class="input" placeholder="Rechercher par nom, prénom, e-mail ou téléphone…" />
      <select v-model="gameId" class="input">
        <option value="">Toutes les disciplines</option>
        <option v-for="g in games" :key="g.id" :value="g.id">{{ g.name }}</option>
      </select>
    </div>

    <div class="card mt-6 overflow-hidden p-0">
      <div class="overflow-x-auto scrollbar-thin">
        <table class="table-x min-w-[860px]">
          <thead>
            <tr><th>Participant</th><th>Contact</th><th>Jeux</th><th>Inscription</th><th class="text-right">Actions</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in list" :key="p.id">
              <td>
                <p class="font-bold">{{ p.last_name }} {{ p.first_name }}</p>
                <p v-if="p.suggestion" class="mt-0.5 max-w-[220px] truncate text-xs text-flame" :title="p.suggestion">Suggestion : {{ p.suggestion }}</p>
              </td>
              <td>
                <p>{{ p.email }}</p>
                <p class="text-xs text-forest/50">{{ p.phone }}</p>
              </td>
              <td>
                <div class="flex max-w-[280px] flex-wrap gap-1">
                  <span v-for="g in p.games" :key="g.id" class="chip bg-mint px-2 py-0.5 text-[11px]">{{ g.name }}</span>
                </div>
              </td>
              <td class="text-xs text-forest/60">
                {{ formatDateTime(p.created_at) }}
                <p v-if="p.update_count">{{ p.update_count }} modification{{ p.update_count > 1 ? 's' : '' }}</p>
              </td>
              <td class="text-right">
                <div class="inline-flex gap-1">
                  <button class="btn-ghost btn-sm" @click="edit(p)">Modifier</button>
                  <button class="btn-danger btn-sm" @click="remove(p)">Supprimer</button>
                </div>
              </td>
            </tr>
            <tr v-if="!loading && !list.length"><td colspan="5" class="py-10 text-center text-forest/50">Aucun participant.</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <AdminModal :open="!!form" title="Modifier l’inscription" @close="form = null">
      <form v-if="form" class="space-y-4" @submit.prevent="save">
        <div class="grid gap-4 sm:grid-cols-2">
          <div><label class="label">Nom</label><input v-model="form.lastName" required class="input" /></div>
          <div><label class="label">Prénom</label><input v-model="form.firstName" required class="input" /></div>
          <div><label class="label">E-mail</label><input v-model="form.email" required type="email" class="input" /></div>
          <div><label class="label">Téléphone</label><input v-model="form.phone" class="input" /></div>
        </div>
        <div>
          <label class="label">Jeux</label>
          <div class="flex flex-wrap gap-2">
            <label v-for="g in games" :key="g.id" :class="['chip cursor-pointer border-2 px-3 py-2 transition', form.gameIds.includes(g.id) ? 'border-forest bg-forest text-lime' : 'border-forest/10 bg-white']">
              <input v-model="form.gameIds" type="checkbox" :value="g.id" class="sr-only" />{{ g.name }}
            </label>
          </div>
        </div>
        <div><label class="label">Suggestion</label><textarea v-model="form.suggestion" rows="3" class="input" /></div>
        <div class="rounded-2xl bg-mint p-4 text-sm">
          <p class="font-semibold">Mot de passe du participant</p>
          <p class="text-forest/60">Le mot de passe est stocké chiffré. Si le participant l’a oublié, générez-en un nouveau et communiquez-le lui : il pourra le modifier après connexion.</p>
          <div v-if="newPassword" class="mt-3 rounded-xl border-2 border-flame/30 bg-white p-3">
            <p class="text-xs font-bold uppercase tracking-widest text-flame">Nouveau mot de passe temporaire</p>
            <p class="mt-1 select-all font-display text-xl font-extrabold tracking-wider text-forest">{{ newPassword }}</p>
            <button type="button" class="btn-ghost btn-sm mt-2" @click="copyPassword">{{ copied ? 'Copié !' : 'Copier' }}</button>
          </div>
          <button type="button" class="btn-ghost btn-sm mt-3" @click="resetPassword">Réinitialiser le mot de passe</button>
        </div>
        <p v-if="error" class="rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600">{{ error }}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-ghost" @click="form = null">Annuler</button>
          <button class="btn-primary">Enregistrer</button>
        </div>
      </form>
    </AdminModal>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import AdminModal from '../../components/AdminModal.vue'
import { api } from '../../api'
import { toast , uiConfirm } from '../../store'
import { formatDateTime } from '../../utils'

const list = ref([])
const games = ref([])
const search = ref('')
const gameId = ref('')
const loading = ref(true)
const form = ref(null)
const error = ref('')
const newPassword = ref('')
const copied = ref(false)
let debounce

const query = () => new URLSearchParams(Object.entries({ search: search.value, gameId: gameId.value }).filter(([, v]) => v)).toString()

async function load() {
  loading.value = true
  try { list.value = await api.get(`/admin/participants?${query()}`) } finally { loading.value = false }
}

watch([search, gameId], () => { clearTimeout(debounce); debounce = setTimeout(load, 250) })
onMounted(async () => {
  games.value = (await api.get('/admin/games')).games
  load()
})

function edit(p) {
  error.value = ''
  newPassword.value = ''
  copied.value = false
  form.value = { id: p.id, firstName: p.first_name, lastName: p.last_name, email: p.email, phone: p.phone, suggestion: p.suggestion, gameIds: p.games.map((g) => g.id) }
}

async function save() {
  error.value = ''
  try {
    await api.put(`/admin/participants/${form.value.id}`, form.value)
    toast('Inscription mise à jour')
    form.value = null
    load()
  } catch (err) { error.value = err.message }
}

async function resetPassword() {
  try {
    newPassword.value = (await api.post(`/admin/participants/${form.value.id}/reset-password`)).password
    copied.value = false
    toast('Nouveau mot de passe généré : communiquez-le au participant', 'info')
  } catch (err) { toast(err.message, 'error') }
}

async function copyPassword() {
  await navigator.clipboard?.writeText(newPassword.value)
  copied.value = true
}

async function remove(p) {
  if (!(await uiConfirm({ title: 'Supprimer cette inscription ?', message: `L’inscription de ${p.first_name} ${p.last_name} sera définitivement supprimée. Cette action est irréversible.`, confirmLabel: 'Supprimer', danger: true }))) return
  try {
    await api.del(`/admin/participants/${p.id}`)
    toast('Inscription supprimée')
    load()
  } catch (err) { toast(err.message, 'error') }
}

const exportList = (format) => api.download(`/admin/participants/export?format=${format}&${query()}`, `participants-dsd-2026.${format}`).catch((err) => toast(err.message, 'error'))
</script>
