<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { AppWindow, Copy, ExternalLink, Globe, Pencil, Trash2, Wifi } from 'lucide-vue-next'
import type { ItemCard } from '@/types'

const props = defineProps<{
  item: ItemCard
  x: number
  y: number
  canEdit: boolean
}>()

const emit = defineEmits<{
  close: []
  openNewTab: [url: string]
  openWindow: [url: string, title: string]
  copyUrl: [url: string]
  edit: [item: ItemCard]
  delete: [item: ItemCard]
}>()

const posStyle = computed(() => {
  const maxX = Math.max(12, window.innerWidth - 216)
  const maxY = Math.max(12, window.innerHeight - 260)
  return {
    left: `${Math.min(props.x, maxX)}px`,
    top: `${Math.min(props.y, maxY)}px`,
  }
})

const primaryUrl = computed(() => props.item.url || props.item.lanUrl || '')

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="fixed inset-0 z-[70]" @click="emit('close')" @contextmenu.prevent="emit('close')">
    <div
      class="sp-modal fixed w-52 overflow-hidden p-1.5 text-xs shadow-2xl"
      :style="posStyle"
      @click.stop
    >
      <div class="truncate border-b border-border-main px-2.5 py-1.5 text-[11px] font-semibold text-text-muted">
        {{ item.title }}
      </div>

      <div class="space-y-0.5 py-1">
        <button
          v-if="primaryUrl"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('openNewTab', primaryUrl); emit('close')"
        >
          <ExternalLink class="h-3.5 w-3.5" /> 新标签页打开
        </button>

        <button
          v-if="primaryUrl"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('openWindow', primaryUrl, item.title); emit('close')"
        >
          <AppWindow class="h-3.5 w-3.5" /> 站内小窗打开
        </button>

        <button
          v-if="item.url && item.lanUrl"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('openNewTab', item.url); emit('close')"
        >
          <Globe class="h-3.5 w-3.5 text-accent" /> 使用外网地址打开
        </button>

        <button
          v-if="item.lanUrl"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('openNewTab', item.lanUrl); emit('close')"
        >
          <Wifi class="h-3.5 w-3.5 text-emerald-400" /> 使用内网地址打开
        </button>

        <button
          v-if="primaryUrl"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('copyUrl', primaryUrl); emit('close')"
        >
          <Copy class="h-3.5 w-3.5" /> 复制链接地址
        </button>
      </div>

      <div v-if="canEdit" class="space-y-0.5 border-t border-border-main pt-1">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-text-main hover:bg-accent-soft hover:text-accent"
          @click="emit('edit', item); emit('close')"
        >
          <Pencil class="h-3.5 w-3.5" /> 编辑卡片
        </button>
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-400 hover:bg-rose-500/15"
          @click="emit('delete', item); emit('close')"
        >
          <Trash2 class="h-3.5 w-3.5" /> 删除卡片
        </button>
      </div>
    </div>
  </div>
</template>
