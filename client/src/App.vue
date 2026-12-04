<template>
  <div class="flex min-h-screen flex-col">
    <SiteHeader v-if="!isAdmin" />
    <main class="flex-1">
      <RouterView v-slot="{ Component, route }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="route.matched[0]?.path || route.path" />
        </Transition>
      </RouterView>
    </main>
    <SiteFooter v-if="!isAdmin" />
    <ToastHost />
  <ConfirmDialog />
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import SiteHeader from './components/SiteHeader.vue'
import SiteFooter from './components/SiteFooter.vue'
import ToastHost from './components/ToastHost.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import { loadOverview } from './store'

const route = useRoute()
const isAdmin = computed(() => route.matched.some((r) => r.meta.admin))
onMounted(() => loadOverview())
</script>
