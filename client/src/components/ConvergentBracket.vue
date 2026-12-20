<template>
  <div class="relative">
    <!-- contrôles de zoom — utile sur mobile et pour les grands tableaux -->
    <div class="mb-3 flex items-center justify-end gap-2">
      <button type="button" class="btn-ghost btn-sm !px-2.5" title="Réduire" @click="zoom = Math.max(0.5, zoom - 0.15)">−</button>
      <span class="w-12 text-center text-xs font-bold text-forest/50">{{ Math.round(zoom * 100) }}%</span>
      <button type="button" class="btn-ghost btn-sm !px-2.5" title="Agrandir" @click="zoom = Math.min(1.6, zoom + 0.15)">+</button>
      <button type="button" class="btn-ghost btn-sm" @click="zoom = fitZoom">Ajuster</button>
    </div>

    <div ref="scroller" class="overflow-x-auto pb-4 scrollbar-thin">
      <div class="transition-transform duration-300" :style="{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: `${layout.width / 1}px` }">
        <div class="relative" :style="{ width: `${layout.width}px`, height: `${layout.height}px` }">
          <!-- connecteurs — tracés orthogonaux calculés, jamais à travers une boîte -->
          <svg class="pointer-events-none absolute inset-0" :width="layout.width" :height="layout.height">
            <path
              v-for="(e, i) in layout.edges" :key="i"
              :d="e.d" fill="none"
              :stroke="e.kind === 'final' ? '#B7F000' : e.kind === 'finalB' ? '#FF9a50' : '#b9cbb9'"
              :stroke-width="e.kind.startsWith('final') ? 2.5 : 1.6"
              class="connector-line"
              :style="{ animationDelay: `${i * 60}ms` }"
            />
          </svg>

          <!-- titres de branches -->
          <div class="absolute font-display text-sm font-extrabold text-forest/70" :style="{ left: '8px', top: '4px' }">
            <span class="rounded-full bg-forest px-3 py-1 text-[11px] uppercase tracking-wider text-lime">Branche A</span>
          </div>
          <div class="absolute text-right font-display text-sm font-extrabold" :style="{ right: '8px', top: '4px' }">
            <span class="rounded-full bg-flame-100 px-3 py-1 text-[11px] uppercase tracking-wider text-flame-600 ring-1 ring-flame/40">Branche B</span>
          </div>

          <!-- nœuds : matchs ou tables -->
          <template v-for="node in layout.nodes" :key="node.key">
            <!-- match 1v1 / duo -->
            <div
              v-if="node.type === 'match'"
              v-reveal="node.reveal"
              class="absolute w-[190px] transition-all duration-300"
              :class="[clickable && node.m.status !== 'finished' ? 'cursor-pointer hover:-translate-y-1 hover:shadow-lg' : '']"
              :style="{ left: `${node.x}px`, top: `${node.y}px` }"
              @click="clickable && $emit('select', node.m)"
            >
              <p v-if="node.caption" class="mb-1 text-center text-[10px] font-bold uppercase tracking-wider" :class="node.final ? 'text-flame' : 'text-forest/40'">{{ node.caption }}</p>
              <div
                :class="['overflow-hidden rounded-2xl border-2 bg-white shadow-soft transition duration-300',
                  node.final ? 'border-flame shadow-flame/20 ring-4 ring-flame/10' :
                  node.m.status === 'live' ? 'border-flame' :
                  node.m.status === 'finished' ? 'border-forest/20' : 'border-forest/10']"
              >
                <div :class="['flex items-center justify-between gap-2 px-3 py-2', won(node.m, node.m.participant1_id) ? 'bg-lime/15' : '']">
                  <span :class="['min-w-0 flex-1 truncate text-xs', slotClass(node.m, node.m.participant1_id)]">
                    {{ slotName(node.m, node.m.participant1_id, node.m.participant1_name, 1) }}
                  </span>
                  <span v-if="node.m.score1 != null" class="shrink-0 rounded-lg bg-forest px-1.5 py-0.5 text-[11px] font-extrabold text-lime">{{ node.m.score1 }}</span>
                  <span v-if="won(node.m, node.m.participant1_id)" class="shrink-0 text-lime-600">✓</span>
                </div>
                <div class="h-px bg-forest/10" />
                <div :class="['flex items-center justify-between gap-2 px-3 py-2', won(node.m, node.m.participant2_id) ? 'bg-lime/15' : '']">
                  <span :class="['min-w-0 flex-1 truncate text-xs', slotClass(node.m, node.m.participant2_id)]">
                    {{ slotName(node.m, node.m.participant2_id, node.m.participant2_name, 2) }}
                  </span>
                  <span v-if="node.m.score2 != null" class="shrink-0 rounded-lg bg-forest px-1.5 py-0.5 text-[11px] font-extrabold text-lime">{{ node.m.score2 }}</span>
                  <span v-if="won(node.m, node.m.participant2_id)" class="shrink-0 text-lime-600">✓</span>
                </div>
              </div>
              <p v-if="node.m.scheduled_at && !node.m.is_bye" class="mt-1 text-center text-[10px] font-semibold text-forest/50">{{ formatDateTime(node.m.scheduled_at) }}</p>
            </div>

            <!-- table de 4 (ludo / 8 américain) -->
            <div
              v-else-if="node.type === 'table'"
              v-reveal="node.reveal"
              class="absolute w-[180px] transition-all duration-300"
              :class="[clickable ? 'cursor-pointer hover:-translate-y-1 hover:shadow-lg' : '']"
              :style="{ left: `${node.x}px`, top: `${node.y}px` }"
              @click="clickable && $emit('select-table', node.t)"
            >
              <p v-if="node.caption" class="mb-1 text-center text-[10px] font-bold uppercase tracking-wider" :class="node.final ? 'text-flame' : 'text-forest/40'">{{ node.caption }}</p>
              <div
                :class="['overflow-hidden rounded-2xl border-2 bg-white shadow-soft transition duration-300',
                  node.final ? 'border-flame shadow-flame/20 ring-4 ring-flame/10' :
                  node.t.status === 'finished' ? 'border-forest/20' : 'border-lime/60']"
              >
                <div class="border-b border-forest/10 bg-mint px-3 py-1.5 text-center text-[10px] font-extrabold uppercase tracking-wide text-forest/70">
                  Table de {{ Math.max(node.t.players.length, 4) }}<span v-if="node.t.status !== 'finished'" class="text-forest/40"> — classement à saisir</span>
                </div>
                <div
                  v-for="p in node.t.players" :key="p.id"
                  :class="['flex items-center gap-2 px-3 py-1.5 text-xs', p.rank === 1 || p.rank === 2 ? 'bg-lime/15' : '']"
                >
                  <span v-if="p.rank" :class="['grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold', p.rank <= 2 ? 'bg-forest text-lime' : 'bg-forest/10 text-forest/50']">{{ p.rank }}</span>
                  <span v-else class="h-5 w-5 shrink-0 rounded-full bg-forest/5" />
                  <span :class="['min-w-0 flex-1 truncate font-semibold', p.rank > 2 ? 'text-forest/40' : 'text-forest']">{{ p.name }}</span>
                  <svg v-if="p.rank === 1 || p.rank === 2" class="h-3.5 w-3.5 shrink-0 text-lime-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5L20 7" /></svg>
                </div>
                <div v-if="!node.t.players.length" class="px-3 py-3 text-center text-[11px] italic text-forest/35">qualifiés à déterminer</div>
                <div class="border-t border-forest/10 px-3 py-1 text-center text-[9px] font-semibold italic text-flame-500">les 2 premiers avancent</div>
              </div>
              <p v-if="node.t.scheduled_at" class="mt-1 text-center text-[10px] font-semibold text-forest/50">{{ formatDateTime(node.t.scheduled_at) }}</p>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { formatDateTime } from '../utils'

