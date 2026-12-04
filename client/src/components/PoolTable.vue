<template>
  <div class="overflow-hidden rounded-3xl border border-forest/10 bg-white shadow-soft">
    <div class="flex items-center justify-between bg-forest px-5 py-4 text-white">
      <h3 class="font-display text-lg font-extrabold">{{ pool.name }}</h3>
      <span class="chip bg-lime text-forest">{{ pool.standings.length }} joueurs</span>
    </div>
    <div class="overflow-x-auto scrollbar-thin">
      <table class="table-x min-w-[420px]">
        <thead>
          <tr>
            <th>#</th><th>Joueur</th><th class="text-center">J</th><th class="text-center">G</th><th class="text-center">N</th><th class="text-center">P</th><th class="text-center">+/-</th><th class="text-center">Pts</th>
          </tr>
        </thead>
        <TransitionGroup tag="tbody" name="list">
          <tr v-for="row in pool.standings" :key="row.participant_id" :class="row.qualified ? 'bg-lime-100/60' : ''">
            <td>
              <span :class="['grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold', row.rank === 1 ? 'bg-flame text-white' : row.qualified ? 'bg-lime text-forest' : 'bg-mint']">{{ row.rank }}</span>
            </td>
            <td class="font-semibold">
              {{ row.name }}
              <span v-if="row.qualified && showQualified" class="chip ml-1 bg-forest px-2 py-0.5 text-[10px] text-lime">Q</span>
            </td>
            <td class="text-center tabular-nums">{{ row.played }}</td>
            <td class="text-center tabular-nums">{{ row.won }}</td>
            <td class="text-center tabular-nums">{{ row.drawn }}</td>
            <td class="text-center tabular-nums">{{ row.lost }}</td>
            <td class="text-center tabular-nums">{{ row.diff > 0 ? '+' : '' }}{{ row.diff }}</td>
            <td class="text-center font-display font-extrabold tabular-nums">{{ row.points }}</td>
          </tr>
        </TransitionGroup>
      </table>
    </div>
    <p v-if="!pool.standings.length" class="p-5 text-sm text-forest/50">Aucun participant.</p>
  </div>
</template>

<script setup>
defineProps({ pool: { type: Object, required: true }, showQualified: { type: Boolean, default: true } })
</script>
