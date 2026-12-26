<script setup lang="ts">
import { Activity, RefreshCw, Server, X } from 'lucide-vue-next'
import { useAppStore } from '@/stores/app'

const emit = defineEmits<{ close: []; openSettings: [] }>()
const store = useAppStore()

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
  if (v === null) return 'Timeout'
  return `${Math.round(v)}ms`
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" @click.self="emit('close')">
    <div class="sp-glass w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Activity class="h-5 w-5 text-accent" />
          <div>
            <h2 class="text-lg font-semibold">Server Probe (CF-Server-Monitor)</h2>
            <p class="text-xs text-text-muted">
              <template v-if="store.probe?.configured">
                Connected to {{ store.probe.baseUrl }}
                <span v-if="store.probe.cached"> · Cached</span>
              </template>
              <template v-else>
                Adapter ready — configure your CF-Server-Monitor Worker URL in Settings
              </template>
            </p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button class="sp-btn sp-btn-ghost text-xs" :disabled="store.probeLoading" @click="store.loadProbeSnapshot(true)">
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': store.probeLoading }" />
            Refresh
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" @click="emit('close')">
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>

      <div class="overflow-y-auto p-6 space-y-5">
        <div v-if="!store.probe?.configured" class="rounded-2xl border border-dashed border-border-main p-8 text-center space-y-3">
          <Server class="h-10 w-10 text-text-muted mx-auto" />
          <div class="font-medium">CF-Server-Monitor is not configured yet</div>
          <p class="text-xs text-text-muted max-w-md mx-auto">
            Set <code>CFSM_BASE_URL</code> (and optional <code>CFSM_APP_PASSWORD</code>) as Worker secrets or directly in Settings &rarr; Probe to display live node telemetry without requiring a VPS Docker socket.
          </p>
          <button v-if="store.isAdmin()" class="sp-btn sp-btn-primary text-xs" @click="emit('close'); emit('openSettings')">
            Open Probe Settings
          </button>
        </div>

        <div v-else-if="store.probe.error" class="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {{ store.probe.error }}
        </div>

        <template v-else-if="store.probe">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">Total Nodes</div>
              <div class="text-2xl font-bold mt-1">{{ store.probe.summary.total }}</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">Online</div>
              <div class="text-2xl font-bold text-emerald-400 mt-1">{{ store.probe.summary.online }}</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">Avg CPU</div>
              <div class="text-2xl font-bold mt-1">{{ store.probe.summary.avgCpu }}%</div>
            </div>
            <div class="rounded-xl border border-border-main bg-black/15 p-3.5">
              <div class="text-xs text-text-muted">Avg RAM</div>
              <div class="text-2xl font-bold mt-1">{{ store.probe.summary.avgRamPercent }}%</div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              v-for="srv in store.probe.servers"
              :key="srv.id"
              class="rounded-2xl border border-border-main bg-black/15 p-4 space-y-3"
            >
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="h-2.5 w-2.5 rounded-full shrink-0" :class="srv.online ? 'bg-emerald-400' : 'bg-rose-400'" />
                  <span class="font-semibold truncate">{{ srv.name }}</span>
                  <span v-if="srv.region" class="text-[10px] px-1.5 py-0.5 rounded bg-black/25 text-text-muted">{{ srv.region }}</span>
                </div>
                <span class="text-[11px] text-text-muted truncate max-w-[140px]">{{ srv.os || '' }}</span>
              </div>

              <div class="space-y-2 text-xs">
                <div>
                  <div class="flex justify-between mb-1">
                    <span class="text-text-muted">CPU</span>
                    <span>{{ Number(srv.cpu || 0).toFixed(1) }}%</span>
                  </div>
                  <div class="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div class="h-full bg-accent transition-all" :style="{ width: `${Math.min(100, Number(srv.cpu || 0))}%` }" />
                  </div>
                </div>
                <div>
                  <div class="flex justify-between mb-1">
                    <span class="text-text-muted">RAM</span>
                    <span>{{ pct(srv.ram_used, srv.ram_total) }}% ({{ Math.round((srv.ram_used || 0)) }}/{{ Math.round((srv.ram_total || 0)) }} MB)</span>
                  </div>
                  <div class="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div class="h-full bg-emerald-400 transition-all" :style="{ width: `${pct(srv.ram_used, srv.ram_total)}%` }" />
                  </div>
                </div>
                <div>
                  <div class="flex justify-between mb-1">
                    <span class="text-text-muted">Disk</span>
                    <span>{{ pct(srv.disk_used, srv.disk_total) }}%</span>
                  </div>
                  <div class="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div class="h-full bg-amber-400 transition-all" :style="{ width: `${pct(srv.disk_used, srv.disk_total)}%` }" />
                  </div>
                </div>
              </div>

              <div class="flex items-center justify-between pt-2 border-t border-border-main text-[11px] text-text-muted">
                <span>↓ {{ fmtSpeed(srv.net_in_speed) }} · ↑ {{ fmtSpeed(srv.net_out_speed) }}</span>
                <span>CT {{ fmtPing(srv.ping_ct) }} · CU {{ fmtPing(srv.ping_cu) }} · CM {{ fmtPing(srv.ping_cm) }}</span>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
