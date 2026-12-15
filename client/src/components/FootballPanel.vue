<template>
  <section class="card relative overflow-hidden animate-pop !p-0">
    <div class="pointer-events-none absolute -left-10 -bottom-10 h-40 w-40 rounded-full bg-lime/20 blur-xl" />

    <div class="relative border-b border-forest/10 bg-gradient-to-r from-mint to-lime/10 p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-4">
          <span class="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-forest text-lime shadow-soft">
            <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9.2" /><path d="M12 7.4 8 10.3l1.5 4.7h5l1.5-4.7zM12 2.8v4.6M8 10.3 3.9 8.9M16 10.3l4.1-1.4M9.5 15l-2.6 3.7M14.5 15l2.6 3.7" /></svg>
          </span>
          <div>
            <h3 class="font-display text-xl font-extrabold">Match de football</h3>
            <p class="text-xs text-forest/50">DSD vs DPEX — hommes et femmes</p>
          </div>
        </div>
        <span v-if="foot?.registered" :class="['chip px-3 py-1.5 text-xs font-bold', foot.me.team === 'DSD' ? 'bg-forest text-lime' : 'bg-flame text-white']">
          {{ foot.me.label }}
        </span>
      </div>
    </div>

    <div class="relative p-5 sm:p-6">
      <div v-if="loading" class="h-32 animate-pulse rounded-2xl bg-mint" />

      <!-- Pas inscrit -->
      <template v-else-if="foot && !foot.registered">
        <div v-if="!foot.state.open" class="rounded-2xl bg-mint p-5 text-center text-sm text-forest/60">
          Les inscriptions au match de football sont closes.
        </div>
        <div v-else>
          <p class="text-sm text-forest/60">Le grand match de fin d'année oppose DSD à DPEX, chez les hommes comme chez les femmes. Choisis ton équipe et ta catégorie pour rejoindre les effectifs !</p>
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <p class="text-xs font-bold uppercase tracking-wide text-forest/50">Ton équipe</p>
              <div class="mt-2 grid grid-cols-2 gap-2">
                <button v-for="t in ['DSD', 'DPEX']" :key="t" type="button" :class="['rounded-2xl border-2 p-3 font-display font-extrabold transition', form.team === t ? 'border-forest bg-forest text-lime scale-[1.03]' : 'border-forest/10 hover:border-lime']" @click="form.team = t">{{ t }}</button>
              </div>
            </div>
            <div>
              <p class="text-xs font-bold uppercase tracking-wide text-forest/50">Catégorie</p>
              <div class="mt-2 grid grid-cols-2 gap-2">
                <button v-for="[v, l] in [['H', 'Hommes'], ['F', 'Femmes']]" :key="v" type="button" :class="['rounded-2xl border-2 p-3 font-display font-extrabold transition', form.sex === v ? 'border-flame bg-flame text-white scale-[1.03]' : 'border-forest/10 hover:border-lime']" @click="form.sex = v">{{ l }}</button>
              </div>
            </div>
          </div>
          <button class="btn-primary mt-4 w-full" :disabled="busy || !form.team || !form.sex" @click="save">
            {{ busy ? 'Inscription…' : 'Rejoindre le match' }}
          </button>
          <p class="mt-2 text-center text-xs text-forest/40">Inscriptions jusqu'au {{ deadlineLabel }}</p>
        </div>
      </template>

      <!-- Inscrit -->
      <template v-else-if="foot && foot.registered">
        <!-- Infos match -->
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="rounded-2xl bg-forest p-4 text-white">
            <p class="text-xs font-bold uppercase tracking-widest text-lime">Ta rencontre</p>
            <p class="mt-1.5 font-display text-lg font-extrabold">{{ foot.me.label }} <span class="text-lime">vs</span> {{ foot.opponent }}</p>
            <p class="mt-1 text-sm text-white/70">{{ foot.match?.date ? formatDateTime(foot.match.date) : 'Date à confirmer' }}</p>
            <p v-if="foot.match?.location" class="text-sm text-white/70">{{ foot.match.location }}</p>
          </div>
          <div class="rounded-2xl border-2 border-lime bg-lime/20 p-4 text-center">
            <template v-if="foot.match?.played">
              <p class="text-xs font-bold uppercase tracking-widest text-forest/50">Score final</p>
              <p class="mt-1 font-display text-4xl font-extrabold tracking-wider">
                <span :class="foot.me.team === 'DSD' ? 'text-forest' : 'text-forest/40'">{{ foot.match.scoreDsd }}</span>
                <span class="text-forest/30"> - </span>
                <span :class="foot.me.team === 'DPEX' ? 'text-forest' : 'text-forest/40'">{{ foot.match.scoreDpex }}</span>
              </p>
              <p class="text-xs font-bold text-forest/60">
                {{ foot.match.scoreDsd === foot.match.scoreDpex ? 'Match nul' : ((foot.me.team === 'DSD' ? foot.match.scoreDsd > foot.match.scoreDpex : foot.match.scoreDpex > foot.match.scoreDsd) ? 'Victoire de ton équipe !' : 'Défaite de ton équipe') }}
              </p>
            </template>
            <template v-else-if="foot.match?.date">
              <p class="text-xs font-bold uppercase tracking-widest text-forest/50">Coup d'envoi dans</p>
              <CountdownTimer :target="foot.match.date" class="mt-1" />
            </template>
            <p v-else class="mt-3 text-sm text-forest/50">La date du match sera annoncée bientôt.</p>
          </div>
        </div>

        <!-- Modifier / se désinscrire -->
        <div v-if="foot.state.open" class="mt-4 flex flex-wrap items-center gap-2">
          <div class="flex flex-wrap items-center gap-2 rounded-2xl bg-mint p-2">
            <select v-model="form.team" class="input !w-auto !py-1.5 text-sm">
              <option value="DSD">Équipe DSD</option>
              <option value="DPEX">Équipe DPEX</option>
            </select>
            <select v-model="form.sex" class="input !w-auto !py-1.5 text-sm">
              <option value="H">Hommes</option>
              <option value="F">Femmes</option>
            </select>
            <button class="btn-dark btn-sm" :disabled="busy || (form.team === foot.me.team && form.sex === foot.me.sex)" @click="save">Mettre à jour</button>
          </div>
          <button class="btn-danger btn-sm ml-auto" :disabled="busy" @click="leave">Me désinscrire</button>
        </div>

      </template>

      <!-- Les 4 équipes — visibles par tous les participants, inscrits ou non -->
      <div v-if="foot && foot.rosters && foot.rosters.length" class="mt-6">
        <h4 class="font-display font-extrabold">Les effectifs — hommes et femmes</h4>
        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div v-for="r in foot.rosters" :key="r.key" :class="['rounded-2xl border-2 p-4', foot.registered && r.key === `${foot.me.sex}-${foot.me.team}` ? 'border-lime bg-lime/10' : 'border-forest/10 bg-white']">
            <div class="flex items-center justify-between">
              <p class="font-display font-extrabold">{{ r.label }} <span class="text-flame">({{ r.count }})</span></p>
              <template v-if="foot.registered">
                <span v-if="r.key === `${foot.me.sex}-${foot.me.team}`" class="chip bg-forest px-2 py-0.5 text-[10px] font-bold text-lime">ton équipe</span>
                <span v-else-if="r.key === `${foot.me.sex}-${foot.me.team === 'DSD' ? 'DPEX' : 'DSD'}`" class="chip bg-flame-100 px-2 py-0.5 text-[10px] font-bold text-flame-600">adversaire</span>
              </template>
            </div>
            <ul v-if="r.players.length" class="mt-2.5 max-h-40 space-y-1 overflow-y-auto pr-1 scrollbar-thin">
              <li v-for="p in r.players" :key="p.id" class="flex items-center gap-2 text-sm text-forest/80">
                <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />{{ p.name }}
              </li>
            </ul>
            <p v-else class="mt-2.5 text-xs italic text-forest/40">{{ r.sex === 'F' ? 'Aucune joueuse' : 'Aucun joueur' }} pour le moment.</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import CountdownTimer from './CountdownTimer.vue'
