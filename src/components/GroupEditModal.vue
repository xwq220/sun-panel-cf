<script setup lang="ts">
import { ref } from 'vue'
import { FolderEdit, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import type { ItemGroup } from '@/types'

const props = defineProps<{
  group?: ItemGroup | null
  defaultSort?: number
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const form = ref({
  id: props.group?.id || 0,
  title: props.group?.title || '',
  description: props.group?.description || '',
  publicVisitHide: Boolean(props.group?.publicVisitHide),
  sort: props.group?.sort ?? props.defaultSort ?? 1,
})

const saving = ref(false)
const errMsg = ref('')

async function save() {
  if (!form.value.title.trim()) {
    errMsg.value = '请输入分组名称。'
    return
  }
  saving.value = true
  errMsg.value = ''
  try {
    await api.post('/api/panel/itemIconGroup/edit', {
      id: form.value.id || undefined,
      title: form.value.title.trim(),
      description: form.value.description.trim(),
      publicVisitHide: form.value.publicVisitHide,
      sort: form.value.sort,
    })
    emit('saved')
  } catch (e) {
    errMsg.value = e instanceof Error ? e.message : '保存分组失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-glass w-full max-w-md overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-5 py-3.5">
        <div class="flex items-center gap-2">
          <FolderEdit class="h-4 w-4 text-accent" />
          <h2 class="font-semibold">{{ form.id ? '编辑分组' : '新建分组' }}</h2>
        </div>
        <button class="sp-btn sp-btn-ghost !p-1.5" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="space-y-3.5 p-5 text-sm">
        <div v-if="errMsg" class="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
          {{ errMsg }}
        </div>

        <div>
          <label class="mb-1 block text-xs text-text-muted">分组名称</label>
          <input v-model="form.title" class="sp-input text-xs" placeholder="例如：NAS 与内网服务" />
        </div>

        <div>
          <label class="mb-1 block text-xs text-text-muted">分组描述（可选）</label>
          <input v-model="form.description" class="sp-input text-xs" placeholder="简短说明该分组用途" />
        </div>

        <label class="flex cursor-pointer items-center justify-between rounded-xl border border-border-main bg-black/15 px-3 py-2.5 text-xs">
          <div>
            <div class="font-medium">私有分组（访客模式隐藏）</div>
            <div class="text-[11px] text-text-muted">开启后未登录访客无法看到该分组及其内网卡片</div>
          </div>
          <input v-model="form.publicVisitHide" type="checkbox" class="accent-[var(--sp-accent)]" />
        </label>

        <div class="flex justify-end gap-2 pt-2">
          <button class="sp-btn sp-btn-ghost text-xs" @click="emit('close')">取消</button>
          <button class="sp-btn sp-btn-primary text-xs" :disabled="saving" @click="save">
            {{ saving ? '保存中...' : '保存分组' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
