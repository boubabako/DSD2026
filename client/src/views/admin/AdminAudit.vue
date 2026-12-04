<template>
  <div>
    <h1 class="font-display text-3xl font-extrabold">Journal d’audit</h1>
    <p class="text-sm text-forest/60">Les 300 dernières actions enregistrées</p>
    <div class="card mt-6 overflow-hidden p-0">
      <div class="overflow-x-auto scrollbar-thin">
        <table class="table-x min-w-[760px]">
          <thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Objet</th><th>Détails</th></tr></thead>
          <tbody>
            <tr v-for="l in logs" :key="l.id">
              <td class="whitespace-nowrap text-xs">{{ formatDateTime(l.created_at) }}</td>
              <td class="text-xs font-semibold">{{ l.actor }}</td>
              <td><span class="chip bg-mint">{{ l.action }}</span></td>
              <td class="text-xs">{{ l.entity ? `${l.entity} #${l.entity_id}` : '–' }}</td>
              <td class="max-w-[360px] truncate font-mono text-[11px] text-forest/50" :title="JSON.stringify(l.details)">{{ l.details ? JSON.stringify(l.details) : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../../api'
import { formatDateTime } from '../../utils'

const logs = ref([])
onMounted(async () => { logs.value = await api.get('/admin/audit') })
</script>
