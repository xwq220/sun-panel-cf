<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Activity,
  CalendarClock,
  Cloud,
  CloudRain,
  Droplets,
  RefreshCw,
  StickyNote,
  Sun,
  Wind,
} from 'lucide-vue-next'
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

// --- Countdown Widget ---
const countdownInfo = computed(() => {
  const rawDate = props.item.expandParam?.countdownDate || ''
  const label = props.item.expandParam?.countdownTitle || props.item.title || '目标日期'
  if (!rawDate) {
    return { label, days: 0, isPast: false, dateStr: '未设置日期', valid: false }
  }
  const target = new Date(`${rawDate}T00:00:00`)
  if (Number.isNaN(target.getTime())) {
    return { label, days: 0, isPast: false, dateStr: rawDate, valid: false }
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  return {
    label,
    days: Math.abs(diffDays),
    isPast: diffDays < 0,
    isToday: diffDays === 0,
    dateStr: rawDate,
    valid: true,
  }
})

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
      <div class="flex min-w-0 items-center gap-2">
        <div
          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
          :class="store.probe?.reachable ? 'bg-emerald-500/15 text-emerald-400' : 'bg-accent-soft text-accent'"
        >
          <Activity class="h-4 w-4" />
        </div>
        <span class="truncate text-xs font-semibold text-text-main">{{ item.title || '服务器探针' }}</span>
      </div>
      <span
        v-if="store.probe?.reachable"
        class="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400"
      >
        ● {{ store.probe.summary.online }}/{{ store.probe.summary.total }} 在线
      </span>
      <span v-else class="shrink-0 text-[10px] text-text-muted">未连接</span>
    </div>

    <div v-if="store.probe?.reachable" class="space-y-2 text-[11px]">
      <div class="grid grid-cols-2 gap-3">
        <div>
          <div class="mb-1 flex justify-between text-text-muted">
            <span>CPU</span>
            <span class="font-mono font-medium text-text-main">{{ store.probe.summary.avgCpu }}%</span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-black/20">
            <div
              class="h-full rounded-full bg-accent transition-all"
              :style="{ width: `${Math.min(100, store.probe.summary.avgCpu)}%` }"
            />
          </div>
        </div>
        <div>
          <div class="mb-1 flex justify-between text-text-muted">
            <span>内存</span>
            <span class="font-mono font-medium text-text-main">{{ store.probe.summary.avgRamPercent }}%</span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-black/20">
            <div
              class="h-full rounded-full bg-emerald-400 transition-all"
              :style="{ width: `${Math.min(100, store.probe.summary.avgRamPercent)}%` }"
            />
          </div>
        </div>
      </div>

      <div v-if="store.probe.servers.length > 0" class="flex flex-wrap gap-1.5 pt-0.5">
        <span
          v-for="srv in store.probe.servers.slice(0, 3)"
          :key="srv.id"
          class="inline-flex items-center gap-1 rounded-md border border-border-main bg-black/15 px-1.5 py-0.5 text-[10px]"
        >
          <span class="h-1.5 w-1.5 rounded-full" :class="srv.online ? 'bg-emerald-400' : 'bg-rose-400'" />
          <span class="max-w-[78px] truncate text-text-main">{{ srv.name }}</span>
        </span>
      </div>
    </div>
    <div v-else class="text-[11px] leading-relaxed text-text-muted">
      点击打开探针面板，在后台设置 CF-Server-Monitor 后实时展示节点负载。
    </div>
  </div>

  <!-- 2. Free Open-Meteo Weather Widget -->
  <div v-else-if="widgetType === 'weather'" class="flex h-full w-full flex-col justify-between gap-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft">
          <Sun v-if="weather?.icon === 'sun'" class="h-4 w-4 text-amber-400" />
          <CloudRain v-else-if="weather?.icon?.includes('rain')" class="h-4 w-4 text-sky-400" />
          <Cloud v-else class="h-4 w-4 text-accent" />
        </div>
        <div class="min-w-0">
          <div class="truncate text-xs font-semibold text-text-main">
            {{ weather?.city || item.title || widgetCity }}
          </div>
          <div v-if="weather" class="text-[10px] text-text-muted">{{ weather.condition }}</div>
        </div>
      </div>
      <button
        type="button"
        class="rounded-lg p-1.5 text-text-muted transition hover:bg-black/15 hover:text-accent"
        title="刷新天气"
        @click.stop="loadWeather"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': weatherLoading }" />
      </button>
    </div>

    <div v-if="weather" class="flex items-end justify-between gap-2">
      <div>
        <div class="text-3xl font-bold leading-none tabular-nums text-text-main">{{ weather.temperature }}°</div>
        <div class="mt-1 text-[10px] text-text-muted">体感 {{ weather.apparentTemperature }}°C</div>
      </div>
      <div class="space-y-1 text-right text-[10px] text-text-muted">
        <div class="inline-flex items-center gap-1 rounded-md bg-black/15 px-1.5 py-0.5">
          <Droplets class="h-3 w-3 text-sky-400" /> {{ weather.humidity }}%
        </div>
        <div class="ml-1 inline-flex items-center gap-1 rounded-md bg-black/15 px-1.5 py-0.5">
          <Wind class="h-3 w-3 text-emerald-400" /> {{ weather.windSpeed }} km/h
        </div>
      </div>
    </div>
    <div v-else class="text-[11px] text-text-muted">
      {{ weatherError || (weatherLoading ? '正在获取实时天气...' : '暂无天气数据') }}
    </div>
  </div>

  <!-- 3. Countdown / Milestone Widget -->
  <div v-else-if="widgetType === 'countdown'" class="flex h-full w-full flex-col justify-between gap-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <CalendarClock class="h-4 w-4" />
        </div>
        <span class="truncate text-xs font-semibold text-text-main">{{ countdownInfo.label }}</span>
      </div>
      <span class="shrink-0 font-mono text-[10px] text-text-muted">{{ countdownInfo.dateStr }}</span>
    </div>

    <div v-if="countdownInfo.valid" class="flex items-baseline justify-between">
      <span class="text-[11px] text-text-muted">
        {{ countdownInfo.isToday ? '就是今天' : countdownInfo.isPast ? '已经过去' : '距离目标还有' }}
      </span>
      <div class="flex items-baseline gap-1">
        <span class="text-3xl font-bold tabular-nums text-accent">{{ countdownInfo.days }}</span>
        <span class="text-xs text-text-muted">天</span>
      </div>
    </div>
    <div v-else class="text-[11px] text-text-muted">请在编辑模式下设置目标日期</div>
  </div>

  <!-- 4. Cloud-Synced Sticky Notes Widget -->
  <div v-else class="flex h-full w-full flex-col gap-1.5" @click.stop>
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <div class="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
          <StickyNote class="h-3.5 w-3.5" />
        </div>
        <span class="text-xs font-semibold text-text-main">{{ item.title || '云端便签' }}</span>
      </div>
      <span class="text-[10px] text-text-muted">
        {{ noteSaving ? '同步中...' : noteSavedHint || (store.isAuthenticated() ? '云端自动保存' : '只读') }}
      </span>
    </div>
    <textarea
      v-model="noteContent"
      :readonly="!store.isAuthenticated()"
      rows="3"
      class="w-full flex-1 resize-none rounded-xl border border-border-main bg-black/15 p-2.5 text-xs leading-relaxed text-text-main outline-none focus:border-accent"
      placeholder="随手记录待办、命令或备忘..."
      @input="onNoteInput"
    />
  </div>
</template>
