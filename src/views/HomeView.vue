<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Command,
  Edit3,
  Globe,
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
import CommandPalette from '@/components/CommandPalette.vue'
import GroupEditModal from '@/components/GroupEditModal.vue'
import ItemEditModal from '@/components/ItemEditModal.vue'
import ProbeDrawer from '@/components/ProbeDrawer.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import ThemeStoreModal from '@/components/ThemeStoreModal.vue'
import WidgetCard from '@/components/WidgetCard.vue'
import { useSmartNetwork } from '@/composables/useSmartNetwork'
import { useAppStore } from '@/stores/app'
import type { ItemCard, ItemGroup } from '@/types'

const router = useRouter()
const store = useAppStore()
const { detecting, detectNetworkMode } = useSmartNetwork()

const searchQuery = ref('')
const editMode = ref(false)
const showThemeStore = ref(false)
const showProbe = ref(false)
const showSettings = ref(false)
const settingsInitialTab = ref<'site' | 'search' | 'probe' | 'files' | 'backup' | 'custom' | 'users' | 'security'>('site')
const showCommandPalette = ref(false)
const showItemModal = ref(false)
const showGroupModal = ref(false)
const editingItem = ref<ItemCard | null>(null)
const editingGroup = ref<ItemGroup | null>(null)
const editingGroupId = ref(1)
const windowUrl = ref<string | null>(null)
const windowTitle = ref('')
const healthChecking = ref(false)

// Clock
const nowTime = ref('')
const nowDate = ref('')
let clockTimer: number | undefined

