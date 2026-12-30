<template>
  <div>
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="font-display text-3xl font-extrabold">Match de football</h1>
        <p class="text-sm text-forest/60">DSD vs DPEX — hommes et femmes. Effectifs, déplacements, rencontres et scores.</p>
      </div>
      <button class="btn-dark btn-sm" @click="downloadExport">Exporter les effectifs (Excel)</button>
    </div>

    <div v-if="loading" class="card mt-6 animate-pulse py-12 text-center text-forest/40">Chargement…</div>

    <template v-else>
      <!-- État + effectifs -->
      <div class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div class="card !p-3.5 text-center">
          <p class="font-display text-2xl font-extrabold" :class="data?.state.open ? 'text-forest' : 'text-flame'">{{ data?.state.open ? 'Ouvertes' : 'Closes' }}</p>
          <p class="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-forest/50">Inscriptions</p>
        </div>
        <div v-for="r in data?.rosters || []" :key="r.key" class="card !p-3.5 text-center">
          <p class="font-display text-2xl font-extrabold text-forest">{{ r.count }}</p>
          <p class="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-forest/50">{{ r.label }}</p>
        </div>
      </div>

      <!-- Rencontres : date, lieu, score -->
      <div class="mt-6 grid gap-4 lg:grid-cols-2">
        <form v-for="m in editMatches" :key="m.sex" class="card" @submit.prevent="saveMatch(m)">
          <h2 class="font-display text-lg font-extrabold">{{ m.label }}</h2>
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label class="label">Date et heure</label>
              <input v-model="m.date" type="datetime-local" class="input" />
            </div>
            <div>
              <label class="label">Lieu</label>
              <input v-model="m.location" maxlength="200" class="input" />
            </div>
            <div>
              <label class="label">Score DSD</label>
              <input v-model="m.scoreDsd" type="number" min="0" max="99" class="input" placeholder="—" />
            </div>
            <div>
              <label class="label">Score DPEX</label>
              <input v-model="m.scoreDpex" type="number" min="0" max="99" class="input" placeholder="—" />
            </div>
          </div>
          <div class="mt-4 flex items-center gap-3">
            <button class="btn-primary btn-sm" :disabled="busy">Enregistrer</button>
            <span v-if="m.played" class="chip bg-lime px-2.5 py-1 text-xs font-bold text-forest">Score publié : DSD {{ m.scoreDsd }} - {{ m.scoreDpex }} DPEX</span>
          </div>
        </form>
      </div>

      <!-- Effectifs détaillés -->
      <div class="mt-6 grid gap-4 xl:grid-cols-2">
        <div v-for="r in data?.rosters || []" :key="r.key" class="card">
          <h3 class="font-display font-extrabold">{{ r.label }} <span class="text-flame">({{ r.count }})</span></h3>
          <div class="mt-3 max-h-80 overflow-auto scrollbar-thin">
            <table class="table-x min-w-[430px] text-sm">
              <thead><tr><th title="Cochez ceux qui ont réellement joué le match mixte — ils seront mis en avant sur la liste des médaillés">🎖 A joué</th><th>{{ r.sex === 'F' ? 'Joueuse' : 'Joueur' }}</th><th>E-mail</th><th>Téléphone</th><th></th></tr></thead>
              <tbody>
                <tr v-for="p in r.players" :key="p.id" :class="p.played ? 'bg-lime/15' : ''">
                  <td class="!py-1.5 text-center">
                    <input type="checkbox" class="h-4 w-4 cursor-pointer accent-[#003B20]" :checked="p.played" :disabled="busyPlayed === p.id" @change="togglePlayed(p)" />
                  </td>
                  <td class="!py-1.5 font-semibold">{{ p.name }} <span v-if="p.played" class="chip bg-lime px-1.5 py-0.5 text-[9px] font-bold text-forest">🎖</span></td>
                  <td class="!py-1.5 text-xs">{{ p.email }}</td>
                  <td class="!py-1.5 text-xs">{{ p.phone || '—' }}</td>
                  <td class="!py-1.5 text-right">
                    <button class="btn-ghost btn-sm !px-2 !py-1 text-xs" @click="startMove(p, r)">Déplacer</button>
                    <button class="btn-danger btn-sm ml-1 !px-2 !py-1 text-xs" @click="removePlayer(p)">Retirer</button>
                  </td>
                </tr>
                <tr v-if="!r.players.length"><td colspan="4" class="py-5 text-center text-forest/40">{{ r.sex === 'F' ? 'Aucune joueuse inscrite.' : 'Aucun joueur inscrit.' }}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Historique des déplacements -->
      <div v-if="data?.moves.length" class="card mt-6">
        <h3 class="font-display font-extrabold">Historique des déplacements</h3>
        <div class="mt-3 space-y-2">
          <div v-for="m in data.moves" :key="m.id" class="flex flex-wrap items-center gap-2 rounded-xl bg-mint p-3 text-sm">
            <span class="font-semibold">{{ m.name }}</span>
            <span class="chip bg-white px-2 py-0.5 text-xs">{{ m.from_team }}</span>
            <svg class="h-4 w-4 text-forest/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
            <span class="chip bg-forest px-2 py-0.5 text-xs font-bold text-lime">{{ m.to_team }}</span>
            <span class="ml-auto text-xs text-forest/40">{{ formatDateTime(m.created_at) }} · par {{ m.moved_by.replace('admin:', '') }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- Modale de déplacement -->
    <AdminModal :open="!!moving" :title="`Déplacer ${moving?.name || ''}`" @close="moving = null">
      <div class="space-y-3">
        <div>
          <label class="label">Nouvelle équipe</label>
          <select v-model="moveForm.team" class="input">
            <option value="DSD">DSD</option>
            <option value="DPEX">DPEX</option>
          </select>
        </div>
        <div>
          <label class="label">Catégorie</label>
          <select v-model="moveForm.sex" class="input">
            <option value="H">Hommes</option>
            <option value="F">Femmes</option>
          </select>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button class="btn-ghost btn-sm" @click="moving = null">Annuler</button>
          <button class="btn-primary btn-sm" :disabled="busy" @click="confirmMove">Déplacer</button>
        </div>
      </div>
    </AdminModal>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import AdminModal from '../../components/AdminModal.vue'
import { api } from '../../api'
import { toast, uiConfirm } from '../../store'
import { formatDateTime } from '../../utils'

const loading = ref(true)
const busy = ref(false)
const data = ref(null)
const editMatches = ref([])
const moving = ref(null)
const busyPlayed = ref(null)
const moveForm = reactive({ team: 'DSD', sex: 'H' })

async function togglePlayed(p) {
  busyPlayed.value = p.id
  try {
    await api.put(`/admin/football/players/${p.id}/played`, { played: !p.played })
    p.played = !p.played
    toast(p.played ? `${p.name} marqué comme ayant joué 🎖` : `${p.name} retiré des médaillés mis en avant`)
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busyPlayed.value = null
  }
}

const toInputDate = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '')