// Composant de tableau convergent : branche A à gauche, branche B en miroir à droite,
// finale et petite finale au centre. Toutes les positions sont calculées mathématiquement —
// aucun chevauchement n'est possible par construction.
const props = defineProps({
  matches: { type: Array, default: () => [] }, // branches format (matchs 1v1 / duos)
  tables: { type: Object, default: null },     // format tables convergentes
  clickable: Boolean
})
defineEmits(['select', 'select-table'])

const zoom = ref(1)
const scroller = ref(null)
const fitZoom = computed(() => {
  const w = scroller.value?.clientWidth || 1000
  return Math.max(0.4, Math.min(1, (w - 20) / layout.value.width))
})

const won = (m, id) => m.status === 'finished' && id && m.winner_id === id
const slotClass = (m, id) => {
  if (!id) return 'italic font-medium text-amber-600'
  if (won(m, id)) return 'font-extrabold text-forest'
  if (m.status === 'finished' && m.winner_id) return 'font-medium text-forest/40 line-through decoration-forest/20'
  return 'font-semibold text-forest'
}
const slotName = (m, id, name, slot) => {
  if (id) return name
  if (m.is_bye) return '— BYE —'
  return 'À déterminer'
}

const BOX_W = 190, BOX_H = 62, COL_PITCH = 250, BASE_SPACING = 96, TABLE_H = 150

