<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Command,
  Edit3,
  ExternalLink,
  Globe,
  LayoutGrid,
  LogIn,
  LogOut,
  Palette,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  Wifi,
  X,
} from 'lucide-vue-next'
import { api } from '@/api/client'
import CardContextMenu from '@/components/CardContextMenu.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import GroupEditModal from '@/components/GroupEditModal.vue'
import ItemEditModal from '@/components/ItemEditModal.vue'
import ProbeDrawer from '@/components/ProbeDrawer.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import SolisLogo from '@/components/SolisLogo.vue'
import ThemeStoreModal from '@/components/ThemeStoreModal.vue'
import WidgetCard from '@/components/WidgetCard.vue'
import { useSmartNetwork } from '@/composables/useSmartNetwork'
import { useToast } from '@/composables/useToast'
import { useAppStore } from '@/stores/app'
import type { ItemCard, ItemGroup } from '@/types'
import { resolveGroupIcon } from '@/utils/groupIcons'

const router = useRouter()
const store = useAppStore()
const toast = useToast()
const { detecting, detectNetworkMode } = useSmartNetwork()

const searchQuery = ref('')
const searchFocused = ref(false)
const editMode = ref(false)
const activeGroupFilter = ref<number | 'all'>('all')
const collapsedGroups = reactive<Record<number, boolean>>({})
const brokenIcons = reactive<Record<number, boolean>>({})

const showThemeStore = ref(false)
const showProbe = ref(false)
const showSettings = ref(false)
const settingsInitialTab = ref<
  'overview' | 'site' | 'search' | 'probe' | 'files' | 'backup' | 'custom' | 'users' | 'security'
>('overview')
const showCommandPalette = ref(false)
const showItemModal = ref(false)
const showGroupModal = ref(false)
const editingItem = ref<ItemCard | null>(null)
const editingGroup = ref<ItemGroup | null>(null)
const editingGroupId = ref(1)
const windowUrl = ref<string | null>(null)
const windowTitle = ref('')
const healthChecking = ref(false)

// Context menu
const ctxMenu = ref<{ item: ItemCard; x: number; y: number } | null>(null)

// Clock & Greeting
const nowTime = ref('')
const nowDate = ref('')
const greeting = ref('')
let clockTimer: number | undefined

function updateClock() {
  const now = new Date()
  const hour = now.getHours()
  greeting.value = hour < 6 ? '夜深了' : hour < 12 ? '早安' : hour < 14 ? '午安' : hour < 18 ? '下午好' : '晚上好'
  nowTime.value = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  nowDate.value = now.toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    showCommandPalette.value = !showCommandPalette.value
  }
}

async function runSmartNetworkDetection() {
  const candidates: string[] = [...(store.panelConfig.lanProbeUrls || [])]
  if (candidates.length === 0) {
    for (const list of Object.values(store.itemsByGroup)) {
      for (const item of list) {
        if (item.lanUrl) candidates.push(item.lanUrl)
      }
    }
  }
  const mode = await detectNetworkMode(candidates)
  store.setNetworkMode(mode, false)
}

onMounted(async () => {
  updateClock()
  clockTimer = window.setInterval(updateClock, 15000)
  window.addEventListener('keydown', handleGlobalKeydown)
  try {
    await store.bootstrap()
    if (store.panelConfig.autoNetworkDetect) {
      runSmartNetworkDetection().catch(() => null)
    }
  } catch {
    router.push('/login')
  }
})

onUnmounted(() => {
  if (clockTimer) window.clearInterval(clockTimer)
  window.removeEventListener('keydown', handleGlobalKeydown)
})

const useCustomBrandLogo = computed(() => {
  const url = store.siteSetting.faviconUrl?.trim()
  return Boolean(url && url !== '/favicon.svg' && url !== '/favicon.ico')
})

const currentEngine = computed(() => {
  const cfg = store.searchEngineConfig
  return cfg.engines.find((e) => e.id === cfg.currentId) || cfg.engines[0]
})

const instantCardMatches = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  const matches: Array<{ item: ItemCard; groupTitle: string }> = []
  for (const g of store.groups) {
    for (const item of store.itemsByGroup[g.id] || []) {
      if (item.cardType !== 0) continue
      if (`${item.title} ${item.description} ${item.url} ${item.lanUrl}`.toLowerCase().includes(q)) {
        matches.push({ item, groupTitle: g.title })
      }
    }
  }
  return matches.slice(0, 6)
})

