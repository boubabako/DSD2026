<template>
  <div class="card">
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
      <div>
        <h2 class="font-display text-xl font-extrabold">Retardataires — chaînes indépendantes</h2>
        <p class="mt-1 max-w-2xl text-sm text-forest/60">
          Inscriptions closes au tirage principal ? Créez ici une <strong>chaîne séparée</strong> : A gâte B, B gâte C… et le dernier gâte le premier.
          <strong>Aucun impact sur le tirage principal</strong> — les deux boucles ne se mélangent jamais. Les comptes sont créés automatiquement avec un mot de passe temporaire envoyé par e-mail.
        </p>
      </div>
    </div>

    <!-- création d'une vague -->
    <div class="mt-5 rounded-3xl border-2 border-lime/60 bg-lime/10 p-5">
      <div class="flex flex-wrap items-center gap-3">
        <label class="text-sm font-extrabold">Nombre de personnes :</label>
        <div class="flex items-center gap-2">
          <button type="button" class="grid h-9 w-9 place-items-center rounded-xl bg-forest text-lg font-extrabold text-lime disabled:opacity-30" :disabled="count <= 2" @click="count--; syncRows()">−</button>
          <span class="w-10 text-center font-display text-2xl font-extrabold">{{ count }}</span>
          <button type="button" class="grid h-9 w-9 place-items-center rounded-xl bg-forest text-lg font-extrabold text-lime disabled:opacity-30" :disabled="count >= 30" @click="count++; syncRows()">+</button>
        </div>
        <span class="text-xs font-semibold text-forest/50">chaîne : {{ chainPreview }}</span>
      </div>

      <div class="mt-4 space-y-2">
        <div v-for="(row, i) in rows" :key="i" class="grid gap-2 rounded-2xl bg-white p-3 sm:grid-cols-[2rem_1fr_1fr_1.4fr] sm:items-center">
          <span class="hidden font-display font-extrabold text-flame sm:block">{{ String.fromCharCode(65 + i) }}</span>
          <input v-model="row.firstName" class="input !py-2" placeholder="Prénom" />
          <input v-model="row.lastName" class="input !py-2" placeholder="NOM" />
          <input v-model="row.email" class="input !py-2" type="email" placeholder="prenom.nom@gs2e.ci" />
        </div>
      </div>
      <p class="mt-2 text-xs text-forest/50">
        Dans l'ordre de saisie : <strong>{{ rows[0]?.firstName || 'A' }} gâte {{ rows[1]?.firstName || 'B' }}</strong>{{ count > 2 ? `, ${rows[1]?.firstName || 'B'} gâte ${rows[2]?.firstName || 'C'}` : '' }}… et le dernier gâte le premier.
      </p>
      <button class="btn-flame mt-4" :disabled="busy" @click="submit">
        {{ busy ? 'Création en cours…' : `Créer la chaîne de ${count} personnes` }}
      </button>
    </div>

    <!-- résultat : mots de passe temporaires affichés une seule fois -->
    <div v-if="result" class="mt-5 animate-pop rounded-3xl border-2 border-forest bg-mint p-5">
      <p class="font-display text-lg font-extrabold text-forest">Chaîne créée — e-mails envoyés !</p>
      <p class="mt-1 text-xs font-bold text-flame">Notez les mots de passe temporaires maintenant : ils ne seront plus affichés (ils sont aussi dans les e-mails).</p>
      <div class="mt-3 overflow-x-auto">
        <table class="table-x min-w-[480px] text-sm">
          <thead><tr><th>Personne</th><th>E-mail</th><th>Gâte</th><th>Compte</th><th>Mot de passe temporaire</th></tr></thead>
          <tbody>
            <tr v-for="m in result.members" :key="m.email">
              <td class="font-semibold">{{ m.firstName }} {{ m.lastName }}</td>
              <td>{{ m.email }}</td>
              <td class="text-forest/60">{{ m.targetEmail }}</td>
              <td><span :class="['chip text-[10px]', m.accountCreated ? 'bg-lime text-forest' : 'bg-mint text-forest/50']">{{ m.accountCreated ? 'créé' : 'existant' }}</span></td>
              <td class="font-mono font-extrabold text-flame">{{ m.tempPassword || '— inchangé —' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- vagues existantes -->
    <div v-if="waves.length" class="mt-6 space-y-4">
      <h3 class="font-display font-extrabold">Chaînes existantes <span class="text-sm font-semibold text-forest/40">({{ waves.length }})</span></h3>
      <div v-for="w in waves" :key="w.id" class="rounded-2xl border border-forest/10 bg-mint/50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-bold text-forest/50">créée {{ formatDateTime(w.created_at) }} · {{ w.members.length }} personnes</p>
          <button v-if="w.members.every((m) => !m.accepted && !m.revealed)" class="btn-danger btn-sm" :disabled="busy" @click="remove(w)">Supprimer</button>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <template v-for="(m, i) in w.members" :key="m.id">
            <span :class="['rounded-2xl px-3 py-1.5 text-xs ring-1', m.revealed ? 'bg-forest text-lime ring-lime' : m.accepted ? 'bg-lime/40 text-forest ring-lime' : 'bg-white text-forest/70 ring-forest/10']">
              <span class="block font-semibold">{{ m.name }} <span class="ml-1 text-[9px] font-bold opacity-70">{{ m.revealed ? '✓ a tiré' : m.accepted ? '✓ accepté' : 'en attente' }}</span></span>
              <span class="block select-all font-mono text-[10px] opacity-80">{{ m.email }}</span>
              <span v-if="m.tempPassword" class="mt-0.5 block select-all rounded bg-forest/5 px-1.5 font-mono text-[10px] font-extrabold text-flame-600">mdp : {{ m.tempPassword }}</span>
              <span v-else class="mt-0.5 block text-[9px] italic opacity-50">compte existant — mdp habituel</span>
            </span>
            <svg v-if="i < w.members.length - 1 || true" class="h-3.5 w-3.5 shrink-0 text-flame" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
          </template>
          <span class="text-xs font-bold text-flame">↩ boucle</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../api'
import { toast, uiConfirm } from '../store'
import { formatDateTime } from '../utils'

const count = ref(2)
const rows = ref([])
const busy = ref(false)
const result = ref(null)
const waves = ref([])

const chainPreview = computed(() => {
  const letters = Array.from({ length: count.value }, (_, i) => String.fromCharCode(65 + i))
  return [...letters, letters[0]].join(' → ')
})

function syncRows() {
  while (rows.value.length < count.value) rows.value.push({ firstName: '', lastName: '', email: '' })
  rows.value = rows.value.slice(0, count.value)
}

async function submit() {
  result.value = null
  for (const [i, r] of rows.value.entries()) {
    if (!r.firstName.trim() || !r.lastName.trim() || !r.email.trim()) {
      toast(`Personne n°${i + 1} : complétez prénom, nom et e-mail`, 'error')
      return
    }
  }
  const chainTxt = rows.value.map((r, i) => `${r.firstName} → ${rows.value[(i + 1) % rows.value.length].firstName}`).join(', ')
  if (!(await uiConfirm({
    title: `Créer la chaîne de ${count.value} personnes ?`,
    message: `Chaîne : ${chainTxt}. Les comptes seront créés automatiquement avec un mot de passe temporaire envoyé par e-mail. Aucun impact sur le tirage principal.`,
    confirmLabel: 'Créer la chaîne'
  }))) return
  busy.value = true
  try {
    const res = await api.post('/admin/invisibility/late-waves', {
      members: rows.value.map((r) => ({ firstName: r.firstName.trim(), lastName: r.lastName.trim(), email: r.email.trim() }))
    })
    result.value = res
    rows.value.forEach((r) => { r.firstName = ''; r.lastName = ''; r.email = '' })
    toast('Chaîne créée — e-mails de bienvenue envoyés')
    await load()
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busy.value = false
  }
}

async function remove(w) {
  if (!(await uiConfirm({ title: 'Supprimer cette chaîne ?', message: 'Possible uniquement parce que personne n\'a encore accepté ni tiré.', confirmLabel: 'Supprimer', danger: true }))) return
  busy.value = true
  try {
    await api.del(`/admin/invisibility/late-waves/${w.id}`)
    toast('Chaîne supprimée')
    await load()
  } catch (err) {
    toast(err.message, 'error')
  } finally {
    busy.value = false
  }
}

async function load() {
  try {
    waves.value = await api.get('/admin/invisibility/late-waves')
  } catch { waves.value = [] }
}

onMounted(() => { syncRows(); load() })
</script>
