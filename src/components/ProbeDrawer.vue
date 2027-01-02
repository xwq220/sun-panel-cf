<script setup lang="ts">
import { ref } from 'vue'
import { Activity, BarChart3, ChevronDown, ChevronUp, RefreshCw, Server, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import { useAppStore } from '@/stores/app'

const emit = defineEmits<{ close: []; openSettings: [] }>()
const store = useAppStore()

interface HistoryPoint {
  cpu: number
  ramPct: number
  ts: number
}

const expandedId = ref<string | null>(null)
const historyHours = ref('24')
const historyLoading = ref(false)
const historyError = ref('')
const historyPoints = ref<HistoryPoint[]>([])

function pct(used?: number, total?: number): number {
  if (!total || total <= 0) return 0
  return Math.min(100, Math.round(((used || 0) / total) * 100))
}

function fmtSpeed(bps?: number): string {
  const n = Number(bps || 0)
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB/s`
  return `${n.toFixed(0)} B/s`
}

function fmtPing(v?: number | false | null): string {
  if (v === false || v === undefined) return '—'
  if (v === null) return '超时'
  return `${Math.round(v)}ms`
}

function normalizeHistory(raw: unknown): HistoryPoint[] {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { data?: unknown[] })?.data)
      ? (raw as { data: unknown[] }).data
      : Array.isArray((raw as { history?: unknown[] })?.history)
        ? (raw as { history: unknown[] }).history
        : []

  return list
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => {
      const ramTotal = Number(p.ram_total ?? 0)
      const ramUsed = Number(p.ram_used ?? 0)
      const ramPct =
        typeof p.ram_percent === 'number'
          ? p.ram_percent
          : ramTotal > 0
            ? (ramUsed / ramTotal) * 100
            : 0
      return {
        cpu: Math.max(0, Math.min(100, Number(p.cpu ?? 0))),
        ramPct: Math.max(0, Math.min(100, ramPct)),
        ts: Number(p.timestamp ?? p.created_at ?? 0),
      }
    })
}

async function loadHistory(serverId: string, hours = historyHours.value) {
  historyHours.value = hours
  historyLoading.value = true
  historyError.value = ''
  historyPoints.value = []
  try {
    const res = await api.get<unknown>(`/api/probe/history/${encodeURIComponent(serverId)}?hours=${hours}`)
    historyPoints.value = normalizeHistory(res.data)
  } catch (e) {
    historyError.value = e instanceof Error ? e.message : '加载历史监控数据失败'
  } finally {
    historyLoading.value = false
  }
}

async function toggleServerHistory(serverId: string) {
  if (expandedId.value === serverId) {
    expandedId.value = null
    return
  }
  expandedId.value = serverId
  await loadHistory(serverId, historyHours.value)
}

function buildPolyline(values: number[]): string {
  if (values.length === 0) return ''
  if (values.length === 1) return `0,${60 - (values[0] / 100) * 54} 280,${60 - (values[0] / 100) * 54}`
  const step = 280 / (values.length - 1)
  return values
    .map((v, idx) => `${(idx * step).toFixed(1)},${(60 - (v / 100) * 54).toFixed(1)}`)
    .join(' ')
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-modal flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Activity class="h-5 w-5 text-accent" />
          <div>
            <h2 class="text-lg font-semibold">服务器探针（CF-Server-Monitor）</h2>
            <p class="text-xs text-text-muted">
              <template v-if="store.probe?.configured">
                已对接 {{ store.probe.baseUrl }}
                <span v-if="store.probe.cached"> · 边缘缓存命中</span>
              </template>
              <template v-else>
                探针适配器已就绪，请在「设置 → 探针设置」中填入 CF-Server-Monitor 地址
              </template>
            </p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="sp-btn sp-btn-ghost text-xs"
            :disabled="store.probeLoading"
            @click="store.loadProbeSnapshot(true)"
          >
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': store.probeLoading }" />
            刷新
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" @click="emit('close')">
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>

      <div class="space-y-5 overflow-y-auto p-6">
        <div
          v-if="!store.probe?.configured"
          class="space-y-3 rounded-2xl border border-dashed border-border-main p-8 text-center"
        >
          <Server class="mx-auto h-10 w-10 text-text-muted" />
          <div class="font-medium">尚未配置 CF-Server-Monitor 探针</div>
          <p class="mx-auto max-w-md text-xs text-text-muted">
            在 Cloudflare 环境变量设置 <code>CFSM_BASE_URL</code>（及可选 <code>CFSM_APP_PASSWORD</code>），或直接在后台「设置 → 探针设置」保存，即可免 Docker Socket 实时监控所有服务器节点。
          </p>
          <button
            v-if="store.isAdmin()"
            class="sp-btn sp-btn-primary text-xs"
            @click="emit('close'); emit('openSettings')"
          >
            前往配置探针
          </button>
        </div>

        <div
          v-else-if="store.probe.error"
          class="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
        >
          {{ store.probe.error }}
        </div>

        <template v-else-if="store.probe">
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">节点总数</div>
              <div class="mt-1 text-2xl font-bold">{{ store.probe.summary.total }}</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">在线节点</div>
              <div class="mt-1 text-2xl font-bold text-emerald-400">{{ store.probe.summary.online }}</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">平均 CPU</div>
              <div class="mt-1 text-2xl font-bold">{{ store.probe.summary.avgCpu }}%</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">平均内存</div>
              <div class="mt-1 text-2xl font-bold">{{ store.probe.summary.avgRamPercent }}%</div>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div
              v-for="srv in store.probe.servers"
              :key="srv.id"
              class="space-y-3 rounded-2xl border border-border-main bg-black/15 p-4"
            >
              <div class="flex items-center justify-between">
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="h-2.5 w-2.5 shrink-0 rounded-full"
                    :class="srv.online ? 'bg-emerald-400' : 'bg-rose-400'"
                  />
                  <span class="truncate font-semibold">{{ srv.name }}</span>
                  <span v-if="srv.region" class="rounded bg-black/25 px-1.5 py-0.5 text-[10px] text-text-muted">
                    {{ srv.region }}
                  </span>
                </div>
                <span class="max-w-[140px] truncate text-[11px] text-text-muted">{{ srv.os || '' }}</span>
              </div>

              <div class="space-y-2 text-xs">
                <div>
                  <div class="mb-1 flex justify-between">
                    <span class="text-text-muted">CPU</span>
                    <span>{{ Number(srv.cpu || 0).toFixed(1) }}%</span>
                  </div>
                  <div class="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      class="h-full bg-accent transition-all"
                      :style="{ width: `${Math.min(100, Number(srv.cpu || 0))}%` }"
                    />
                  </div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between">
                    <span class="text-text-muted">内存</span>
                    <span>
                      {{ pct(srv.ram_used, srv.ram_total) }}% ({{ Math.round(srv.ram_used || 0) }}/{{
                        Math.round(srv.ram_total || 0)
                      }}
                      MB)
                    </span>
                  </div>
                  <div class="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      class="h-full bg-emerald-400 transition-all"
                      :style="{ width: `${pct(srv.ram_used, srv.ram_total)}%` }"
                    />
                  </div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between">
                    <span class="text-text-muted">磁盘</span>
                    <span>{{ pct(srv.disk_used, srv.disk_total) }}%</span>
                  </div>
                  <div class="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      class="h-full bg-amber-400 transition-all"
                      :style="{ width: `${pct(srv.disk_used, srv.disk_total)}%` }"
                    />
                  </div>
                </div>
              </div>

              <div class="flex items-center justify-between border-t border-border-main pt-2 text-[11px] text-text-muted">
                <span>↓ {{ fmtSpeed(srv.net_in_speed) }} · ↑ {{ fmtSpeed(srv.net_out_speed) }}</span>
                <span>电信 {{ fmtPing(srv.ping_ct) }} · 联通 {{ fmtPing(srv.ping_cu) }} · 移动 {{ fmtPing(srv.ping_cm) }}</span>
              </div>

              <!-- History Trend Toggle -->
              <div class="pt-1">
                <button
                  type="button"
                  class="flex w-full items-center justify-between rounded-lg bg-black/20 px-2.5 py-1.5 text-[11px] text-text-muted hover:text-accent"
                  @click="toggleServerHistory(srv.id)"
                >
                  <span class="flex items-center gap-1.5">
                    <BarChart3 class="h-3.5 w-3.5" /> 历史负载曲线
                  </span>
                  <ChevronUp v-if="expandedId === srv.id" class="h-3.5 w-3.5" />
                  <ChevronDown v-else class="h-3.5 w-3.5" />
                </button>

                <div
                  v-if="expandedId === srv.id"
                  class="mt-2 space-y-2 rounded-xl border border-border-main/60 bg-black/25 p-3"
                >
                  <div class="flex items-center justify-between text-[11px]">
                    <div class="flex gap-3">
                      <span class="text-accent">━ CPU</span>
                      <span class="text-emerald-400">━ 内存</span>
                    </div>
                    <div class="flex gap-1">
                      <button
                        v-for="h in ['1', '6', '24']"
                        :key="h"
                        type="button"
                        class="rounded px-1.5 py-0.5 text-[10px]"
                        :class="historyHours === h ? 'bg-accent text-slate-950' : 'bg-black/30 text-text-muted'"
                        @click="loadHistory(srv.id, h)"
                      >
                        {{ h }}h
                      </button>
                    </div>
                  </div>

                  <div v-if="historyLoading" class="py-4 text-center text-[11px] text-text-muted">
                    加载历史趋势中...
                  </div>
                  <div v-else-if="historyError" class="py-2 text-center text-[11px] text-rose-300">
                    {{ historyError }}
                  </div>
                  <div v-else-if="historyPoints.length === 0" class="py-4 text-center text-[11px] text-text-muted">
                    暂无历史采样点
                  </div>
                  <svg v-else viewBox="0 0 280 64" class="h-16 w-full overflow-visible">
                    <line x1="0" y1="6" x2="280" y2="6" stroke="rgba(148,163,184,0.15)" stroke-dasharray="3 3" />
                    <line x1="0" y1="33" x2="280" y2="33" stroke="rgba(148,163,184,0.15)" stroke-dasharray="3 3" />
                    <line x1="0" y1="60" x2="280" y2="60" stroke="rgba(148,163,184,0.2)" />
                    <polyline
                      fill="none"
                      stroke="var(--sp-accent)"
                      stroke-width="1.8"
                      :points="buildPolyline(historyPoints.map((p) => p.cpu))"
                    />
                    <polyline
                      fill="none"
                      stroke="#34d399"
                      stroke-width="1.8"
                      :points="buildPolyline(historyPoints.map((p) => p.ramPct))"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
