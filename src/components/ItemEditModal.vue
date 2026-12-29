<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Image, Sparkles, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import type { CardSize, ItemCard, ItemGroup, UploadedFileItem, WidgetType } from '@/types'

const props = defineProps<{
  item?: ItemCard | null
  groupId: number
  groups: ItemGroup[]
}>()

const emit = defineEmits<{ close: []; saved: [] }>()

const POPULAR_ICONIFY = [
  'simple-icons:cloudflare',
  'simple-icons:github',
  'simple-icons:docker',
  'simple-icons:nginx',
  'simple-icons:portainer',
  'simple-icons:synology',
  'simple-icons:jellyfin',
  'simple-icons:plex',
  'simple-icons:homeassistant',
  'simple-icons:tailscale',
  'simple-icons:wireguard',
  'simple-icons:grafana',
  'simple-icons:prometheus',
  'simple-icons:gitea',
  'simple-icons:nextcloud',
  'simple-icons:bitwarden',
  'simple-icons:alist',
  'lucide:server',
  'lucide:database',
  'lucide:terminal',
  'lucide:cloud',
  'lucide:hard-drive',
  'lucide:shield',
  'lucide:globe',
]

const form = ref({
  id: props.item?.id || 0,
  cardType: props.item?.cardType ?? 0,
  title: props.item?.title || '',
  onlyName: props.item?.onlyName || '',
  url: props.item?.url || '',
  lanUrl: props.item?.lanUrl || '',
  description: props.item?.description || '',
  openMethod: props.item?.openMethod ?? 2,
  sort: props.item?.sort,
  backgroundColor: props.item?.backgroundColor || '#38bdf8',
  itemIconGroupId: props.item?.itemIconGroupId || props.groupId,
  itemType: props.item?.icon?.itemType ?? 1,
  iconText: props.item?.icon?.text || '',
  iconSrc: props.item?.icon?.src || '',
  iconifyName: props.item?.icon?.iconifyName || 'simple-icons:cloudflare',
  cardSize: (props.item?.expandParam?.cardSize as CardSize) || '1x1',
  widgetType: (props.item?.expandParam?.widgetType as WidgetType) || 'probe',
  widgetCity: props.item?.expandParam?.widgetCity || 'Shanghai',
})

const saving = ref(false)
const errMsg = ref('')
const galleryFiles = ref<UploadedFileItem[]>([])
const showGalleryPicker = ref(false)

