<script setup lang="ts">
import { AlertTriangle } from 'lucide-vue-next'
import { resolveConfirm, useToast } from '@/composables/useToast'

const { confirmState } = useToast()
</script>

<template>
  <div
    v-if="confirmState.open"
    class="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    @click.self="resolveConfirm(false)"
  >
    <div class="sp-modal w-full max-w-sm space-y-4 p-5">
      <div class="flex items-start gap-3">
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          :class="confirmState.danger ? 'bg-rose-500/15 text-rose-400' : 'bg-accent-soft text-accent'"
        >
          <AlertTriangle class="h-4 w-4" />
        </div>
        <div class="space-y-1">
          <h3 class="text-sm font-semibold text-text-main">{{ confirmState.title }}</h3>
          <p class="text-xs leading-relaxed text-text-muted">{{ confirmState.message }}</p>
        </div>
      </div>

      <div class="flex justify-end gap-2 pt-1">
        <button type="button" class="sp-btn sp-btn-ghost text-xs" @click="resolveConfirm(false)">
          取消
        </button>
        <button
          type="button"
          class="sp-btn text-xs"
          :class="confirmState.danger ? 'bg-rose-500 text-white hover:bg-rose-400' : 'sp-btn-primary'"
          @click="resolveConfirm(true)"
        >
          {{ confirmState.confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>
