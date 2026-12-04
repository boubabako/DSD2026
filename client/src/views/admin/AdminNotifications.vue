<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Notifications</h1>
    <p class="text-sm text-forest/60">Annonces affichées sur la plateforme. Les publications de tirages, les changements de calendrier et les résultats génèrent automatiquement une notification.</p>

    <form class="card mt-6 grid grid-cols-1 gap-4 md:grid-cols-[180px_1fr]" @submit.prevent="create">
      <div>
        <label class="label">Type</label>
        <select v-model="form.type" class="input">
          <option v-for="(l, k) in types" :key="k" :value="k">{{ l }}</option>
        </select>
      </div>
      <div><label class="label">Titre</label><input v-model="form.title" required maxlength="150" class="input" /></div>
      <div>
        <label class="label">Discipline</label>
        <select v-model="form.game_id" class="input">
          <option :value="null">Aucune</option>
          <option v-for="g in games" :key="g.id" :value="g.id">{{ g.name }}</option>
        </select>
      </div>
      <div><label class="label">Message</label><textarea v-model="form.message" rows="2" maxlength="1000" class="input" /></div>
      <div class="flex items-center justify-between gap-3 md:col-span-2">
        <label class="flex items-center gap-2 text-sm font-semibold"><input v-model="form.is_public" type="checkbox" class="h-5 w-5 accent-[#003B20]" /> Publique</label>
        <button class="btn-primary">Publier la notification</button>
      </div>
    </form>

    <TransitionGroup tag="div" name="list" class="mt-6 space-y-3">
      <article v-for="n in items" :key="n.id" class="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="chip bg-mint">{{ types[n.type] || n.type }}</span>
            <span v-if="!n.is_public" class="chip bg-gray-100 text-gray-500">Privée</span>
            <span v-if="n.game_name" class="chip bg-forest text-lime">{{ n.game_name }}</span>
            <span class="text-xs text-forest/40">{{ formatDateTime(n.created_at) }}</span>
          </div>
          <p class="mt-2 font-bold">{{ n.title }}</p>
          <p v-if="n.message" class="text-sm text-forest/60">{{ n.message }}</p>
        </div>
        <button class="btn-danger btn-sm self-start sm:self-auto" @click="remove(n)">Supprimer</button>
      </article>
    </TransitionGroup>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { api } from '../../api'
import { loadOverview, toast , uiConfirm } from '../../store'
import { formatDateTime } from '../../utils'

const types = { info: 'Information', draw: 'Tirage', schedule: 'Calendrier', result: 'Résultat', registration: 'Inscriptions' }
const items = ref([])
const games = ref([])
const form = reactive({ type: 'info', title: '', message: '', game_id: null, is_public: true })

const load = async () => { items.value = await api.get('/admin/notifications') }
onMounted(async () => { games.value = (await api.get('/admin/games')).games; load() })

async function create() {
  await api.post('/admin/notifications', form)
  Object.assign(form, { title: '', message: '' })
  toast('Notification publiée')
  load()
  loadOverview(true)
}

async function remove(n) {
  if (!(await uiConfirm({ title: 'Supprimer cette notification ?', message: 'Elle ne sera plus visible par les participants.', confirmLabel: 'Supprimer', danger: true }))) return
  await api.del(`/admin/notifications/${n.id}`)
  load()
  loadOverview(true)
}
</script>
