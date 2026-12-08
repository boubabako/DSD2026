<template>
  <div class="rounded-2xl border-2 border-forest/10 bg-white p-4">
    <div class="flex items-center justify-between gap-2">
      <h4 class="font-display font-extrabold">Mon équipe de babifoot</h4>
      <GameIcon name="foosball" cls="h-5 w-5 text-flame" />
    </div>

    <div v-if="loading" class="mt-3 h-16 animate-pulse rounded-xl bg-mint" />
    <template v-else-if="state">
      <!-- Équipe formée -->
      <div v-if="state.team" class="mt-3 animate-pop rounded-xl bg-lime/30 p-3">
        <p class="text-xs font-bold uppercase tracking-wide text-forest/60">Équipe confirmée</p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <span v-for="m in state.team.members" :key="m.id" class="chip bg-forest px-3 py-1.5 text-xs font-bold text-lime">
            {{ m.name }}<span v-if="m.role === 'captain'"> ★</span>
          </span>
        </div>
        <button v-if="registrationOpen" class="btn-danger btn-sm mt-3" :disabled="busy" @click="leave">
          Changer de coéquipier
        </button>
        <p v-else class="mt-2 text-xs text-forest/50">Équipe figée (inscriptions closes)</p>
      </div>

      <template v-else>
        <!-- Invitations reçues -->
        <div v-if="state.received.length" class="mt-3">
          <p class="text-xs font-bold uppercase tracking-wide text-forest/60">Invitations reçues — tu ne peux en accepter qu'une seule</p>
          <div v-for="inv in state.received" :key="inv.id" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lime bg-lime/20 p-3 animate-pop">
            <span class="text-sm font-semibold">{{ inv.inviter_name }} <span class="text-forest/50">veut faire équipe avec toi</span></span>
            <span class="flex gap-2">
              <button class="btn-primary btn-sm" :disabled="busy" @click="accept(inv)">Accepter</button>
              <button class="btn-ghost btn-sm" :disabled="busy" @click="decline(inv)">Refuser</button>
            </span>
          </div>
        </div>

        <!-- Invitation envoyée en attente -->
        <div v-for="inv in state.sent" :key="inv.id" class="mt-2 flex items-center justify-between gap-2 rounded-xl bg-mint p-3 text-sm">
          <span>Invitation envoyée à <strong>{{ inv.invitee_name || inv.invitee_email }}</strong> — en attente de réponse</span>
          <button class="btn-ghost btn-sm" :disabled="busy" @click="cancelInvite(inv)">Annuler</button>
        </div>

        <!-- Inviter quelqu'un — masqué tant qu'une invitation est en attente de réponse -->
        <template v-if="registrationOpen && !state.sent.length">
          <div class="mt-3">
            <p class="text-xs font-bold uppercase tracking-wide text-forest/60">Inviter un coéquipier</p>
            <select v-model="selected" class="input mt-2" :disabled="busy">
              <option :value="null">— Choisir parmi les inscrits disponibles —</option>
              <option v-for="p in state.available" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
            <button class="btn-primary btn-sm mt-2 w-full" :disabled="!selected || busy" @click="inviteId">Inviter ce participant</button>
            <div class="my-2 text-center text-xs font-bold text-forest/40">ou</div>
            <div class="flex gap-2">
              <input v-model="email" type="email" class="input" placeholder="email@gs2e.ci du coéquipier" :disabled="busy" />
              <button class="btn-dark btn-sm shrink-0" :disabled="!email.includes('@') || busy" @click="inviteEmail">Notifier</button>
            </div>
            <p class="mt-1.5 text-[11px] text-forest/50">S'il choisit aussi de faire équipe avec toi, l'équipe se forme automatiquement. Sans coéquipier au tirage, tu ne pourras pas participer.</p>
          </div>
        </template>
        <!-- explication quand l'invitation est en attente -->
        <p v-else-if="registrationOpen && state.sent.length" class="mt-3 rounded-xl bg-mint p-3 text-xs text-forest/60">
          Tu pourras inviter un autre coéquipier si cette invitation est refusée ou si tu l'annules.
        </p>
        <p v-else-if="!state.received.length" class="mt-3 rounded-xl bg-flame-100 p-3 text-xs font-semibold text-flame-600">
          Sans équipe confirmée, tu ne seras pas retenu au tirage du babifoot.
        </p>
      </template>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import GameIcon from './GameIcon.vue'
import { api } from '../api'
import { participantAuth, toast , uiConfirm } from '../store'

const props = defineProps({ gameId: { type: Number, required: true }, registrationOpen: Boolean })
const emit = defineEmits(['changed'])

const state = ref(null)
const loading = ref(true)
const busy = ref(false)
const selected = ref(null)
const email = ref('')

async function load() {
  try {
    state.value = await api.get(`/registration/team/${props.gameId}`, { token: participantAuth.token })
  } catch { state.value = null } finally { loading.value = false }
}

async function run(fn, success) {
  busy.value = true
  try {
    const res = await fn()
    toast(res.autoformed ? 'Équipe formée automatiquement — choix mutuel !' : success)
    selected.value = null
    email.value = ''
    await load()
    emit('changed')
  } catch (err) { toast(err.message, 'error') } finally { busy.value = false }
}

const inviteId = () => run(() => api.post('/registration/team/invite', { gameId: props.gameId, participantId: selected.value }, { token: participantAuth.token }), 'Invitation envoyée !')
const inviteEmail = () => run(() => api.post('/registration/team/invite', { gameId: props.gameId, email: email.value }, { token: participantAuth.token }), 'Invitation envoyée par e-mail !')
const accept = (inv) => run(() => api.post('/registration/team/accept', { invitationId: inv.id }, { token: participantAuth.token }), 'Équipe formée !')
const decline = (inv) => run(() => api.post('/registration/team/decline', { invitationId: inv.id }, { token: participantAuth.token }), 'Invitation refusée')
const cancelInvite = (inv) => run(() => api.post('/registration/team/cancel-invite', { invitationId: inv.id }, { token: participantAuth.token }), 'Invitation annulée')
const leave = async () => {
  if (!(await uiConfirm({ title: 'Quitter ton équipe ?', message: 'Ton coéquipier se retrouvera sans équipe. Tu pourras ensuite en former une nouvelle.', confirmLabel: 'Quitter l\'équipe', danger: true }))) return
  run(() => api.post('/registration/team/leave', { gameId: props.gameId }, { token: participantAuth.token }), 'Équipe dissoute — tu peux choisir un nouveau coéquipier')
}

onMounted(load)
defineExpose({ reload: load })
</script>
