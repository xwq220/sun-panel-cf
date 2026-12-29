<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { ExternalLink, Search, X } from 'lucide-vue-next'
import { useAppStore } from '@/stores/app'
import type { ItemCard } from '@/types'

const emit = defineEmits<{ close: []; select: [item: ItemCard] }>()
const store = useAppStore()

const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const activeIndex = ref(0)

const allItems = computed(() => {
  const result: Array<{ item: ItemCard; groupTitle: string }> = []
  for (const g of store.groups) {
    const list = store.itemsByGroup[g.id] || []
    for (const item of list) {
      if (item.cardType === 0) {
        result.push({ item, groupTitle: g.title })
      }
    }
  }
  return result
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return allItems.value.slice(0, 12)
  return allItems.value
    .filter(({ item, groupTitle }) =>
      `${item.title} ${item.description} ${item.url} ${item.lanUrl} ${groupTitle}`
        .toLowerCase()
        .includes(q),
    )
    .slice(0, 20)
})

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    emit('close')
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (filtered.value.length) {
      activeIndex.value = (activeIndex.value + 1) % filtered.value.length
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (filtered.value.length) {
      activeIndex.value = (activeIndex.value - 1 + filtered.value.length) % filtered.value.length
    }
  } else if (e.key === 'Enter') {
    const target = filtered.value[activeIndex.value]
    if (target) {
      emit('select', target.item)
      emit('close')
    }
  }
}

onMounted(() => {
  nextTick(() => inputRef.value?.focus())
})
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[14vh] backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-glass w-full max-w-xl overflow-hidden" @keydown="onKeyDown">
      <div class="flex items-center gap-2.5 border-b border-border-main px-4 py-3">
        <Search class="h-4 w-4 text-accent" />
        <input
          ref="inputRef"
          v-model="query"
          type="text"
          class="flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
          placeholder="快速检索站内导航卡片、URL 或分组... (↑↓ 选择，Enter 打开)"
          @input="activeIndex = 0"
        />
        <button class="sp-btn sp-btn-ghost !p-1" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="max-h-80 overflow-y-auto p-2">
        <div v-if="filtered.length === 0" class="py-8 text-center text-xs text-text-muted">
          未找到匹配的导航卡片
        </div>
        <button
          v-for="(entry, idx) in filtered"
          :key="entry.item.id"
          type="button"
          class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition"
          :class="idx === activeIndex ? 'bg-accent-soft text-accent' : 'hover:bg-white/5'"
          @mouseenter="activeIndex = idx"
          @click="emit('select', entry.item); emit('close')"
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="truncate text-sm font-medium text-text-main">{{ entry.item.title }}</span>
              <span class="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-text-muted">
                {{ entry.groupTitle }}
              </span>
            </div>
            <div class="truncate text-[11px] text-text-muted">
              {{ entry.item.description || entry.item.url || entry.item.lanUrl }}
            </div>
          </div>
          <ExternalLink class="h-3.5 w-3.5 shrink-0 text-text-muted" />
        </button>
      </div>
    </div>
  </div>
</template>