async function load() {
  loading.value = true
  try {
    data.value = await api.get('/admin/football')
    editMatches.value = data.value.matches.map((m) => ({
      ...m,
      date: toInputDate(m.date),
      scoreDsd: m.scoreDsd ?? '',
      scoreDpex: m.scoreDpex ?? ''
    }))
  } catch (err) { toast(err.message, 'error') } finally { loading.value = false }
}

async function saveMatch(m) {
  busy.value = true
  try {
    const res = await api.put(`/admin/football/matches/${m.sex}`, {
      date: m.date ? new Date(m.date).toISOString() : null,
      location: m.location,
      scoreDsd: m.scoreDsd,
      scoreDpex: m.scoreDpex
    })
    toast('Rencontre enregistrée')
    data.value = { ...data.value, matches: res.matches }
    editMatches.value = res.matches.map((x) => ({ ...x, date: toInputDate(x.date), scoreDsd: x.scoreDsd ?? '', scoreDpex: x.scoreDpex ?? '' }))
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

function startMove(p, roster) {
  moving.value = p
  moveForm.team = roster.team
  moveForm.sex = roster.sex
}

async function confirmMove() {
  busy.value = true
  try {
    await api.post(`/admin/football/players/${moving.value.id}/move`, { team: moveForm.team, sex: moveForm.sex })
    toast('Joueur déplacé')
    moving.value = null
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function removePlayer(p) {
  if (!(await uiConfirm({ title: `Retirer ${p.name} des effectifs ?`, message: 'Le joueur sera désinscrit du match de football. Il pourra se réinscrire tant que les inscriptions sont ouvertes.', confirmLabel: 'Retirer', danger: true }))) return
  busy.value = true
  try {
    await api.del(`/admin/football/players/${p.id}`)
    toast('Joueur retiré')
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function downloadExport() {
  try { await api.download('/admin/football/export', 'football-equipes.xlsx') } catch (err) { toast(err.message, 'error') }
}

onMounted(load)
</script>