const visibleGroups = computed(() => {
  if (activeGroupFilter.value === 'all') return store.groups
  return store.groups.filter((g) => g.id === activeGroupFilter.value)
})

const cardStyle = computed(() => store.themeOptions.cardStyle || 'detailed')

const gridColsClass = computed(() => {
  const cols = store.themeOptions.gridCols || 'auto'
  if (cardStyle.value === 'minimal') {
    if (cols === 4) return 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6'
    if (cols === 6) return 'grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8'
    return 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7'
  }
  if (cols === 4) return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
  if (cols === 5) return 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
  if (cols === 6) return 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6'
  return cardStyle.value === 'compact'
    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
    : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
})

function doSearch() {
  const q = searchQuery.value.trim()
  if (!q || !currentEngine.value) return
  const target = currentEngine.value.url.replace('%s', encodeURIComponent(q))
  window.open(target, '_blank', 'noopener,noreferrer')
}

function selectEngine(id: string) {
  store.searchEngineConfig.currentId = id
  if (store.isAuthenticated()) {
    store.saveUserConfig().catch(() => null)
  }
}

function getCardUrl(item: ItemCard): string {
  if (store.panelConfig.networkMode === 'lan' && item.lanUrl) return item.lanUrl
  return item.url || item.lanUrl || '#'
}

function getCardGridClass(item: ItemCard): string {
  const size = item.expandParam?.cardSize
  if (size === '2x2') return 'col-span-2 row-span-2 min-h-[164px]'
  if (size === '2x1') return 'col-span-2'
  return ''
}

