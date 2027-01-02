<script setup lang="ts">
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-vue-next'
import { useToast } from '@/composables/useToast'

const { toasts, dismiss } = useToast()
</script>

<template>
  <div class="pointer-events-none fixed right-4 top-4 z-[90] flex w-full max-w-sm flex-col gap-2">
    <TransitionGroup name="sp-toast">
      <div
        v-for="item in toasts"
        :key="item.id"
        class="pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs shadow-2xl backdrop-blur-xl"
        :class="
          item.type === 'error'
            ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
            : item.type === 'info'
              ? 'border-border-strong bg-surface-elevated text-text-main'
              : 'border-emerald-500/35 bg-surface-elevated text-text-main'
        "
      >
        <AlertCircle v-if="item.type === 'error'" class="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <Info v-else-if="item.type === 'info'" class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <CheckCircle2 v-else class="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <span class="flex-1 leading-relaxed">{{ item.message }}</span>
        <button
          type="button"
          class="rounded p-0.5 opacity-60 transition hover:opacity-100"
          @click="dismiss(item.id)"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