const iconifyPreviewUrl = computed(() => {
  const name = form.value.iconifyName.trim()
  if (!name || !name.includes(':')) return ''
  const [prefix, icon] = name.split(':')
  return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(icon)}.svg?color=%23ffffff`
})

onMounted(async () => {
  const res = await api.post<{ list: UploadedFileItem[] }>('/api/file/getList').catch(() => null)
  if (res?.data?.list) galleryFiles.value = res.data.list
})

async function fetchFavicon() {
  if (!form.value.url) return
  errMsg.value = ''
  try {
    const res = await api.post<{ list: string[] }>('/api/panel/itemIcon/getSiteFaviconList', {
      url: form.value.url,
    })
    if (res.data.list?.length) {
      form.value.itemType = 2
      form.value.iconSrc = res.data.list[0]
    }
  } catch {
    errMsg.value = '无法获取该网址的 Favicon 图标，请检查 URL 格式。'
  }
}

async function save() {
  const defaultTitle =
    form.value.cardType === 1
      ? form.value.widgetType === 'weather'
        ? `${form.value.widgetCity || '上海'}天气`
        : form.value.widgetType === 'notes'
          ? '云端便签'
          : '服务器探针'
      : ''

  const finalTitle = form.value.title.trim() || defaultTitle
  if (!finalTitle) {
    errMsg.value = '请输入卡片标题。'
    return
  }

  saving.value = true
  errMsg.value = ''
  try {
    const iconPayload =
      form.value.itemType === 3
        ? {
            itemType: 3,
            iconifyName: form.value.iconifyName.trim(),
            src: iconifyPreviewUrl.value,
            text: finalTitle.slice(0, 2).toUpperCase(),
            backgroundColor: form.value.backgroundColor,
          }
        : {
            itemType: form.value.itemType,
            text: form.value.iconText || finalTitle.slice(0, 2).toUpperCase(),
            src: form.value.iconSrc,
            backgroundColor: form.value.backgroundColor,
          }

    await api.post('/api/panel/itemIcon/edit', {
      id: form.value.id || undefined,
      cardType: form.value.cardType,
      title: finalTitle,
      onlyName: form.value.onlyName,
      url: form.value.url,
      lanUrl: form.value.lanUrl,
      description: form.value.description,
      openMethod: form.value.openMethod,
      sort: form.value.sort,
      backgroundColor: form.value.backgroundColor,
      itemIconGroupId: form.value.itemIconGroupId,
      icon: iconPayload,
      expandParam: {
        ...(props.item?.expandParam || {}),
        cardSize: form.value.cardSize,
        ...(form.value.cardType === 1
          ? {
              widgetType: form.value.widgetType,
              widgetCity: form.value.widgetCity.trim() || 'Shanghai',
            }
          : {}),
      },
    })
    emit('saved')
  } catch (e) {
    errMsg.value = e instanceof Error ? e.message : '保存失败'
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
    <div class="sp-glass flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-5 py-3.5">
        <h2 class="font-semibold">{{ form.id ? '编辑卡片' : '添加卡片 / 微应用' }}</h2>
        <button class="sp-btn sp-btn-ghost !p-1.5" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="space-y-3.5 overflow-y-auto p-5 text-sm">
        <div v-if="errMsg" class="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
          {{ errMsg }}
        </div>

        <!-- Card Mode Switch (Link Card vs V2 Widget) -->
        <div class="grid grid-cols-2 gap-2 rounded-xl border border-border-main bg-black/15 p-1 text-xs">
          <button
            type="button"
            class="rounded-lg py-1.5 font-medium transition"
            :class="form.cardType === 0 ? 'bg-accent text-slate-950' : 'text-text-muted hover:text-text-main'"
            @click="form.cardType = 0"
          >
            普通导航卡片
          </button>
          <button
            type="button"
            class="rounded-lg py-1.5 font-medium transition"
            :class="form.cardType === 1 ? 'bg-accent text-slate-950' : 'text-text-muted hover:text-text-main'"
            @click="form.cardType = 1; if (form.cardSize === '1x1') form.cardSize = '2x1'"
          >
            内置微应用小部件
          </button>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label class="mb-1 block text-xs text-text-muted">卡片标题</label>
            <input v-model="form.title" class="sp-input text-xs" placeholder="服务名称" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-text-muted">所属分组</label>
            <select v-model="form.itemIconGroupId" class="sp-input text-xs">
              <option v-for="g in groups" :key="g.id" :value="g.id" class="bg-slate-900">
                {{ g.title }}
              </option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs text-text-muted">卡片尺寸</label>
            <select v-model="form.cardSize" class="sp-input text-xs">
              <option value="1x1" class="bg-slate-900">1×1 标准卡片</option>
              <option value="2x1" class="bg-slate-900">2×1 横向宽卡</option>
              <option value="2x2" class="bg-slate-900">2×2 方形大卡</option>
            </select>
          </div>
        </div>

        <!-- Widget-specific Settings -->
        <template v-if="form.cardType === 1">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-text-muted">小部件类型</label>
              <select v-model="form.widgetType" class="sp-input text-xs">
                <option value="probe" class="bg-slate-900">CF-Server-Monitor 探针迷你卡</option>
                <option value="weather" class="bg-slate-900">实时天气卡片（免 API Key）</option>
                <option value="notes" class="bg-slate-900">云端同步便签</option>
              </select>
            </div>
            <div v-if="form.widgetType === 'weather'">
              <label class="mb-1 block text-xs text-text-muted">城市名称（中英文均可）</label>
              <input v-model="form.widgetCity" class="sp-input text-xs" placeholder="如：Shanghai / 北京 / Tokyo" />
            </div>
          </div>
        </template>

        <!-- Link Card Settings -->
        <template v-else>
          <div>
            <label class="mb-1 block text-xs text-text-muted">外网地址（WAN）</label>
            <div class="flex gap-2">
              <input v-model="form.url" class="sp-input text-xs" placeholder="https://example.com" />
              <button type="button" class="sp-btn sp-btn-ghost shrink-0 text-xs" @click="fetchFavicon">
                <Sparkles class="h-3.5 w-3.5" /> 获取图标
              </button>
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs text-text-muted">内网地址（LAN，可选，用于智能网选 / 内外网切换）</label>
            <input v-model="form.lanUrl" class="sp-input text-xs" placeholder="http://192.168.1.10:8080" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-text-muted">描述说明</label>
            <input v-model="form.description" class="sp-input text-xs" placeholder="简短描述（可选）" />
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="mb-1 block text-xs text-text-muted">图标类型</label>
              <select v-model="form.itemType" class="sp-input text-xs">
                <option :value="1" class="bg-slate-900">文字图标</option>
                <option :value="3" class="bg-slate-900">Iconify 矢量图标</option>
                <option :value="2" class="bg-slate-900">图片 URL / 图库</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs text-text-muted">打开方式</label>
              <select v-model="form.openMethod" class="sp-input text-xs">
                <option :value="2" class="bg-slate-900">新标签页</option>
                <option :value="1" class="bg-slate-900">当前标签页</option>
                <option :value="3" class="bg-slate-900">站内弹窗 (iframe)</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs text-text-muted">主题强调色</label>
              <input v-model="form.backgroundColor" type="color" class="sp-input h-9 cursor-pointer !p-1" />
            </div>
          </div>

          <!-- Text Icon -->
          <div v-if="form.itemType === 1">
            <label class="mb-1 block text-xs text-text-muted">图标文字（1-4 个字符）</label>
            <input v-model="form.iconText" class="sp-input text-xs" maxlength="4" placeholder="如：CF" />
          </div>

          <!-- Iconify Picker -->
          <div v-else-if="form.itemType === 3" class="space-y-2 rounded-xl border border-border-main bg-black/15 p-3">
            <div class="flex items-center gap-3">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl p-2"
                :style="{ backgroundColor: form.backgroundColor }"
              >
                <img v-if="iconifyPreviewUrl" :src="iconifyPreviewUrl" alt="preview" class="h-full w-full object-contain" />
              </div>
              <div class="flex-1">
                <label class="mb-1 block text-[11px] text-text-muted">
                  Iconify 图标名（格式 <code>prefix:name</code>，支持 20 万+ 图标）
                </label>
                <input v-model="form.iconifyName" class="sp-input text-xs font-mono" placeholder="simple-icons:docker" />
              </div>
            </div>
            <div class="flex flex-wrap gap-1.5 pt-1">
              <button
                v-for="ico in POPULAR_ICONIFY"
                :key="ico"
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-lg border transition"
                :class="
                  form.iconifyName === ico
                    ? 'border-accent bg-accent-soft'
                    : 'border-border-main bg-black/25 hover:border-accent/60'
                "
                :title="ico"
                @click="form.iconifyName = ico"
              >
                <img
                  :src="`https://api.iconify.design/${ico.split(':')[0]}/${ico.split(':')[1]}.svg?color=%23f1f5f9`"
                  :alt="ico"
                  class="h-4 w-4"
                  loading="lazy"
                />
              </button>
            </div>
          </div>

          <!-- Image URL + R2 Gallery Picker -->
          <div v-else class="space-y-2">
            <label class="mb-1 block text-xs text-text-muted">图片 URL（外链或 R2 图库路径 /uploads/...）</label>
            <div class="flex gap-2">
              <input v-model="form.iconSrc" class="sp-input text-xs" placeholder="https://... 或 /uploads/..." />
              <button
                v-if="galleryFiles.length > 0"
                type="button"
                class="sp-btn sp-btn-ghost shrink-0 text-xs"
                @click="showGalleryPicker = !showGalleryPicker"
              >
                <Image class="h-3.5 w-3.5" /> 图库
              </button>
            </div>
            <div
              v-if="showGalleryPicker && galleryFiles.length > 0"
              class="grid max-h-32 grid-cols-6 gap-2 overflow-y-auto rounded-xl border border-border-main bg-black/20 p-2"
            >
              <button
                v-for="f in galleryFiles"
                :key="f.id"
                type="button"
                class="flex h-11 items-center justify-center rounded-lg border border-border-main bg-black/25 p-1 hover:border-accent"
                :title="f.fileName"
                @click="form.iconSrc = f.src; showGalleryPicker = false"
              >
                <img :src="f.src" :alt="f.fileName" class="h-full w-full object-contain" />
              </button>
            </div>
          </div>
        </template>

        <div class="flex justify-end gap-2 pt-2">
          <button class="sp-btn sp-btn-ghost text-xs" @click="emit('close')">取消</button>
          <button class="sp-btn sp-btn-primary text-xs" :disabled="saving" @click="save">
            {{ saving ? '保存中...' : '保存卡片' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
