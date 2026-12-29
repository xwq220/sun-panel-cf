<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Activity, Cloud, CloudRain, Droplets, RefreshCw, StickyNote, Sun, Wind } from 'lucide-vue-next'
import { api } from '@/api/client'
import { useAppStore } from '@/stores/app'
import type { ItemCard, WeatherData } from '@/types'

const props = defineProps<{
  item: ItemCard
  editMode: boolean
}>()

const emit = defineEmits<{ openProbe: [] }>()
const store = useAppStore()

const widgetType = computed(() => props.item.expandParam?.widgetType || 'probe')
const widgetCity = computed(() => props.item.expandParam?.widgetCity || 'Shanghai')

// --- Weather State ---
const weather = ref<WeatherData | null>(null)
const weatherLoading = ref(false)
const weatherError = ref('')

async function loadWeather() {
  if (widgetType.value !== 'weather') return
  weatherLoading.value = true
  weatherError.value = ''
  try {
    const res = await api.get<WeatherData>(
      `/api/widgets/weather?city=${encodeURIComponent(widgetCity.value)}`,
    )
    weather.value = res.data
  } catch (e) {
    weatherError.value = e instanceof Error ? e.message : '天气加载失败'
  } finally {
    weatherLoading.value = false
  }
}

// --- Notes State ---
const noteContent = ref('')
const noteSaving = ref(false)
const noteSavedHint = ref('')
let noteDebounce: number | undefined

async function loadNotes() {
  if (widgetType.value !== 'notes') return
  const res = await api.get<{ content: string }>('/api/widgets/notes').catch(() => null)
  if (res?.data) {
    noteContent.value = res.data.content || ''
  }
}

function onNoteInput() {
  if (!store.isAuthenticated()) return
  if (noteDebounce) window.clearTimeout(noteDebounce)
  noteDebounce = window.setTimeout(async () => {
    noteSaving.value = true
    try {
      await api.post('/api/widgets/notes', { content: noteContent.value })
      noteSavedHint.value = '已同步'
      window.setTimeout(() => {
        if (noteSavedHint.value === '已同步') noteSavedHint.value = ''
      }, 2000)
    } finally {
      noteSaving.value = false
    }
  }, 700)
}

onMounted(() => {
  if (widgetType.value === 'weather') loadWeather()
  if (widgetType.value === 'notes') loadNotes()
})
</script>

<template>
  <!-- 1. Embedded CF-Server-Monitor Mini Probe Widget -->
  <div
    v-if="widgetType === 'probe'"
    class="flex h-full w-full flex-col justify-between gap-2.5"
    @click="!editMode && emit('openProbe')"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <Activity class="h-4 w-4 shrink-0" :class="store.probe?.reachable ? 'text-emerald-400' : 'text-accent'" />
        <span class="truncate text-xs font-semibold">{{ item.title || '服务器探针' }}</span>
      </div>
      <span
        v-if="store.probe?.reachable"
        class="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
      >
        在线 {{ store.probe.summary.online }}/{{ store.probe.summary.total }}
      </span>
      <span v-else class="shrink-0 text-[10px] text-text-muted">未连接</span>
    </div>

    <div v-if="store.probe?.reachable" class="space-y-2 text-[11px]">
      <div>
        <div class="mb-0.5 flex justify-between text-text-muted">
          <span>平均 CPU</span>
          <span class="font-mono text-text-main">{{ store.probe.summary.avgCpu }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div class="h-full bg-accent transition-all" :style="{ width: `${Math.min(100, store.probe.summary.avgCpu)}%` }" />
        </div>
      </div>
      <div>
        <div class="mb-0.5 flex justify-between text-text-muted">
          <span>平均内存</span>
          <span class="font-mono text-text-main">{{ store.probe.summary.avgRamPercent }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div class="h-full bg-emerald-400 transition-all" :style="{ width: `${Math.min(100, store.probe.summary.avgRamPercent)}%` }" />
        </div>
      </div>
      <div v-if="store.probe.servers.length > 0" class="flex flex-wrap gap-1 pt-0.5">
        <span
          v-for="srv in store.probe.servers.slice(0, 3)"
          :key="srv.id"
          class="inline-flex items-center gap-1 rounded bg-black/25 px-1.5 py-0.5 text-[10px]"
        >
          <span class="h-1.5 w-1.5 rounded-full" :class="srv.online ? 'bg-emerald-400' : 'bg-rose-400'" />
          <span class="max-w-[70px] truncate">{{ srv.name }}</span>
        </span>
      </div>
    </div>
    <div v-else class="text-[11px] text-text-muted">
      点击配置 CF-Server-Monitor 探针，实时展示节点 CPU / 内存与三网延迟。
    </div>
  </div>

  <!-- 2. Free Open-Meteo Weather Widget -->
  <div v-else-if="widgetType === 'weather'" class="flex h-full w-full flex-col justify-between gap-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 min-w-0">
        <Sun v-if="weather?.icon === 'sun'" class="h-4 w-4 text-amber-400 shrink-0" />
        <CloudRain v-else-if="weather?.icon?.includes('rain')" class="h-4 w-4 text-sky-400 shrink-0" />
        <Cloud v-else class="h-4 w-4 text-accent shrink-0" />
        <span class="truncate text-xs font-semibold">{{ weather?.city || item.title || widgetCity }}</span>
      </div>
      <button
        type="button"
        class="rounded p-1 text-text-muted hover:text-accent"
        title="刷新天气"
        @click.stop="loadWeather"
      >
        <RefreshCw class="h-3 w-3" :class="{ 'animate-spin': weatherLoading }" />
      </button>
    </div>

    <div v-if="weather" class="flex items-end justify-between gap-2">
      <div>
        <div class="text-2xl font-bold leading-none tabular-nums">{{ weather.temperature }}°C</div>
        <div class="mt-1 text-[11px] text-text-muted">{{ weather.condition }} · 体感 {{ weather.apparentTemperature }}°</div>
      </div>
      <div class="space-y-0.5 text-right text-[10px] text-text-muted">
        <div class="flex items-center justify-end gap-1">
          <Droplets class="h-3 w-3 text-sky-400" /> {{ weather.humidity }}%
        </div>
        <div class="flex items-center justify-end gap-1">
          <Wind class="h-3 w-3 text-emerald-400" /> {{ weather.windSpeed }} km/h
        </div>
      </div>
    </div>
    <div v-else class="text-[11px] text-text-muted">
      {{ weatherError || (weatherLoading ? '正在获取实时天气...' : '暂无天气数据') }}
    </div>
  </div>

  <!-- 3. Cloud-Synced Sticky Notes Widget -->
  <div v-else class="flex h-full w-full flex-col gap-1.5" @click.stop>
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-1.5">
        <StickyNote class="h-3.5 w-3.5 text-amber-400" />
        <span class="text-xs font-semibold">{{ item.title || '云端便签' }}</span>
      </div>
      <span class="text-[10px] text-text-muted">
        {{ noteSaving ? '保存中...' : noteSavedHint || (store.isAuthenticated() ? '自动云同步' : '只读') }}
      </span>
    </div>
    <textarea
      v-model="noteContent"
      :readonly="!store.isAuthenticated()"
      rows="3"
      class="w-full flex-1 resize-none rounded-lg border border-border-main/60 bg-black/20 p-2 text-xs outline-none focus:border-accent"
      placeholder="随手记录待办、命令或备忘..."
      @input="onNoteInput"
    />
  </div>
</template>
