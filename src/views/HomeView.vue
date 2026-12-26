<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Activity,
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
import ItemEditModal from '@/components/ItemEditModal.vue'
import ProbeDrawer from '@/components/ProbeDrawer.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import ThemeStoreModal from '@/components/ThemeStoreModal.vue'
import { useAppStore } from '@/stores/app'
import type { ItemCard } from '@/types'

const router = useRouter()
const store = useAppStore()

const searchQuery = ref('')
const editMode = ref(false)
const showThemeStore = ref(false)
const showProbe = ref(false)
const showSettings = ref(false)
const showItemModal = ref(false)
const editingItem = ref<ItemCard | null>(null)
const editingGroupId = ref(1)
const windowUrl = ref<string | null>(null)
const windowTitle = ref('')

// Clock
const nowTime = ref('')
const nowDate = ref('')
let clockTimer: number | undefined

function updateClock() {
  const now = new Date()
  nowTime.value = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  nowDate.value = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
}

onMounted(async () => {
  updateClock()
  clockTimer = window.setInterval(updateClock, 15000)
  await store.bootstrap().catch(() => {
    router.push('/login')
  })
})

onUnmounted(() => {
  if (clockTimer) window.clearInterval(clockTimer)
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

function openCard(item: ItemCard) {
  if (editMode.value) {
    editingItem.value = item
    editingGroupId.value = item.itemIconGroupId
    showItemModal.value = true
    return
  }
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

async function deleteCard(id: number) {
  await api.post('/api/panel/itemIcon/deletes', { ids: [id] })
  await store.loadGroupsAndItems()
}

async function addGroup() {
  const title = window.prompt('New group name:')
  if (!title?.trim()) return
  await api.post('/api/panel/itemIconGroup/edit', { title: title.trim(), sort: store.groups.length + 1 })
  await store.loadGroupsAndItems()
}

async function deleteGroup(id: number) {
  if (!window.confirm('Delete this group and its cards?')) return
  await api.post('/api/panel/itemIconGroup/deletes', { ids: [id] }).catch((e) => {
    window.alert(e instanceof Error ? e.message : 'Cannot delete group')
  })
  await store.loadGroupsAndItems()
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
    sortItems: list.map((item, idx) => ({ id: item.id, sort: idx })),
  })
}

async function onSavedCard() {
  showItemModal.value = false
  await store.loadGroupsAndItems()
}
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <!-- Top Floating Bar -->
    <header class="sticky top-0 z-30 flex items-center justify-between px-4 sm:px-8 py-3.5">
      <div class="flex items-center gap-3">
        <img src="/logo.png" alt="Logo" class="h-8 w-8 rounded-lg object-contain" />
        <span class="font-semibold tracking-tight hidden sm:inline">{{ store.siteTitle }}</span>
        <span v-if="store.visitMode === 1" class="text-[10px] px-2 py-0.5 rounded-full bg-accent-soft text-accent">Guest</span>
      </div>

      <div class="flex items-center gap-2">
        <!-- LAN / WAN Toggle -->
        <button
          class="sp-btn sp-btn-ghost text-xs !py-1.5 !px-3"
          :title="store.panelConfig.networkMode === 'lan' ? 'Using internal LAN URLs' : 'Using external WAN URLs'"
          @click="store.toggleNetworkMode()"
        >
          <Wifi v-if="store.panelConfig.networkMode === 'lan'" class="h-3.5 w-3.5 text-emerald-400" />
          <Globe v-else class="h-3.5 w-3.5 text-accent" />
          {{ store.panelConfig.networkMode.toUpperCase() }}
        </button>

        <!-- Probe Status Chip -->
        <button class="sp-btn sp-btn-ghost text-xs !py-1.5 !px-3" @click="showProbe = true">
          <Activity class="h-3.5 w-3.5" :class="store.probe?.reachable ? 'text-emerald-400' : 'text-text-muted'" />
          <span v-if="store.probe?.reachable">{{ store.probe.summary.online }}/{{ store.probe.summary.total }}</span>
          <span v-else class="hidden sm:inline">Probe</span>
        </button>

        <!-- Theme Store -->
        <button class="sp-btn sp-btn-ghost text-xs !py-1.5 !px-3" @click="showThemeStore = true">
          <Palette class="h-3.5 w-3.5 text-accent" />
          <span class="hidden sm:inline">Themes</span>
        </button>

        <!-- Authenticated Controls -->
        <template v-if="store.isAuthenticated()">
          <button
            class="sp-btn text-xs !py-1.5 !px-3"
            :class="editMode ? 'sp-btn-primary' : 'sp-btn-ghost'"
            @click="editMode = !editMode"
          >
            <Edit3 class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">{{ editMode ? 'Done' : 'Edit' }}</span>
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" title="Settings" @click="showSettings = true">
            <Settings class="h-4 w-4" />
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" title="Sign Out" @click="store.logout()">
            <LogOut class="h-4 w-4" />
          </button>
        </template>
        <router-link v-else to="/login" class="sp-btn sp-btn-primary text-xs !py-1.5 !px-3">
          <LogIn class="h-3.5 w-3.5" />
          Login
        </router-link>
      </div>
    </header>

    <!-- Main Container -->
    <main class="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 pb-16 pt-4 space-y-10">
      <!-- Clock & Search Hero -->
      <section class="flex flex-col items-center text-center space-y-5 pt-4">
        <div v-if="store.panelConfig.showClock" class="space-y-1">
          <div class="text-5xl sm:text-6xl font-bold tracking-tight tabular-nums">{{ nowTime }}</div>
          <div class="text-xs text-text-muted">{{ nowDate }}</div>
        </div>

        <form v-if="store.panelConfig.showSearch" class="w-full max-w-xl" @submit.prevent="doSearch">
          <div class="sp-glass flex items-center gap-2 px-4 py-2.5 !rounded-2xl">
            <select
              v-model="store.searchEngineConfig.currentId"
              class="bg-transparent text-xs font-medium text-accent outline-none cursor-pointer pr-1"
            >
              <option v-for="eng in store.searchEngineConfig.engines" :key="eng.id" :value="eng.id" class="bg-slate-900 text-slate-100">
                {{ eng.name }}
              </option>
            </select>
            <input
              v-model="searchQuery"
              type="text"
              class="flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
              placeholder="Search the web..."
            />
            <button type="submit" class="text-text-muted hover:text-accent p-1">
              <Search class="h-4 w-4" />
            </button>
          </div>
        </form>
      </section>

      <!-- Groups & Cards -->
      <div class="space-y-8">
        <section v-for="group in store.groups" :key="group.id" class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-semibold tracking-wide text-text-main">{{ group.title }}</h2>
              <span v-if="group.publicVisitHide" class="text-[10px] px-1.5 py-0.5 rounded bg-black/25 text-text-muted">Private</span>
            </div>
            <div v-if="editMode" class="flex items-center gap-1.5">
              <button class="sp-btn sp-btn-ghost !py-1 !px-2.5 text-xs" @click="openAddCard(group.id)">
                <Plus class="h-3.5 w-3.5" /> Card
              </button>
              <button class="sp-btn sp-btn-ghost !py-1 !px-2 text-rose-400" @click="deleteGroup(group.id)">
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            <div
              v-for="item in store.itemsByGroup[group.id] || []"
              :key="item.id"
              :draggable="editMode"
              class="sp-glass group relative flex items-center gap-3 p-3.5 cursor-pointer transition-transform hover:-translate-y-0.5"
              @dragstart="onDragStart(item)"
              @dragover.prevent
              @drop="onDropCard(item)"
              @click="openCard(item)"
            >
              <!-- Card Icon -->
              <div
                class="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden text-white font-bold text-sm"
                :style="{ backgroundColor: item.icon?.backgroundColor || item.backgroundColor || '#38bdf8' }"
              >
                <img
                  v-if="item.icon?.itemType === 2 && item.icon?.src"
                  :src="item.icon.src"
                  :alt="item.title"
                  class="h-full w-full object-contain bg-white/10 p-1"
                />
                <span v-else>{{ item.icon?.text || item.title.slice(0, 2).toUpperCase() }}</span>
              </div>

              <!-- Card Text -->
              <div class="min-w-0 flex-1">
                <div class="text-sm font-medium truncate">{{ item.title }}</div>
                <div class="text-[11px] text-text-muted truncate">{{ item.description || getCardUrl(item) }}</div>
              </div>

              <!-- Edit Actions -->
              <div v-if="editMode" class="absolute right-1.5 top-1.5 flex gap-1" @click.stop>
                <button class="rounded-md bg-black/50 p-1 hover:text-accent" @click="openCard(item)">
                  <Pencil class="h-3 w-3" />
                </button>
                <button class="rounded-md bg-black/50 p-1 hover:text-rose-400" @click="deleteCard(item.id)">
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <div v-if="editMode" class="pt-2">
          <button class="sp-btn sp-btn-ghost text-xs" @click="addGroup">
            <Plus class="h-3.5 w-3.5" /> Add Group
          </button>
        </div>
      </div>
    </main>

    <!-- In-Page Window (Iframe Modal) -->
    <div v-if="windowUrl" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" @click.self="windowUrl = null">
      <div class="sp-glass w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden">
        <div class="flex items-center justify-between border-b border-border-main px-4 py-2.5">
          <span class="text-sm font-medium truncate">{{ windowTitle }}</span>
          <button class="sp-btn sp-btn-ghost !p-1.5" @click="windowUrl = null"><X class="h-4 w-4" /></button>
        </div>
        <iframe :src="windowUrl" class="w-full flex-1 bg-white" />
      </div>
    </div>

    <!-- Modals -->
    <ThemeStoreModal v-if="showThemeStore" @close="showThemeStore = false" />
    <ProbeDrawer v-if="showProbe" @close="showProbe = false" @open-settings="showSettings = true" />
    <SettingsModal v-if="showSettings" @close="showSettings = false" />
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
