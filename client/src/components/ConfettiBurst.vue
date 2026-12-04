<template>
  <canvas ref="canvas" class="pointer-events-none fixed inset-0 z-[90] h-full w-full" />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({ count: { type: Number, default: 160 } })
const canvas = ref(null)
let frame

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = canvas.value
  const ctx = el.getContext('2d')
  const dpr = window.devicePixelRatio || 1
  el.width = window.innerWidth * dpr
  el.height = window.innerHeight * dpr
  ctx.scale(dpr, dpr)
  const colors = ['#B7F000', '#FF6900', '#003B20', '#F4F8F5', '#FFD23F']
  const pieces = Array.from({ length: props.count }, () => ({
    x: window.innerWidth / 2 + (Math.random() - 0.5) * 200,
    y: window.innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16,
    vy: -Math.random() * 16 - 4,
    size: Math.random() * 8 + 5,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    color: colors[Math.floor(Math.random() * colors.length)],
    round: Math.random() > 0.6
  }))
  const start = performance.now()
  const draw = (t) => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    for (const p of pieces) {
      p.vy += 0.35
      p.vx *= 0.99
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      ctx.globalAlpha = Math.max(0, 1 - (t - start) / 4500)
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill() }
      else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (t - start < 4500) frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>
