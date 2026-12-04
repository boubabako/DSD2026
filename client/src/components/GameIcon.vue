<template>
  <svg :class="cls" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g v-html="paths[name] || paths.trophy" />
  </svg>
</template>

<script setup>
defineProps({ name: { type: String, default: 'trophy' }, cls: { type: String, default: 'h-6 w-6' } })

const paths = {
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a4 4 0 0 1-4 4M7 5H4v2a4 4 0 0 0 4 4"/>',
  foosball: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M3 12h3M18 12h3"/><circle cx="12" cy="12" r="2.2"/><path d="M8 8v8M16 8v8"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
  car: '<path d="M5 16V12l2-5h10l2 5v4"/><path d="M3 16h18v2H3z"/><circle cx="7.5" cy="18" r="1.6"/><circle cx="16.5" cy="18" r="1.6"/><path d="M7 12h10"/>',
  fist: '<path d="M7 11V7a2 2 0 0 1 4 0v4M11 9V6a2 2 0 0 1 4 0v5M15 9a2 2 0 0 1 4 0v4a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-2a2 2 0 0 1 4 0"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="16" cy="8" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8" cy="16" r="1.2" fill="currentColor"/><circle cx="16" cy="16" r="1.2" fill="currentColor"/>',
  seeds: '<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="7" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="17" cy="12" r="1.8"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-1.5 4.5h-5L8 10z"/><path d="M12 3v4M16 10l4.5-1.5M14.5 14.5l2.5 4M9.5 14.5 7 18.5M8 10 3.5 8.5"/>',
  gamepad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r="1" fill="currentColor"/><circle cx="18" cy="13.5" r="1" fill="currentColor"/>',
  cards: '<rect x="4" y="4" width="11" height="16" rx="2"/><path d="M15 6.5 19.5 8a2 2 0 0 1 1.2 2.5l-3.4 9.3"/><path d="M9.5 9.5 11 12l-1.5 2.5L8 12z"/>',
  chess: '<path d="M8 21h8M9 17h6l1 4H8zM10 17l-1-6h6l-1 6M9 11h6M12 3v3M10.5 4.5h3M10 8a2 2 0 0 1 4 0"/>',
  letter: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m9.5 15.5 2.5-7 2.5 7M10.3 13h3.4"/><path d="M16.8 16.5h.01"/>'
}
</script>
