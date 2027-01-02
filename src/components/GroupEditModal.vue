<script setup lang="ts">
import { ref } from 'vue'
import { FolderEdit, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import type { ItemGroup } from '@/types'
import { GROUP_ICON_OPTIONS } from '@/utils/groupIcons'

const props = defineProps<{
  group?: ItemGroup | null
  defaultSort?: number
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const form = ref({
  id: props.group?.id || 0,
  icon: props.group?.icon || 'LayoutGrid',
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
      icon: form.value.icon,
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
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-modal w-full max-w-lg overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-5 py-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <FolderEdit class="h-4 w-4" />
          </div>
          <h2 class="text-sm font-semibold text-text-main">{{ form.id ? '编辑分组' : '新建分组' }}</h2>
        </div>
        <button class="sp-btn sp-btn-ghost !p-1.5" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="space-y-4 p-5 text-sm">
        <div v-if="errMsg" class="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {{ errMsg }}
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-text-muted">分组名称</label>
            <input v-model="form.title" class="sp-input text-xs" placeholder="例如：NAS 与内网服务" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-text-muted">分组描述（可选）</label>
            <input v-model="form.description" class="sp-input text-xs" placeholder="简短说明该分组用途" />
          </div>
        </div>

        <!-- Visual Group Icon Picker -->
        <div>
          <label class="mb-2 block text-xs text-text-muted">分组图标</label>
          <div class="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            <button
              v-for="opt in GROUP_ICON_OPTIONS"
              :key="opt.name"
              type="button"
              class="flex h-9 items-center justify-center rounded-xl border transition"
              :class="
                form.icon === opt.name
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border-main bg-black/10 text-text-muted hover:border-border-strong hover:text-text-main'
              "
              :title="opt.label"
              @click="form.icon = opt.name"
            >
              <component :is="opt.component" class="h-4 w-4" />
            </button>
          </div>
        </div>

        <div class="sp-panel-section flex items-center justify-between gap-3 px-3.5 py-3 text-xs">
          <div>
            <div class="font-medium text-text-main">私有分组（访客模式隐藏）</div>
            <div class="mt-0.5 text-[11px] text-text-muted">开启后未登录访客无法看到该分组及其内网卡片</div>
          </div>
          <button
            type="button"
            role="switch"
            class="sp-switch"
            :data-checked="form.publicVisitHide"
            @click="form.publicVisitHide = !form.publicVisitHide"
          >
            <span class="sp-switch-thumb" />
          </button>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <button class="sp-btn sp-btn-ghost text-xs" @click="emit('close')">取消</button>
          <button class="sp-btn sp-btn-primary text-xs" :disabled="saving" @click="save">
            {{ saving ? '保存中...' : '保存分组' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
