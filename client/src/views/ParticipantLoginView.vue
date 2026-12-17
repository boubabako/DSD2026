<template>
  <section class="relative overflow-hidden py-12 sm:py-20">
    <div class="blob -left-32 top-10 h-80 w-80 bg-lime/50" />
    <div class="blob -right-32 bottom-0 h-80 w-80 bg-flame/30" />
    <HeroDecor />
    <div class="container-x relative max-w-md">
      <div class="text-center">
        <span class="eyebrow">Espace participant</span>
        <h1 class="section-title mt-4">Connexion</h1>
        <p class="mx-auto mt-3 max-w-sm text-forest/60">Accédez à vos jeux, vos rencontres, vos résultats et votre classement.</p>
      </div>

      <form class="card mt-10 animate-pop" @submit.prevent="login">
        <div class="space-y-4">
          <div>
            <label class="label" for="email">Adresse e-mail professionnelle</label>
            <input id="email" v-model.trim="email" type="email" required autocomplete="email" class="input" placeholder="prenom.nom@gs2e.ci" />
          </div>
          <div>
            <label class="label" for="password">Mot de passe</label>
            <PasswordInput id="password" v-model="password" required autocomplete="current-password" />
          </div>
        </div>
        <p v-if="error" class="mt-4 animate-pop rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600" role="alert">{{ error }}</p>
        <button class="btn-primary mt-6 w-full py-4" :disabled="loading">{{ loading ? 'Connexion…' : 'Accéder à mon espace' }}</button>
        <div class="mt-4 text-center">
          <button type="button" class="text-xs font-bold text-flame hover:underline" @click="forgotOpen = !forgotOpen; forgotDone = ''; forgotError = ''">Mot de passe oublié ?</button>
        </div>
        <div v-if="forgotOpen" class="mt-4 animate-pop rounded-2xl border-2 border-lime/50 bg-lime/10 p-4">
          <template v-if="!forgotDone">
            <p class="text-xs font-semibold text-forest/70">Un mot de passe temporaire vous sera envoyé par e-mail. À la connexion, vous devrez obligatoirement en choisir un nouveau.</p>
            <div class="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input v-model.trim="forgotEmail" type="email" class="input flex-1 !py-2 text-sm" placeholder="prenom.nom@gs2e.ci" @keyup.enter="forgotPassword" />
              <button type="button" class="btn-flame btn-sm shrink-0" :disabled="forgotLoading || !forgotEmail" @click="forgotPassword">{{ forgotLoading ? 'Envoi…' : 'Réinitialiser' }}</button>
            </div>
            <p v-if="forgotError" class="mt-2 flex items-center gap-1.5 text-xs font-semibold text-flame-600">
              <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
              {{ forgotError }}
            </p>
          </template>
          <p v-else class="flex items-start gap-2 text-xs font-semibold text-forest">
            <svg class="mt-0.5 h-4 w-4 shrink-0 text-lime" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m5 12 5 5L20 7" /></svg>
            {{ forgotDone }}
          </p>
        </div>
        <div class="mt-5 space-y-2 text-center text-xs text-forest/50">
          <p>Pas encore inscrit ? <RouterLink to="/inscription" class="font-bold text-flame hover:underline">Inscrivez-vous aux compétitions</RouterLink></p>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import HeroDecor from '../components/HeroDecor.vue'
import PasswordInput from '../components/PasswordInput.vue'
import { api } from '../api'
import { participantAuth } from '../store'

const route = useRoute()
const router = useRouter()

onMounted(() => {
  if (participantAuth.loggedIn) router.replace('/espace')
})
const email = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)
const forgotOpen = ref(false)
const forgotEmail = ref('')
const forgotLoading = ref(false)
const forgotDone = ref('')
const forgotError = ref('')

async function forgotPassword() {
  forgotLoading.value = true
  forgotError.value = ''
  try {
    const res = await api.post('/registration/forgot-password', { email: forgotEmail.value })
    forgotDone.value = res.message
  } catch (err) {
    forgotError.value = err.message
  } finally {
    forgotLoading.value = false
  }
}

async function login() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.post('/registration/access', { email: email.value, password: password.value })
    participantAuth.save(res.token)
    router.replace(route.query.redirect?.startsWith('/espace') ? route.query.redirect : '/espace')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>
