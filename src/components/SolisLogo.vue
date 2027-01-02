<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number
  }>(),
  { size: 32 },
)
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    class="shrink-0 drop-shadow-sm"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="sl-logo-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#1E293B" />
        <stop offset="100%" stop-color="#090D16" />
      </linearGradient>
      <linearGradient id="sl-logo-sun" x1="18" y1="16" x2="46" y2="46" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FDE68A" />
        <stop offset="48%" stop-color="#F59E0B" />
        <stop offset="100%" stop-color="#EA580C" />
      </linearGradient>
      <linearGradient id="sl-logo-ring" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FCD34D" stop-opacity="0.8" />
        <stop offset="50%" stop-color="#38BDF8" stop-opacity="0.45" />
        <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.3" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#sl-logo-bg)" stroke="url(#sl-logo-ring)" stroke-width="2" />
    <circle cx="32" cy="30" r="11" fill="url(#sl-logo-sun)" />
    <g stroke="#FCD34D" stroke-width="2.6" stroke-linecap="round">
      <line x1="32" y1="11.5" x2="32" y2="15" />
      <line x1="18.9" y1="16.9" x2="21.4" y2="19.4" />
      <line x1="45.1" y1="16.9" x2="42.6" y2="19.4" />
      <line x1="13.5" y1="30" x2="17" y2="30" />
      <line x1="47" y1="30" x2="50.5" y2="30" />
    </g>
    <rect x="14" y="44" width="16" height="6" rx="3" fill="#38BDF8" fill-opacity="0.9" />
    <rect x="34" y="44" width="16" height="6" rx="3" fill="#F59E0B" fill-opacity="0.8" />
  </svg>
</template>