function getIconifySrc(item: ItemCard): string {
  if (item.icon?.src) return item.icon.src
  const name = item.icon?.iconifyName || ''
  if (!name.includes(':')) return ''
  const [prefix, icon] = name.split(':')
  return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(icon)}.svg?color=%23ffffff`
}

function openCard(item: ItemCard) {
  if (editMode.value) {
    openEditCard(item)
    return
  }
  if (item.cardType === 1) return
  const url = getCardUrl(item)
  if (!url || url === '#') return
  if (item.openMethod === 3) {
    windowUrl.value = url
    windowTitle.value = item.title
  } else if (item.openMethod === 1) {
    window.location.href = url
  } else {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

function openCardContextMenu(e: MouseEvent, item: ItemCard) {
  if (item.cardType === 1) return
  e.preventDefault()
  ctxMenu.value = { item, x: e.clientX, y: e.clientY }
}

function openInNewTab(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

function openInWindow(url: string, title: string) {
  windowUrl.value = url
  windowTitle.value = title
}

function copyCardUrl(url: string) {
  navigator.clipboard?.writeText(url)
  toast.success('已复制链接到剪贴板')
}

function openAddCard(groupId: number) {
  editingItem.value = null
  editingGroupId.value = groupId
  showItemModal.value = true
}

function openEditCard(item: ItemCard) {
  editingItem.value = item
  editingGroupId.value = item.itemIconGroupId
  showItemModal.value = true
}

function openSettingsTab(tab: typeof settingsInitialTab.value = 'overview') {
  settingsInitialTab.value = tab
  showSettings.value = true
}

async function deleteCard(item: ItemCard) {
  const ok = await toast.confirm({
    title: '删除卡片',
    message: `确定要删除「${item.title}」吗？此操作无法撤销。`,
    confirmText: '确认删除',
    danger: true,
  })
  if (!ok) return
  await api.post('/api/panel/itemIcon/deletes', { ids: [item.id] })
  await store.loadGroupsAndItems()
  toast.success(`已删除「${item.title}」`)
}

function openAddGroup() {
  editingGroup.value = null
  showGroupModal.value = true
}

function openEditGroup(group: ItemGroup) {
  editingGroup.value = group
  showGroupModal.value = true
}

async function moveGroup(index: number, delta: -1 | 1) {
  const targetIdx = index + delta
  if (targetIdx < 0 || targetIdx >= store.groups.length) return
  const reordered = [...store.groups]
  const [moved] = reordered.splice(index, 1)
  reordered.splice(targetIdx, 0, moved)
  store.groups = reordered
  await api.post('/api/panel/itemIconGroup/saveSort', {
    sortItems: reordered.map((g, idx) => ({ id: g.id, sort: idx + 1 })),
  })
  toast.success('分组排序已保存')
}

async function deleteGroup(group: ItemGroup) {
  const ok = await toast.confirm({
    title: '删除分组',
    message: `确定要删除分组「${group.title}」及其包含的所有卡片吗？`,
    confirmText: '确认删除',
    danger: true,
  })
  if (!ok) return
  try {
    await api.post('/api/panel/itemIconGroup/deletes', { ids: [group.id] })
    if (activeGroupFilter.value === group.id) activeGroupFilter.value = 'all'
    await store.loadGroupsAndItems()
    toast.success(`已删除分组「${group.title}」`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '无法删除该分组')
  }
}

async function handleCheckHealth() {
  healthChecking.value = true
  try {
    await store.checkCardsHealth()
    toast.success('公网卡片可达性检测完成')
  } finally {
    healthChecking.value = false
  }
}

// Cross-group & intra-group drag-and-drop sorting
const dragState = ref<{ itemId: number; fromGroupId: number } | null>(null)
const dragOverGroupId = ref<number | null>(null)

function onDragStart(item: ItemCard) {
  if (!editMode.value) return
  dragState.value = { itemId: item.id, fromGroupId: item.itemIconGroupId }
}

function onDragEnd() {
  dragState.value = null
  dragOverGroupId.value = null
}

async function onDropCard(targetItem: ItemCard) {
  if (!editMode.value || !dragState.value) return
  const { itemId, fromGroupId } = dragState.value
  const toGroupId = targetItem.itemIconGroupId
  onDragEnd()
  if (itemId === targetItem.id) return

  if (fromGroupId === toGroupId) {
    const list = [...(store.itemsByGroup[toGroupId] || [])]
    const fromIdx = list.findIndex((i) => i.id === itemId)
    const toIdx = list.findIndex((i) => i.id === targetItem.id)
    if (fromIdx < 0 || toIdx < 0) return
    const [moved] = list.splice(fromIdx, 1)
    list.splice(toIdx, 0, moved)
    store.itemsByGroup[toGroupId] = list
    await api.post('/api/panel/itemIcon/saveSort', {
      itemIconGroupId: toGroupId,
      sortItems: list.map((item, idx) => ({ id: item.id, sort: idx + 1 })),
    })
  } else {
    const fromList = [...(store.itemsByGroup[fromGroupId] || [])]
    const toList = [...(store.itemsByGroup[toGroupId] || [])]
    const fromIdx = fromList.findIndex((i) => i.id === itemId)
    const toIdx = toList.findIndex((i) => i.id === targetItem.id)
    if (fromIdx < 0 || toIdx < 0) return
    const [moved] = fromList.splice(fromIdx, 1)
    moved.itemIconGroupId = toGroupId
    toList.splice(toIdx, 0, moved)
    store.itemsByGroup[fromGroupId] = fromList
    store.itemsByGroup[toGroupId] = toList
    await Promise.all([
      api.post('/api/panel/itemIcon/saveSort', {
        itemIconGroupId: toGroupId,
        sortItems: toList.map((item, idx) => ({ id: item.id, sort: idx + 1 })),
      }),
      fromList.length
        ? api.post('/api/panel/itemIcon/saveSort', {
            itemIconGroupId: fromGroupId,
            sortItems: fromList.map((item, idx) => ({ id: item.id, sort: idx + 1 })),
          })
        : Promise.resolve(),
    ])
    toast.success('已跨分组移动卡片')
  }
}

async function onDropToGroup(toGroupId: number) {
  if (!editMode.value || !dragState.value) return
  const { itemId, fromGroupId } = dragState.value
  onDragEnd()
  if (fromGroupId === toGroupId) return

  const fromList = [...(store.itemsByGroup[fromGroupId] || [])]
  const toList = [...(store.itemsByGroup[toGroupId] || [])]
  const fromIdx = fromList.findIndex((i) => i.id === itemId)
  if (fromIdx < 0) return
  const [moved] = fromList.splice(fromIdx, 1)
  moved.itemIconGroupId = toGroupId
  toList.push(moved)
  store.itemsByGroup[fromGroupId] = fromList
  store.itemsByGroup[toGroupId] = toList
  await api.post('/api/panel/itemIcon/saveSort', {
    itemIconGroupId: toGroupId,
    sortItems: toList.map((item, idx) => ({ id: item.id, sort: idx + 1 })),
  })
  toast.success('已将卡片移动到目标分组')
}

async function onSavedCard() {
  showItemModal.value = false
  await store.loadGroupsAndItems()
  toast.success('卡片已保存')
}

async function onSavedGroup() {
  showGroupModal.value = false
  await store.loadGroupsAndItems()
  toast.success('分组已保存')
}
</script>

<template>
  <div class="relative z-10 flex min-h-screen flex-col">
    <!-- Custom Wallpaper Layer (Dynamic Video or Static Image with configurable Dim Overlay) -->
    <div v-if="store.panelConfig.backgroundVideo" class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <video
        :src="store.panelConfig.backgroundVideo"
        autoplay
        muted
        loop
        playsinline
        class="h-full w-full object-cover"
      />
      <div class="absolute inset-0 bg-black" :style="{ opacity: 'var(--sp-wallpaper-dim, 0.35)' }" />
    </div>
    <div
      v-else-if="store.panelConfig.backgroundImage"
      class="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center"
      :style="{ backgroundImage: `url(${store.panelConfig.backgroundImage})` }"
    >
      <div class="absolute inset-0 bg-black" :style="{ opacity: 'var(--sp-wallpaper-dim, 0.35)' }" />
    </div>

    <!-- Floating Glass Top Header -->
    <header class="sticky top-0 z-30 mx-auto w-full max-w-7xl px-4 pt-3.5 sm:px-8">
      <div class="sp-glass flex items-center justify-between gap-2 !rounded-2xl px-3.5 py-2 sm:px-4">
        <div class="flex min-w-0 items-center gap-2.5">
          <img
            v-if="useCustomBrandLogo"
            :src="store.siteSetting.faviconUrl"
            alt="Logo"
            class="h-8 w-8 rounded-xl object-contain"
          />
          <SolisLogo v-else :size="32" />
          <span class="hidden truncate text-sm font-semibold tracking-tight text-text-main sm:inline">
            {{ store.siteTitle }}
          </span>
          <span
            v-if="store.visitMode === 1"
            class="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent"
          >
            访客
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          <!-- Ctrl+K Command Trigger -->
          <button
            class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs"
            title="快捷检索站内卡片 (Ctrl+K)"
            @click="showCommandPalette = true"
          >
            <Command class="h-3.5 w-3.5 text-text-muted" />
            <span class="hidden text-text-muted md:inline">Ctrl+K</span>
          </button>

          <!-- Smart LAN / WAN Pill -->
          <button
            class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs"
            :title="store.panelConfig.networkMode === 'lan' ? '当前使用内网 LAN 地址（点击切换）' : '当前使用外网 WAN 地址（点击切换）'"
            @click="store.toggleNetworkMode()"
          >
            <Wifi v-if="store.panelConfig.networkMode === 'lan'" class="h-3.5 w-3.5 text-emerald-400" />
            <Globe v-else class="h-3.5 w-3.5 text-accent" />
            <span>{{ store.panelConfig.networkMode === 'lan' ? '内网' : '外网' }}</span>
            <span v-if="detecting" class="text-[10px] text-amber-400">探测中</span>
            <span v-else-if="store.panelConfig.autoNetworkDetect" class="hidden text-[10px] text-emerald-400 sm:inline">
              自动
            </span>
          </button>

          <!-- Live Probe Telemetry Pill -->
          <button
            v-if="store.panelConfig.showProbe !== false"
            class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs"
            title="查看服务器探针详情"
            @click="showProbe = true"
          >
            <Activity class="h-3.5 w-3.5" :class="store.probe?.reachable ? 'text-emerald-400' : 'text-text-muted'" />
            <template v-if="store.probe?.reachable">
              <span class="font-mono font-medium">{{ store.probe.summary.online }}/{{ store.probe.summary.total }}</span>
              <span class="hidden text-[10px] text-text-muted lg:inline">CPU {{ store.probe.summary.avgCpu }}%</span>
            </template>
            <span v-else class="hidden sm:inline">探针</span>
          </button>

          <!-- Appearance Studio -->
          <button class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs" title="外观与主题工坊" @click="showThemeStore = true">
            <Palette class="h-3.5 w-3.5 text-accent" />
            <span class="hidden sm:inline">外观</span>
          </button>

          <!-- Authenticated Controls -->
          <template v-if="store.isAuthenticated()">
            <button
              class="sp-btn !px-2.5 !py-1.5 text-xs"
              :class="editMode ? 'sp-btn-primary' : 'sp-btn-ghost'"
              @click="editMode = !editMode"
            >
              <Edit3 class="h-3.5 w-3.5" />
              <span class="hidden sm:inline">{{ editMode ? '完成编辑' : '编辑' }}</span>
            </button>
            <button
              class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs"
              title="后台管理与设置"
              @click="openSettingsTab('overview')"
            >
              <Settings class="h-3.5 w-3.5" />
              <span class="hidden md:inline">后台</span>
            </button>
            <button class="sp-btn sp-btn-ghost !p-1.5" title="退出登录" @click="store.logout()">
              <LogOut class="h-3.5 w-3.5" />
            </button>
          </template>
          <router-link v-else to="/login" class="sp-btn sp-btn-primary !px-3 !py-1.5 text-xs">
            <LogIn class="h-3.5 w-3.5" />
            登录
          </router-link>
        </div>
      </div>
    </header>

    <!-- Main Content Container -->
    <main class="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pb-16 pt-6 sm:px-8">
      <!-- Default Admin Password Security Banner -->
      <div
        v-if="store.isAdmin() && store.user?.isDefaultPassword"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs text-amber-200 backdrop-blur-md"
      >
        <div class="flex items-center gap-2">
          <AlertTriangle class="h-4 w-4 shrink-0 text-amber-400" />
          <span>安全提醒：管理员账号仍在使用默认初始密码 <code>12345678</code>，请尽快修改以防未授权访问。</span>
        </div>
        <button class="sp-btn sp-btn-primary !px-3 !py-1 text-xs" @click="openSettingsTab('security')">
          立即修改密码
        </button>
      </div>

      <!-- Clock & Spotlight Hybrid Search Hero -->
      <section
        v-if="store.panelConfig.showClock || store.panelConfig.showSearch"
        class="flex flex-col items-center space-y-5 pt-2 text-center"
      >
        <div v-if="store.panelConfig.showClock" class="space-y-1.5">
          <div class="text-5xl font-bold tabular-nums tracking-tight text-text-main sm:text-6xl">
            {{ nowTime }}
          </div>
          <div class="flex items-center justify-center gap-2 text-xs text-text-muted">
            <span class="font-medium text-accent">{{ greeting }}</span>
            <span>·</span>
            <span>{{ nowDate }}</span>
          </div>
        </div>

        <div v-if="store.panelConfig.showSearch" class="relative w-full max-w-2xl space-y-2.5">
          <!-- Engine Selector Pills -->
          <div class="flex flex-wrap items-center justify-center gap-1.5">
            <button
              v-for="eng in store.searchEngineConfig.engines"
              :key="eng.id"
              type="button"
              class="rounded-full px-3 py-1 text-[11px] font-medium transition"
              :class="
                store.searchEngineConfig.currentId === eng.id
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'border border-border-main bg-surface-card text-text-muted hover:text-text-main'
              "
              @click="selectEngine(eng.id)"
            >
              {{ eng.name }}
            </button>
          </div>

          <!-- Search Input -->
          <form @submit.prevent="doSearch">
            <div
              class="sp-glass flex items-center gap-2.5 !rounded-2xl px-4 py-3 transition"
              :class="searchFocused ? 'border-accent ring-2 ring-accent/25' : ''"
            >
              <Search class="h-4 w-4 shrink-0 text-accent" />
              <input
                v-model="searchQuery"
                type="text"
                class="flex-1 bg-transparent text-sm text-text-main outline-none placeholder:text-text-muted"
                :placeholder="`使用 ${currentEngine?.name || '搜索引擎'} 搜索全网，或输入关键词筛选站内卡片...`"
                @focus="searchFocused = true"
                @blur="searchFocused = false"
              />
              <button
                v-if="searchQuery"
                type="button"
                class="rounded-lg p-1 text-text-muted hover:text-text-main"
                @click="searchQuery = ''"
              >
                <X class="h-3.5 w-3.5" />
              </button>
              <button type="submit" class="sp-btn sp-btn-primary !px-3.5 !py-1.5 text-xs">
                搜索
              </button>
            </div>
          </form>

          <!-- Instant Local Card Matches Dropdown -->
          <div
            v-if="searchFocused && instantCardMatches.length > 0"
            class="sp-modal absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden p-1.5 text-left"
            @mousedown.prevent
          >
            <div class="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-text-muted">
              站内直达匹配（按回车使用 {{ currentEngine?.name }} 搜索全网）
            </div>
            <button
              v-for="match in instantCardMatches"
              :key="match.item.id"
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs transition hover:bg-accent-soft"
              @click="openCard(match.item); searchQuery = ''"
            >
              <div class="flex min-w-0 items-center gap-2.5">
                <span
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                  :style="{ backgroundColor: match.item.icon?.backgroundColor || match.item.backgroundColor || '#f59e0b' }"
                >
                  {{ match.item.icon?.text || match.item.title.slice(0, 2).toUpperCase() }}
                </span>
                <span class="truncate font-medium text-text-main">{{ match.item.title }}</span>
                <span class="shrink-0 rounded bg-black/20 px-1.5 py-0.5 text-[10px] text-text-muted">
                  {{ match.groupTitle }}
                </span>
              </div>
              <ExternalLink class="h-3.5 w-3.5 shrink-0 text-text-muted" />
            </button>
          </div>
        </div>
      </section>

      <!-- Group Quick-Jump & Filter Pill Bar + Edit Mode Banner -->
      <section class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
            :class="
              activeGroupFilter === 'all'
                ? 'border-accent bg-accent text-accent-fg shadow-sm'
                : 'border-border-main bg-surface-card text-text-muted hover:text-text-main'
            "
            @click="activeGroupFilter = 'all'"
          >
            <LayoutGrid class="h-3.5 w-3.5" /> 全部
          </button>

          <button
            v-for="group in store.groups"
            :key="group.id"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
            :class="
              activeGroupFilter === group.id
                ? 'border-accent bg-accent text-accent-fg shadow-sm'
                : 'border-border-main bg-surface-card text-text-muted hover:text-text-main'
            "
            @click="activeGroupFilter = group.id"
          >
            <component :is="resolveGroupIcon(group.icon)" class="h-3.5 w-3.5" />
            <span>{{ group.title }}</span>
            <span class="rounded-full bg-black/15 px-1.5 text-[10px] opacity-80">
              {{ (store.itemsByGroup[group.id] || []).length }}
            </span>
          </button>
        </div>

        <!-- Edit Mode Quick Actions -->
        <div v-if="editMode" class="flex flex-wrap items-center gap-2">
          <button class="sp-btn sp-btn-ghost !py-1.5 text-xs" :disabled="healthChecking" @click="handleCheckHealth">
            <CheckCircle2 class="h-3.5 w-3.5 text-emerald-400" />
            {{ healthChecking ? '检测中...' : '检测公网状态' }}
          </button>
          <button class="sp-btn sp-btn-primary !py-1.5 text-xs" @click="openAddGroup">
            <Plus class="h-3.5 w-3.5" /> 新建分组
          </button>
        </div>
      </section>

      <!-- Groups & Bento Cards -->
      <div class="space-y-8">
        <section
          v-for="(group, gIdx) in visibleGroups"
          :key="group.id"
          class="space-y-3.5 rounded-2xl transition"
          :class="dragOverGroupId === group.id ? 'ring-2 ring-accent/50 p-2 -m-2 bg-accent-soft/10' : ''"
          @dragover.prevent="editMode && (dragOverGroupId = group.id)"
          @dragleave="dragOverGroupId === group.id && (dragOverGroupId = null)"
          @drop.self="onDropToGroup(group.id)"
        >
          <!-- Group Header -->
          <div class="flex items-center justify-between gap-2">
            <button
              type="button"
              class="group flex items-center gap-2.5 text-left"
              @click="collapsedGroups[group.id] = !collapsedGroups[group.id]"
            >
              <span class="flex h-7 w-7 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <component :is="resolveGroupIcon(group.icon)" class="h-4 w-4" />
              </span>
              <span class="text-sm font-semibold tracking-tight text-text-main">{{ group.title }}</span>
              <span class="rounded-full border border-border-main px-2 py-0.5 text-[10px] text-text-muted">
                {{ (store.itemsByGroup[group.id] || []).length }}
              </span>
              <span v-if="group.publicVisitHide" class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-400">
                仅登录可见
              </span>
              <span v-if="group.description" class="hidden text-xs text-text-muted md:inline">
                · {{ group.description }}
              </span>
              <ChevronRight v-if="collapsedGroups[group.id]" class="h-4 w-4 text-text-muted" />
              <ChevronDown v-else class="h-4 w-4 text-text-muted opacity-60 transition group-hover:opacity-100" />
            </button>

            <div v-if="editMode" class="flex items-center gap-1">
              <button
                v-if="activeGroupFilter === 'all'"
                class="sp-btn sp-btn-ghost !p-1.5 text-xs"
                title="上移分组"
                :disabled="gIdx === 0"
                @click="moveGroup(gIdx, -1)"
              >
                <ArrowUp class="h-3.5 w-3.5" />
              </button>
              <button
                v-if="activeGroupFilter === 'all'"
                class="sp-btn sp-btn-ghost !p-1.5 text-xs"
                title="下移分组"
                :disabled="gIdx === store.groups.length - 1"
                @click="moveGroup(gIdx, 1)"
              >
                <ArrowDown class="h-3.5 w-3.5" />
              </button>
              <button class="sp-btn sp-btn-ghost !p-1.5 text-xs" title="编辑分组" @click="openEditGroup(group)">
                <Pencil class="h-3.5 w-3.5" />
              </button>
              <button class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs" @click="openAddCard(group.id)">
                <Plus class="h-3.5 w-3.5" /> 添加
              </button>
              <button class="sp-btn sp-btn-ghost !p-1.5 text-rose-400" title="删除分组" @click="deleteGroup(group)">
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <!-- Group Cards Grid -->
          <div
            v-if="!collapsedGroups[group.id]"
            class="grid auto-rows-auto gap-3.5"
            :class="gridColsClass"
          >
            <div
              v-for="item in store.itemsByGroup[group.id] || []"
              :key="item.id"
              :draggable="editMode"
              class="sp-glass sp-glass-interactive group relative cursor-pointer hover:-translate-y-0.5"
              :class="[
                getCardGridClass(item),
                item.cardType === 1
                  ? 'flex p-4'
                  : cardStyle === 'minimal'
                    ? 'flex flex-col items-center justify-center gap-2.5 p-4 text-center'
                    : cardStyle === 'compact'
                      ? 'flex items-center gap-2.5 px-3 py-2.5'
                      : 'flex items-center gap-3.5 p-3.5',
              ]"
              @dragstart="onDragStart(item)"
              @dragend="onDragEnd"
              @dragover.prevent
              @drop.stop="onDropCard(item)"
              @click="openCard(item)"
              @contextmenu="openCardContextMenu($event, item)"
            >
              <!-- Built-in Widget Card -->
              <WidgetCard
                v-if="item.cardType === 1"
                :item="item"
                :edit-mode="editMode"
                @open-probe="showProbe = true"
              />

              <!-- Standard / Minimal / Compact Navigation Card -->
              <template v-else>
                <div
                  class="flex shrink-0 items-center justify-center overflow-hidden text-white font-bold shadow-sm transition-transform group-hover:scale-105"
                  :class="
                    cardStyle === 'minimal'
                      ? 'h-12 w-12 rounded-2xl text-base'
                      : cardStyle === 'compact'
                        ? 'h-8 w-8 rounded-lg text-xs'
                        : 'h-11 w-11 rounded-xl text-sm'
                  "
                  :style="{
                    backgroundColor:
                      item.icon?.itemType === 2 && item.icon?.src && !brokenIcons[item.id]
                        ? 'rgba(255,255,255,0.08)'
                        : item.icon?.backgroundColor || item.backgroundColor || '#f59e0b',
                  }"
                >
                  <img
                    v-if="item.icon?.itemType === 3 && getIconifySrc(item) && !brokenIcons[item.id]"
                    :src="getIconifySrc(item)"
                    :alt="item.title"
                    class="h-6 w-6 object-contain"
                    loading="lazy"
                    @error="brokenIcons[item.id] = true"
                  />
                  <img
                    v-else-if="item.icon?.itemType === 2 && item.icon?.src && !brokenIcons[item.id]"
                    :src="item.icon.src"
                    :alt="item.title"
                    class="h-full w-full object-contain p-1.5"
                    loading="lazy"
                    @error="brokenIcons[item.id] = true"
                  />
                  <span v-else>{{ item.icon?.text || item.title.slice(0, 2).toUpperCase() }}</span>
                </div>

                <div class="min-w-0 flex-1" :class="cardStyle === 'minimal' ? 'w-full' : ''">
                  <div
                    class="flex items-center gap-1.5"
                    :class="cardStyle === 'minimal' ? 'justify-center' : ''"
                  >
                    <span class="truncate text-sm font-medium text-text-main">{{ item.title }}</span>
                    <span
                      v-if="store.cardHealthMap[item.url]"
                      class="h-2 w-2 shrink-0 rounded-full"
                      :class="store.cardHealthMap[item.url].ok ? 'bg-emerald-400' : 'bg-rose-400'"
                      :title="
                        store.cardHealthMap[item.url].ok
                          ? `在线 (${store.cardHealthMap[item.url].latencyMs}ms)`
                          : '无法访问或超时'
                      "
                    />
                  </div>
                  <div
                    v-if="cardStyle === 'detailed'"
                    class="mt-0.5 truncate text-[11px] text-text-muted"
                  >
                    {{ item.description || getCardUrl(item) }}
                  </div>
                </div>

                <!-- Dual-Network Micro Badge -->
                <span
                  v-if="item.lanUrl && !editMode && cardStyle !== 'compact'"
                  class="pointer-events-none absolute bottom-2 right-2 rounded px-1 py-0.5 text-[9px] font-medium opacity-0 transition group-hover:opacity-80"
                  :class="
                    store.panelConfig.networkMode === 'lan'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-accent-soft text-accent'
                  "
                >
                  {{ store.panelConfig.networkMode === 'lan' ? 'LAN' : 'WAN/LAN' }}
                </span>
              </template>

              <!-- Edit Actions -->
              <div v-if="editMode" class="absolute right-1.5 top-1.5 z-10 flex gap-1" @click.stop>
                <button
                  class="rounded-lg bg-black/60 p-1.5 text-white hover:text-accent"
                  title="编辑"
                  @click="openEditCard(item)"
                >
                  <Pencil class="h-3 w-3" />
                </button>
                <button
                  class="rounded-lg bg-black/60 p-1.5 text-white hover:text-rose-400"
                  title="删除"
                  @click="deleteCard(item)"
                >
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>

            <!-- Quick Add Card Tile in Edit Mode -->
            <button
              v-if="editMode"
              type="button"
              class="flex min-h-[68px] items-center justify-center gap-1.5 rounded-card border border-dashed border-border-strong bg-black/5 text-xs text-text-muted transition hover:border-accent hover:text-accent"
              @click="openAddCard(group.id)"
            >
              <Plus class="h-4 w-4" /> 添加卡片 / 小部件
            </button>
          </div>
        </section>
      </div>
    </main>

    <!-- Custom Footer / ICP -->
    <footer
      v-if="store.siteSetting.footerText || store.siteSetting.icp"
      class="px-4 py-5 text-center text-xs text-text-muted"
    >
      <span>{{ store.siteSetting.footerText }}</span>
      <span v-if="store.siteSetting.footerText && store.siteSetting.icp" class="mx-2">·</span>
      <span>{{ store.siteSetting.icp }}</span>
    </footer>

    <!-- In-Page Window (Iframe Modal) -->
    <div
      v-if="windowUrl"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      @click.self="windowUrl = null"
    >
      <div class="sp-modal flex h-[86vh] w-full max-w-6xl flex-col overflow-hidden">
        <div class="flex items-center justify-between border-b border-border-main px-4 py-2.5">
          <span class="truncate text-sm font-medium text-text-main">{{ windowTitle }}</span>
          <div class="flex items-center gap-1.5">
            <a
              :href="windowUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs"
            >
              <ExternalLink class="h-3.5 w-3.5" /> 新窗口打开
            </a>
            <button class="sp-btn sp-btn-ghost !p-1.5" @click="windowUrl = null">
              <X class="h-4 w-4" />
            </button>
          </div>
        </div>
        <iframe :src="windowUrl" class="w-full flex-1 bg-white" />
      </div>
    </div>

    <!-- Card Right-Click Context Menu -->
    <CardContextMenu
      v-if="ctxMenu"
      :item="ctxMenu.item"
      :x="ctxMenu.x"
      :y="ctxMenu.y"
      :can-edit="store.isAuthenticated()"
      @close="ctxMenu = null"
      @open-new-tab="openInNewTab"
      @open-window="openInWindow"
      @copy-url="copyCardUrl"
      @edit="openEditCard"
      @delete="deleteCard"
    />

    <!-- Modals -->
    <ThemeStoreModal
      v-if="showThemeStore"
      @close="showThemeStore = false"
      @open-site-settings="openSettingsTab('site')"
    />
    <ProbeDrawer
      v-if="showProbe"
      @close="showProbe = false"
      @open-settings="openSettingsTab('probe')"
    />
    <SettingsModal
      v-if="showSettings"
      :initial-tab="settingsInitialTab"
      @close="showSettings = false"
      @open-appearance="showSettings = false; showThemeStore = true"
    />
    <CommandPalette
      v-if="showCommandPalette"
      @close="showCommandPalette = false"
      @select="openCard"
    />
    <GroupEditModal
      v-if="showGroupModal"
      :group="editingGroup"
      :default-sort="store.groups.length + 1"
      @close="showGroupModal = false"
      @saved="onSavedGroup"
    />
    <ItemEditModal
      v-if="showItemModal"
      :item="editingItem"
      :group-id="editingGroupId"
      :groups="store.groups"
      @close="showItemModal = false"
      @saved="onSavedCard"
    />
  </div>
</template>
