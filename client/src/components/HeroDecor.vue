<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div class="absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
    <div class="blob -left-24 top-10 h-72 w-72 bg-lime animate-float" />
    <div class="blob -right-20 top-40 h-80 w-80 bg-flame/50 animate-float-late" />
    <div class="blob bottom-0 left-1/3 h-64 w-64 bg-lime/60 animate-float-late" />
    <div
      v-for="(s, i) in shapes"
      :key="i"
      class="absolute hidden md:block"
      :style="{ left: s.x, top: s.y, animationDelay: `${i * 0.7}s` }"
      :class="i % 2 ? 'animate-float' : 'animate-float-late'"
    >
      <div :class="['grid place-items-center rounded-2xl shadow-soft', s.cls]" :style="{ transform: `rotate(${s.r}deg)` }">
        <GameIcon :name="s.icon" cls="h-7 w-7" />
      </div>
    </div>
  </div>
</template>

<script setup>
import GameIcon from './GameIcon.vue'

const shapes = [
  { x: '6%', y: '62%', r: -12, icon: 'gamepad', cls: 'h-14 w-14 bg-white text-forest' },
  { x: '86%', y: '18%', r: 10, icon: 'ball', cls: 'h-16 w-16 bg-lime text-forest' },
  { x: '78%', y: '70%', r: -8, icon: 'dice', cls: 'h-14 w-14 bg-flame text-white' },
  { x: '14%', y: '16%', r: 14, icon: 'car', cls: 'h-12 w-12 bg-forest text-lime' },
  { x: '92%', y: '48%', r: -16, icon: 'target', cls: 'h-12 w-12 bg-white text-flame' }
]
</script>
