<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Check, ExternalLink, Eye, Palette, RefreshCw, X } from 'lucide-vue-next'
import { useAppStore } from '@/stores/app'
import { applyThemeTokens } from '@/themes/applyTheme'
import type { ThemeManifestItem } from '@/types'

const emit = defineEmits<{ close: [] }>()
const store = useAppStore()
const refreshing = ref(false)
const previewingId = ref<string | null>(null)
const applyGlobal = ref(false)
const message = ref('')

onMounted(async () => {
  await store.loadThemeStore(false).catch(() => null)
})

async function refreshStore() {
  refreshing.value = true
  try {
    await store.loadThemeStore(true)
    message.value = 'Theme store manifest refreshed.'
  } catch (e) {
    message.value = e instanceof Error ? e.message : 'Failed to refresh'
  } finally {
    refreshing.value = false
  }
}

function previewTheme(theme: ThemeManifestItem) {
  if (!theme.tokens) return
  previewingId.value = theme.id
  applyThemeTokens(theme)
}

function resetPreview() {
  previewingId.value = null
  if (store.activeTheme) applyThemeTokens(store.activeTheme)
}

async function selectTheme(theme: ThemeManifestItem) {
  await store.applyTheme(theme, applyGlobal.value && store.isAdmin())
  previewingId.value = null
  message.value = `Applied "${theme.name}"${applyGlobal.value && store.isAdmin() ? ' globally' : ''}.`
}

function handleClose() {
  resetPreview()
  emit('close')
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" @click.self="handleClose">
    <div class="sp-glass w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Palette class="h-5 w-5 text-accent" />
          <div>
            <h2 class="text-lg font-semibold">Theme Store</h2>
            <p class="text-xs text-text-muted">Built-in themes + CF-Server-Monitor compatible remote theme manifest</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button v-if="previewingId" class="sp-btn sp-btn-ghost text-xs" @click="resetPreview">
            Reset Preview
          </button>
          <button class="sp-btn sp-btn-ghost text-xs" :disabled="refreshing" @click="refreshStore">
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': refreshing }" />
            Refresh
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" @click="handleClose">
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>

      <div class="overflow-y-auto p-6 space-y-6">
        <div v-if="store.isAdmin()" class="flex items-center justify-between rounded-xl border border-border-main bg-black/15 px-4 py-2.5 text-xs">
          <span class="text-text-muted">Apply selected theme globally for all users &amp; guest mode</span>
          <label class="flex items-center gap-2 cursor-pointer font-medium">
            <input v-model="applyGlobal" type="checkbox" class="accent-[var(--sp-accent)]" />
            Apply Globally
          </label>
        </div>

        <p v-if="message" class="rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">
          {{ message }}
        </p>

        <!-- Built-in Themes -->
        <section>
          <h3 class="text-xs font-semibold uppercase tracking-wider text-text-muted mb-3">
            Built-in Themes ({{ store.builtinThemes.length }})
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div
              v-for="theme in store.builtinThemes"
              :key="theme.id"
              class="rounded-2xl border p-4 transition-all"
              :class="store.activeTheme?.id === theme.id ? 'border-accent bg-accent-soft/40' : 'border-border-main bg-black/10'"
            >
              <div class="h-20 rounded-xl mb-3 flex items-end p-2.5 border border-white/10" :style="{ background: `linear-gradient(135deg, ${theme.previewColors[0]} 0%, ${theme.previewColors[1]} 65%, ${theme.previewColors[2]} 100%)` }">
                <div class="flex gap-1.5">
                  <span v-for="c in theme.previewColors" :key="c" class="h-3.5 w-3.5 rounded-full border border-white/30" :style="{ background: c }" />
                </div>
              </div>
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="font-semibold flex items-center gap-2">
                    {{ theme.name }}
                    <span class="text-[10px] uppercase px-1.5 py-0.5 rounded bg-black/25 text-text-muted">{{ theme.mode }}</span>
                  </div>
                  <p class="text-xs text-text-muted mt-1">{{ theme.description }}</p>
                </div>
              </div>
              <div class="mt-3 flex items-center justify-between gap-2">
                <span class="text-[11px] text-text-muted">v{{ theme.version }} · {{ theme.author }}</span>
                <div class="flex gap-2">
                  <button class="sp-btn sp-btn-ghost !py-1 !px-2.5 text-xs" @click="previewTheme(theme)">
                    <Eye class="h-3.5 w-3.5" />
                    Preview
                  </button>
                  <button class="sp-btn sp-btn-primary !py-1 !px-3 text-xs" @click="selectTheme(theme)">
                    <Check v-if="store.activeTheme?.id === theme.id" class="h-3.5 w-3.5" />
                    {{ store.activeTheme?.id === theme.id ? 'Active' : 'Apply' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Remote Manifest Themes (CFSM-Theme-Store) -->
        <section>
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Remote Theme Registry ({{ store.remoteThemes.length }})
            </h3>
            <a
              v-if="store.themeStoreSourceUrl"
              :href="store.themeStoreSourceUrl"
              target="_blank"
              class="text-xs text-accent hover:underline inline-flex items-center gap-1"
            >
              themes.json <ExternalLink class="h-3 w-3" />
            </a>
          </div>
          <div v-if="store.remoteThemes.length === 0" class="rounded-xl border border-dashed border-border-main p-6 text-center text-xs text-text-muted">
            No remote themes returned (registry may be offline or empty). Built-in themes work offline via Cloudflare Workers.
          </div>
          <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div
              v-for="theme in store.remoteThemes"
              :key="theme.id"
              class="rounded-2xl border border-border-main bg-black/10 p-4"
            >
              <div class="flex items-center justify-between">
                <div class="font-medium text-sm">{{ theme.name }}</div>
                <span class="text-[10px] px-2 py-0.5 rounded-full bg-black/25 text-text-muted">
                  {{ theme.compatibleWith === 'sun-panel-cf' ? 'Token Theme' : 'CFSM Ref' }}
                </span>
              </div>
              <p class="text-xs text-text-muted mt-1 line-clamp-2">{{ theme.description }}</p>
              <div class="mt-3 flex items-center justify-between text-xs">
                <span class="text-text-muted">{{ theme.author }} · v{{ theme.version }}</span>
                <div class="flex gap-2">
                  <button
                    v-if="theme.tokens"
                    class="sp-btn sp-btn-primary !py-1 !px-2.5 text-xs"
                    @click="selectTheme(theme)"
                  >
                    Apply
                  </button>
                  <a
                    v-if="theme.repoUrl"
                    :href="theme.repoUrl"
                    target="_blank"
                    class="sp-btn sp-btn-ghost !py-1 !px-2.5 text-xs"
                  >
                    Repo <ExternalLink class="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
