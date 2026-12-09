<template>
  <section class="relative grid min-h-screen place-items-center overflow-hidden bg-mint px-4 py-10">
    <HeroDecor />
    <form class="card relative w-full max-w-md animate-pop" @submit.prevent="login">
      <RouterLink to="/" class="text-xs font-bold text-forest/50 hover:text-flame">← Retour au site</RouterLink>
      <div class="mt-4 flex items-center gap-3">
        <span class="grid h-12 w-12 place-items-center rounded-2xl bg-forest text-lime"><GameIcon name="trophy" /></span>
        <div>
          <h1 class="font-display text-2xl font-extrabold">Espace organisateur</h1>
          <p class="text-sm text-forest/50">Festivités TORONTO 2026</p>
        </div>
      </div>
      <div class="mt-8 space-y-4">
        <div>
          <label class="label" for="u">Identifiant</label>
          <input id="u" v-model.trim="username" required autocomplete="username" class="input" />
        </div>
        <div>
          <label class="label" for="p">Mot de passe</label>
          <PasswordInput id="p" v-model="password" required autocomplete="current-password" />
        </div>
      </div>
      <p v-if="error" class="mt-4 rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600">{{ error }}</p>
      <button class="btn-primary mt-6 w-full py-4" :disabled="loading">{{ loading ? 'Connexion…' : 'Se connecter' }}</button>
    </form>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import HeroDecor from '../../components/HeroDecor.vue'
import GameIcon from '../../components/GameIcon.vue'
import PasswordInput from '../../components/PasswordInput.vue'
import { api } from '../../api'

const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function login() {
  loading.value = true
  error.value = ''
  try {
    await api.post('/admin/login', { username: username.value, password: password.value })
    router.replace(route.query.redirect?.startsWith('/admin') ? route.query.redirect : '/admin')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>