function updateClock() {
  const now = new Date()
  nowTime.value = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  nowDate.value = now.toLocaleDateString('zh-CN', { weekday: 'short', month: 'long', day: 'numeric' })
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

const currentEngine = computed(() => {
  const cfg = store.searchEngineConfig
  return cfg.engines.find((e) => e.id === cfg.currentId) || cfg.engines[0]
})

function doSearch() {
  const q = searchQuery.value.trim()
  if (!q || !currentEngine.value) return
  const target = currentEngine.value.url.replace('%s', encodeURIComponent(q))
  window.open(target, '_blank', 'noopener,noreferrer')
}

function getCardUrl(item: ItemCard): string {
  if (store.panelConfig.networkMode === 'lan' && item.lanUrl) return item.lanUrl
  return item.url || item.lanUrl || '#'
}

function getCardGridClass(item: ItemCard): string {
  const size = item.expandParam?.cardSize
  if (size === '2x2') return 'col-span-2 row-span-2 min-h-[156px]'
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
    editingItem.value = item
    editingGroupId.value = item.itemIconGroupId
    showItemModal.value = true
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

function openAddCard(groupId: number) {
  editingItem.value = null
  editingGroupId.value = groupId
  showItemModal.value = true
}

function openSettingsTab(tab: typeof settingsInitialTab.value = 'site') {
  settingsInitialTab.value = tab
  showSettings.value = true
}

async function deleteCard(id: number) {
  await api.post('/api/panel/itemIcon/deletes', { ids: [id] })
  await store.loadGroupsAndItems()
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
}

async function deleteGroup(id: number) {
  if (!window.confirm('确定要删除该分组及其中的所有卡片吗？')) return
  await api.post('/api/panel/itemIconGroup/deletes', { ids: [id] }).catch((e) => {
    window.alert(e instanceof Error ? e.message : '无法删除该分组')
  })
  await store.loadGroupsAndItems()
}

async function handleCheckHealth() {
  healthChecking.value = true
  try {
    await store.checkCardsHealth()
  } finally {
    healthChecking.value = false
  }
}

// Drag-and-drop sorting for cards within a group
const dragState = ref<{ itemId: number; groupId: number } | null>(null)

function onDragStart(item: ItemCard) {
  if (!editMode.value) return
  dragState.value = { itemId: item.id, groupId: item.itemIconGroupId }
}

async function onDropCard(targetItem: ItemCard) {
  if (!editMode.value || !dragState.value) return
  const { itemId, groupId } = dragState.value
  dragState.value = null
  if (itemId === targetItem.id || groupId !== targetItem.itemIconGroupId) return

  const list = [...(store.itemsByGroup[groupId] || [])]
  const fromIdx = list.findIndex((i) => i.id === itemId)
  const toIdx = list.findIndex((i) => i.id === targetItem.id)
  if (fromIdx < 0 || toIdx < 0) return

  const [moved] = list.splice(fromIdx, 1)
  list.splice(toIdx, 0, moved)
  store.itemsByGroup[groupId] = list

  await api.post('/api/panel/itemIcon/saveSort', {
    itemIconGroupId: groupId,
    sortItems: list.map((item, idx) => ({ id: item.id, sort: idx + 1 })),
  })
}

async function onSavedCard() {
  showItemModal.value = false
  await store.loadGroupsAndItems()
}

async function onSavedGroup() {
  showGroupModal.value = false
  await store.loadGroupsAndItems()
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <!-- Custom Wallpaper Layer (Dynamic Video or Static Image) -->
    <div v-if="store.panelConfig.backgroundVideo" class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <video
        :src="store.panelConfig.backgroundVideo"
        autoplay
        muted
        loop
        playsinline
        class="h-full w-full object-cover opacity-80"
      />
      <div class="absolute inset-0 bg-black/35" />
    </div>
    <div
      v-else-if="store.panelConfig.backgroundImage"
      class="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center"
      :style="{ backgroundImage: `url(${store.panelConfig.backgroundImage})` }"
    >
      <div class="absolute inset-0 bg-black/35" />
    </div>

    <!-- Top Floating Bar -->
    <header class="sticky top-0 z-30 flex items-center justify-between px-4 py-3.5 sm:px-8">
      <div class="flex items-center gap-3">
        <img :src="store.siteSetting.faviconUrl || '/logo.png'" alt="Logo" class="h-8 w-8 rounded-lg object-contain" />
        <span class="hidden font-semibold tracking-tight sm:inline">{{ store.siteTitle }}</span>
        <span v-if="store.visitMode === 1" class="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] text-accent">
          访客模式
        </span>
      </div>

      <div class="flex items-center gap-2">
        <!-- Ctrl+K Command Search -->
        <button
          class="sp-btn sp-btn-ghost !px-2.5 !py-1.5 text-xs"
          title="快捷检索站内卡片 (Ctrl+K)"
          @click="showCommandPalette = true"
        >
          <Command class="h-3.5 w-3.5 text-text-muted" />
          <span class="hidden md:inline text-text-muted">Ctrl+K</span>
        </button>

        <!-- LAN / WAN Toggle (+ Smart Network indicator) -->
        <button
          class="sp-btn sp-btn-ghost !px-3 !py-1.5 text-xs"
          :title="store.panelConfig.networkMode === 'lan' ? '当前使用内网 LAN 链接（点击切换）' : '当前使用外网 WAN 链接（点击切换）'"
          @click="store.toggleNetworkMode()"
        >
          <Wifi v-if="store.panelConfig.networkMode === 'lan'" class="h-3.5 w-3.5 text-emerald-400" />
          <Globe v-else class="h-3.5 w-3.5 text-accent" />
          <span>{{ store.panelConfig.networkMode === 'lan' ? '内网' : '外网' }}</span>
          <span v-if="detecting" class="text-[10px] text-amber-300">探测中</span>
          <span v-else-if="store.panelConfig.autoNetworkDetect" class="text-[10px] text-emerald-300">自动</span>
        </button>

        <!-- Probe Status Chip -->
        <button
          v-if="store.panelConfig.showProbe !== false"
          class="sp-btn sp-btn-ghost !px-3 !py-1.5 text-xs"
          @click="showProbe = true"
        >
          <Activity class="h-3.5 w-3.5" :class="store.probe?.reachable ? 'text-emerald-400' : 'text-text-muted'" />
          <span v-if="store.probe?.reachable">{{ store.probe.summary.online }}/{{ store.probe.summary.total }}</span>
          <span v-else class="hidden sm:inline">探针</span>
        </button>

        <!-- Theme Store -->
        <button class="sp-btn sp-btn-ghost !px-3 !py-1.5 text-xs" @click="showThemeStore = true">
          <Palette class="h-3.5 w-3.5 text-accent" />
          <span class="hidden sm:inline">主题</span>
        </button>

        <!-- Authenticated Controls -->
        <template v-if="store.isAuthenticated()">
          <button
            class="sp-btn !px-3 !py-1.5 text-xs"
            :class="editMode ? 'sp-btn-primary' : 'sp-btn-ghost'"
            @click="editMode = !editMode"
          >
            <Edit3 class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ editMode ? '完成' : '编辑' }}</span>
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" title="系统设置" @click="openSettingsTab('site')">
            <Settings class="h-4 w-4" />
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" title="退出登录" @click="store.logout()">
            <LogOut class="h-4 w-4" />
          </button>
        </template>
        <router-link v-else to="/login" class="sp-btn sp-btn-primary !px-3 !py-1.5 text-xs">
          <LogIn class="h-3.5 w-3.5" />
          登录
        </router-link>
      </div>
    </header>

    <!-- Main Container -->
    <main class="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 pb-16 pt-4 sm:px-8">
      <!-- Default Admin Password Security Warning -->
      <div
        v-if="store.isAdmin() && store.user?.isDefaultPassword"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs text-amber-200"
      >
        <div class="flex items-center gap-2">
          <AlertTriangle class="h-4 w-4 shrink-0 text-amber-400" />
          <span>安全提醒：当前管理员账号仍在使用默认初始密码 <code>12345678</code>，请尽快修改以防未授权访问。</span>
        </div>
        <button class="sp-btn sp-btn-primary !px-3 !py-1 text-xs" @click="openSettingsTab('security')">
          立即修改密码
        </button>
      </div>

      <!-- Clock & Search Hero -->
      <section v-if="store.panelConfig.showClock || store.panelConfig.showSearch" class="flex flex-col items-center space-y-5 pt-4 text-center">
        <div v-if="store.panelConfig.showClock" class="space-y-1">
          <div class="text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">{{ nowTime }}</div>
          <div class="text-xs text-text-muted">{{ nowDate }}</div>
        </div>

        <form v-if="store.panelConfig.showSearch" class="w-full max-w-xl" @submit.prevent="doSearch">
          <div class="sp-glass flex items-center gap-2 !rounded-2xl px-4 py-2.5">
            <select
              v-model="store.searchEngineConfig.currentId"
              class="cursor-pointer bg-transparent pr-1 text-xs font-medium text-accent outline-none"
            >
              <option
                v-for="eng in store.searchEngineConfig.engines"
                :key="eng.id"
                :value="eng.id"
                class="bg-slate-900 text-slate-100"
              >
                {{ eng.name }}
              </option>
            </select>
            <input
              v-model="searchQuery"
              type="text"
              class="flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
              placeholder="输入关键词搜索全网，或按 Ctrl+K 检索站内卡片..."
            />
            <button type="submit" class="p-1 text-text-muted hover:text-accent">
              <Search class="h-4 w-4" />
            </button>
          </div>
        </form>
      </section>

      <!-- Edit Mode Quick Toolbar -->
      <div v-if="editMode" class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-accent-soft/20 px-4 py-2.5 text-xs">
        <span class="text-text-muted">编辑模式：拖拽卡片可调换排序，点击卡片可编辑尺寸、Iconify 图标或微应用小部件。</span>
        <div class="flex flex-wrap gap-2">
          <button class="sp-btn sp-btn-ghost !py-1 text-xs" :disabled="healthChecking" @click="handleCheckHealth">
            <CheckCircle2 class="h-3.5 w-3.5 text-emerald-400" />
            {{ healthChecking ? '检测中...' : '检测公网卡片可达性' }}
          </button>
          <button class="sp-btn sp-btn-primary !py-1 text-xs" @click="openAddGroup">
            <Plus class="h-3.5 w-3.5" /> 新建分组
          </button>
        </div>
      </div>

      <!-- Groups & Cards -->
      <div class="space-y-8">
        <section v-for="(group, gIdx) in store.groups" :key="group.id" class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-semibold tracking-wide text-text-main">{{ group.title }}</h2>
              <span v-if="group.publicVisitHide" class="rounded bg-black/25 px-1.5 py-0.5 text-[10px] text-text-muted">
                仅登录可见
              </span>
              <span v-if="group.description" class="hidden text-xs text-text-muted sm:inline">
                · {{ group.description }}
              </span>
            </div>
            <div v-if="editMode" class="flex items-center gap-1.5">
              <button
                class="sp-btn sp-btn-ghost !p-1.5 text-xs"
                title="上移分组"
                :disabled="gIdx === 0"
                @click="moveGroup(gIdx, -1)"
              >
                <ArrowUp class="h-3.5 w-3.5" />
              </button>
              <button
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
              <button class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs" @click="openAddCard(group.id)">
                <Plus class="h-3.5 w-3.5" /> 添加卡片
              </button>
              <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" title="删除分组" @click="deleteGroup(group.id)">
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="grid auto-rows-auto grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            <div
              v-for="item in store.itemsByGroup[group.id] || []"
              :key="item.id"
              :draggable="editMode"
              class="sp-glass group relative flex cursor-pointer items-center gap-3 p-3.5 transition-transform hover:-translate-y-0.5"
              :class="getCardGridClass(item)"
              @dragstart="onDragStart(item)"
              @dragover.prevent
              @drop="onDropCard(item)"
              @click="openCard(item)"
            >
              <!-- V2 Built-in Widget Card -->
              <WidgetCard
                v-if="item.cardType === 1"
                :item="item"
                :edit-mode="editMode"
                @open-probe="showProbe = true"
              />

              <!-- Standard Link Card -->
              <template v-else>
                <div
                  class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-sm font-bold text-white"
                  :style="{ backgroundColor: item.icon?.backgroundColor || item.backgroundColor || '#38bdf8' }"
                >
                  <img
                    v-if="item.icon?.itemType === 3 && getIconifySrc(item)"
                    :src="getIconifySrc(item)"
                    :alt="item.title"
                    class="h-6 w-6 object-contain"
                    loading="lazy"
                  />
                  <img
                    v-else-if="item.icon?.itemType === 2 && item.icon?.src"
                    :src="item.icon.src"
                    :alt="item.title"
                    class="h-full w-full bg-white/10 object-contain p-1"
                    loading="lazy"
                  />
                  <span v-else>{{ item.icon?.text || item.title.slice(0, 2).toUpperCase() }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-sm font-medium">{{ item.title }}</span>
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
                  <div class="truncate text-[11px] text-text-muted">{{ item.description || getCardUrl(item) }}</div>
                </div>
              </template>

              <!-- Edit Actions -->
              <div v-if="editMode" class="absolute right-1.5 top-1.5 z-10 flex gap-1" @click.stop>
                <button class="rounded-md bg-black/55 p-1 hover:text-accent" title="编辑" @click="openCard(item)">
                  <Pencil class="h-3 w-3" />
                </button>
                <button class="rounded-md bg-black/55 p-1 hover:text-rose-400" title="删除" @click="deleteCard(item.id)">
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>

    <!-- Custom Footer / ICP -->
    <footer
      v-if="store.siteSetting.footerText || store.siteSetting.icp"
      class="px-4 py-4 text-center text-xs text-text-muted"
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
      <div class="sp-glass flex h-[85vh] w-full max-w-6xl flex-col overflow-hidden">
        <div class="flex items-center justify-between border-b border-border-main px-4 py-2.5">
          <span class="truncate text-sm font-medium">{{ windowTitle }}</span>
          <button class="sp-btn sp-btn-ghost !p-1.5" @click="windowUrl = null">
            <X class="h-4 w-4" />
          </button>
        </div>
        <iframe :src="windowUrl" class="w-full flex-1 bg-white" />
      </div>
    </div>

    <!-- Modals -->
    <ThemeStoreModal v-if="showThemeStore" @close="showThemeStore = false" />
    <ProbeDrawer
      v-if="showProbe"
      @close="showProbe = false"
      @open-settings="openSettingsTab('probe')"
    />
    <SettingsModal
      v-if="showSettings"
      :initial-tab="settingsInitialTab"
      @close="showSettings = false"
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
