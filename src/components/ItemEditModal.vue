<script setup lang="ts">
import { ref } from 'vue'
import { Sparkles, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import type { ItemCard, ItemGroup } from '@/types'

const props = defineProps<{
  item?: ItemCard | null
  groupId: number
  groups: ItemGroup[]
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const form = ref({
  id: props.item?.id || 0,
  title: props.item?.title || '',
  url: props.item?.url || '',
  lanUrl: props.item?.lanUrl || '',
  description: props.item?.description || '',
  openMethod: props.item?.openMethod ?? 2,
  backgroundColor: props.item?.backgroundColor || '#38bdf8',
  itemIconGroupId: props.item?.itemIconGroupId || props.groupId,
  itemType: props.item?.icon?.itemType ?? 1,
  iconText: props.item?.icon?.text || '',
  iconSrc: props.item?.icon?.src || '',
})

const saving = ref(false)
const errMsg = ref('')

async function fetchFavicon() {
  if (!form.value.url) return
  try {
    const res = await api.post<{ list: string[] }>('/api/panel/itemIcon/getSiteFaviconList', {
      url: form.value.url,
    })
    if (res.data.list?.length) {
      form.value.itemType = 2
      form.value.iconSrc = res.data.list[0]
    }
  } catch {
    errMsg.value = 'Could not fetch favicon for that URL.'
  }
}

async function save() {
  if (!form.value.title.trim()) {
    errMsg.value = 'Title is required.'
    return
  }
  saving.value = true
  errMsg.value = ''
  try {
    await api.post('/api/panel/itemIcon/edit', {
      id: form.value.id || undefined,
      title: form.value.title,
      url: form.value.url,
      lanUrl: form.value.lanUrl,
      description: form.value.description,
      openMethod: form.value.openMethod,
      backgroundColor: form.value.backgroundColor,
      itemIconGroupId: form.value.itemIconGroupId,
      icon: {
        itemType: form.value.itemType,
        text: form.value.iconText || form.value.title.slice(0, 2).toUpperCase(),
        src: form.value.iconSrc,
        backgroundColor: form.value.backgroundColor,
      },
    })
    emit('saved')
  } catch (e) {
    errMsg.value = e instanceof Error ? e.message : 'Save failed'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" @click.self="emit('close')">
    <div class="sp-glass w-full max-w-lg overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-5 py-3.5">
        <h2 class="font-semibold">{{ form.id ? 'Edit Card' : 'Add Navigation Card' }}</h2>
        <button class="sp-btn sp-btn-ghost !p-1.5" @click="emit('close')"><X class="h-4 w-4" /></button>
      </div>
      <div class="p-5 space-y-3 text-sm">
        <div v-if="errMsg" class="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">{{ errMsg }}</div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-text-muted mb-1">Title</label>
            <input v-model="form.title" class="sp-input text-xs" placeholder="Service Name" />
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">Group</label>
            <select v-model="form.itemIconGroupId" class="sp-input text-xs">
              <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.title }}</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block text-xs text-text-muted mb-1">External URL (WAN)</label>
          <div class="flex gap-2">
            <input v-model="form.url" class="sp-input text-xs" placeholder="https://example.com" />
            <button type="button" class="sp-btn sp-btn-ghost text-xs shrink-0" @click="fetchFavicon">
              <Sparkles class="h-3.5 w-3.5" /> Icon
            </button>
          </div>
        </div>

        <div>
          <label class="block text-xs text-text-muted mb-1">Internal URL (LAN, optional)</label>
          <input v-model="form.lanUrl" class="sp-input text-xs" placeholder="http://192.168.1.10:8080" />
        </div>

        <div>
          <label class="block text-xs text-text-muted mb-1">Description</label>
          <input v-model="form.description" class="sp-input text-xs" placeholder="Short description" />
        </div>

        <div class="grid grid-cols-3 gap-3">
          <div>
            <label class="block text-xs text-text-muted mb-1">Icon Mode</label>
            <select v-model="form.itemType" class="sp-input text-xs">
              <option :value="1">Text</option>
              <option :value="2">Image URL</option>
            </select>
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">Open Mode</label>
            <select v-model="form.openMethod" class="sp-input text-xs">
              <option :value="2">New Tab</option>
              <option :value="1">Current Tab</option>
              <option :value="3">In-Page Window</option>
            </select>
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">Accent Color</label>
            <input v-model="form.backgroundColor" type="color" class="sp-input !p-1 h-9 cursor-pointer" />
          </div>
        </div>

        <div v-if="form.itemType === 1">
          <label class="block text-xs text-text-muted mb-1">Icon Text (1-3 chars)</label>
          <input v-model="form.iconText" class="sp-input text-xs" maxlength="4" placeholder="CF" />
        </div>
        <div v-else>
          <label class="block text-xs text-text-muted mb-1">Image URL (or /uploads/...)</label>
          <input v-model="form.iconSrc" class="sp-input text-xs" placeholder="https://... or /uploads/..." />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button class="sp-btn sp-btn-ghost text-xs" @click="emit('close')">Cancel</button>
          <button class="sp-btn sp-btn-primary text-xs" :disabled="saving" @click="save">
            {{ saving ? 'Saving...' : 'Save Card' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