import { api } from '../api'
import { participantAuth, toast, uiConfirm } from '../store'
import { formatDate, formatDateTime } from '../utils'

const foot = ref(null)
const loading = ref(true)
const busy = ref(false)
const form = reactive({ team: 'DSD', sex: null })

const deadlineLabel = computed(() => formatDate(foot.value?.state?.deadline || '2026-12-29T12:00:00.000Z', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))

async function load() {
  try {
    foot.value = await api.get('/registration/football', { token: participantAuth.token })
    if (foot.value.registered) { form.team = foot.value.me.team; form.sex = foot.value.me.sex }
  } catch { foot.value = null } finally { loading.value = false }
}

async function save() {
  busy.value = true
  try {
    foot.value = await api.put('/registration/football', { team: form.team, sex: form.sex }, { token: participantAuth.token })
    toast(foot.value.registered ? 'Inscription au football enregistrée !' : 'Effectif mis à jour')
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

async function leave() {
  if (!(await uiConfirm({ title: 'Te désinscrire du match ?', message: 'Tu seras retiré des effectifs de ton équipe. Tu pourras te réinscrire tant que les inscriptions sont ouvertes.', confirmLabel: 'Me désinscrire', danger: true }))) return
  busy.value = true
  try {
    await api.del('/registration/football', { token: participantAuth.token })
    toast('Désinscription enregistrée', 'info')
    form.team = 'DSD'
    form.sex = null
    await load()
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

onMounted(load)
</script>