// placement d'un nœud dans une branche : chaque tour est centré individuellement,
// l'espacement double à chaque tour — convergence géométrique garantie sans collision
function layoutBranch(items, rounds, centerY, dir, startX, spacing = BASE_SPACING) {
  const nodes = []
  const edges = []
  rounds.forEach((roundItems, r) => {
    const count = roundItems.length
    roundItems.forEach((item, i) => {
      const x = dir > 0 ? startX + r * COL_PITCH : startX - r * COL_PITCH - BOX_W
      const y = centerY + (i - (count - 1) / 2) * spacing * Math.pow(2, r) - (item._h || BOX_H) / 2
      nodes.push({ ...item, x, y })
      item._x = x; item._y = y
      // liaison vers le tour suivant — répartition proportionnelle, identique au moteur serveur
      if (r < rounds.length - 1) {
        const nc = rounds[r + 1].length
        const ni = Math.min(nc - 1, Math.floor((i * nc) / count))
        const nx = dir > 0 ? startX + (r + 1) * COL_PITCH : startX - (r + 1) * COL_PITCH - BOX_W
        const ny = centerY + (ni - (nc - 1) / 2) * spacing * Math.pow(2, r + 1)
        const x1 = dir > 0 ? x + BOX_W : x
        const x2 = nx + (dir > 0 ? 0 : BOX_W)
        const y1 = y + (item._h || BOX_H) / 2
        const midX = x1 + dir * 30
        edges.push({ d: `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${ny} L ${x2} ${ny}`, kind: 'branch' })
      }
    })
  })
  return { nodes, edges }
}

const layout = computed(() => {
  // ---------- format tables convergentes ----------
  if (props.tables) {
    const t = props.tables
    const roundsA = t.branches?.A || []
    const roundsB = t.branches?.B || []
    const depth = Math.max(roundsA.length, roundsB.length, 1)
    const maxCount = Math.max(roundsA[0]?.length || 1, roundsB[0]?.length || 1, 2)
    // espacement adapté à la hauteur réelle des cartes tables — aucun chevauchement vertical possible
    const TABLE_SPACING = 215
    const width = Math.max(1100, 2 * (depth * COL_PITCH + BOX_W + 90))
    const height = Math.max(520, maxCount * TABLE_SPACING + 300)
    const centerY = height / 2 - 60
    const centerX = width / 2

    const wrapA = roundsA.map((round) => round.map((tb) => ({ type: 'table', key: `t${tb.id}`, t: tb, _h: 40 + Math.max(tb.players.length, 2) * 28 + 30, caption: null })))
    const wrapB = roundsB.map((round) => round.map((tb) => ({ type: 'table', key: `t${tb.id}`, t: tb, _h: 40 + Math.max(tb.players.length, 2) * 28 + 30, caption: null })))
    const a = layoutBranch(null, wrapA, centerY, 1, 20, TABLE_SPACING)
    const b = layoutBranch(null, wrapB, centerY, -1, width - 20, TABLE_SPACING)
    const nodes = [...a.nodes, ...b.nodes]
    const edges = [...a.edges, ...b.edges]

    // finale centrale + connecteurs depuis les finales de branche
    if (t.final) {
      const fh = 40 + 4 * 28 + 44
      const fx = centerX - BOX_W / 2 + 5
      const fy = centerY - 30
      nodes.push({ type: 'table', key: `t${t.final.id}`, t: t.final, x: fx, y: fy, final: true, caption: 'Finale — 2 de A + 2 de B', reveal: depth * 130 })
      const finA = wrapA[wrapA.length - 1]?.[0]
      const finB = wrapB[wrapB.length - 1]?.[0]
      if (finA) edges.push({ d: `M ${finA._x + BOX_W} ${finA._y + (finA._h || 100) / 2} L ${fx - 26} ${finA._y + (finA._h || 100) / 2} L ${fx - 26} ${fy + fh / 2} L ${fx} ${fy + fh / 2}`, kind: 'final' })
      if (finB) edges.push({ d: `M ${finB._x} ${finB._y + (finB._h || 100) / 2} L ${fx + BOX_W + 36} ${finB._y + (finB._h || 100) / 2} L ${fx + BOX_W + 36} ${fy + fh / 2} L ${fx + BOX_W + 10} ${fy + fh / 2}`, kind: 'finalB' })
      if (t.third) {
        nodes.push({ type: 'table', key: `t${t.third.id}`, t: t.third, x: fx, y: fy + fh + 55, caption: 'Petite finale — 3e place', reveal: depth * 130 + 80 })
      }
    }
    return { width, height, nodes, edges }
  }

  // ---------- branches format (matchs 1v1 / duos) ----------
  const bm = props.matches.filter((m) => ['A', 'B'].includes(m.branch))
  const roundsOf = (branch) => {
    const rounds = new Map()
    for (const m of bm.filter((x) => x.branch === branch)) {
      if (!rounds.has(m.round)) rounds.set(m.round, [])
      rounds.get(m.round).push(m)
    }
    return [...rounds.entries()].sort((x, y) => x[0] - y[0]).map(([, ms]) => ms.sort((a, b) => a.position - b.position))
  }
  const roundsA = roundsOf('A')
  const roundsB = roundsOf('B')
  const depth = Math.max(roundsA.length, roundsB.length, 1)
  const maxCount = Math.max(roundsA[0]?.length || 1, roundsB[0]?.length || 1, 1)
  const width = Math.max(1000, 2 * (depth * COL_PITCH + BOX_W + 90))
  const height = Math.max(480, maxCount * BASE_SPACING + 300)
  const centerY = height / 2 - 70
  const centerX = width / 2

  const wrap = (rounds, branch) => rounds.map((ms, r) => ms.map((m) => ({
    type: 'match', key: `m${m.id}`, m, reveal: r * 120,
    caption: ms.length === 1 && r === rounds.length - 1 ? `Finale de branche ${branch}` : null
  })))
  const wrapA = wrap(roundsA, 'A')
  const wrapB = wrap(roundsB, 'B')
  const a = layoutBranch(null, wrapA, centerY, 1, 20)
  const b = layoutBranch(null, wrapB, centerY, -1, width - 20)
  const nodes = [...a.nodes, ...b.nodes]
  const edges = [...a.edges, ...b.edges]

  // finale + petite finale au centre
  const finale = props.matches.find((m) => m.branch === 'final')
  const third = props.matches.find((m) => m.branch === 'third')
  if (finale) {
    const fx = centerX - BOX_W / 2
    const fy = centerY - 15
    nodes.push({ type: 'match', key: `m${finale.id}`, m: finale, x: fx, y: fy, final: true, caption: 'Finale', reveal: depth * 130 })
    const finA = wrapA[wrapA.length - 1]?.[0]
    const finB = wrapB[wrapB.length - 1]?.[0]
    if (finA) edges.push({ d: `M ${finA._x + BOX_W} ${finA._y + BOX_H / 2} L ${fx - 30} ${finA._y + BOX_H / 2} L ${fx - 30} ${fy + BOX_H / 2} L ${fx} ${fy + BOX_H / 2}`, kind: 'final' })
    if (finB) edges.push({ d: `M ${finB._x} ${finB._y + BOX_H / 2} L ${fx + BOX_W + 30} ${finB._y + BOX_H / 2} L ${fx + BOX_W + 30} ${fy + BOX_H / 2} L ${fx + BOX_W} ${fy + BOX_H / 2}`, kind: 'finalB' })
    if (third) {
      nodes.push({ type: 'match', key: `m${third.id}`, m: third, x: fx, y: fy + BOX_H + 105, caption: 'Petite finale — 3e place', reveal: depth * 130 + 80 })
      // courts repères en dessous des finales de branche — aucune ligne traversante
      for (const fin of [finA, finB]) {
        if (!fin) continue
        const bx = fin._x + BOX_W / 2
        edges.push({ d: `M ${bx} ${fin._y + BOX_H} L ${bx} ${fin._y + BOX_H + 30}`, kind: 'branch' })
      }
    }
  }
  return { width, height, nodes, edges }
})
</script>

<style scoped>
.connector-line {
  stroke-dasharray: 1000;
  stroke-dashoffset: 1000;
  animation: draw-line 0.9s ease-out forwards;
}
@keyframes draw-line {
  to { stroke-dashoffset: 0; }
}
</style>
