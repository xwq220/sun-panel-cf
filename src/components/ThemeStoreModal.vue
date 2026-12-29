<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  GitBranch,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-vue-next'
import { useAppStore } from '@/stores/app'
import { applyThemeOptions, applyThemeTokens } from '@/themes/applyTheme'
import type { ThemeManifestItem, ThemeVersionItem } from '@/types'

const emit = defineEmits<{ close: [] }>()
const store = useAppStore()

const loading = ref(false)
const refreshing = ref(false)
const previewingId = ref<string | null>(null)
const applyingId = ref<string | null>(null)
const applyGlobal = ref(false)
const activeCategory = ref<'all' | 'builtin' | 'remote'>('all')
const searchQuery = ref('')
const sortByStars = ref(false)
const customExpanded = ref(false)
const customThemeUrl = ref('')
const customStoreUrlInput = ref('')
const message = ref('')
const errorMessage = ref('')

const selectedVersionIdx = reactive<Record<string, number>>({})
const loadedVersions = reactive<Record<string, ThemeVersionItem[]>>({})
const loadingVersions = reactive<Record<string, boolean>>({})
const brokenCovers = reactive<Record<string, boolean>>({})

onMounted(async () => {
  loading.value = true
  try {
    await store.loadThemeStore(false)
    customStoreUrlInput.value = store.customThemeStoreUrl || ''
    customThemeUrl.value = store.activeExternalThemeUrl || ''
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : '加载主题商店失败，请稍后重试'
  } finally {
    loading.value = false
  }
})

function setStatus(okMsg = '', errMsg = '') {
  message.value = okMsg
  errorMessage.value = errMsg
}

function getThemeVersions(theme: ThemeManifestItem): ThemeVersionItem[] {
  return loadedVersions[theme.id] || theme.versions || []
}

function getSelectedVersion(theme: ThemeManifestItem): ThemeVersionItem | null {
  const list = getThemeVersions(theme)
  if (!list.length) return null
  const idx = selectedVersionIdx[theme.id] ?? 0
  return list[idx] || list[0] || null
}

function getSelectedThemeUrl(theme: ThemeManifestItem): string {
  const v = getSelectedVersion(theme)
  return v?.themeUrl || theme.themeUrl || ''
}

function matchesSearch(theme: ThemeManifestItem): boolean {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return true
  const haystack = [
    theme.name,
    theme.id,
    theme.author,
    theme.description,
    ...(theme.tags || []),
    theme.repoUrl || '',
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(q)
}

const filteredBuiltinThemes = computed(() => {
  if (activeCategory.value === 'remote') return []
  return store.builtinThemes.filter(matchesSearch)
})

const filteredRemoteThemes = computed(() => {
  if (activeCategory.value === 'builtin') return []
  const list = store.remoteThemes.filter(matchesSearch)
  if (!sortByStars.value) return list
  return [...list].sort((a, b) => (b.stars || 0) - (a.stars || 0))
})

const currentThemeCard = computed(() => {
  if (store.activeExternalThemeUrl) {
    const matched = store.remoteThemes.find(
      (t) =>
        t.themeUrl === store.activeExternalThemeUrl ||
        (t.repoUrl && store.activeExternalThemeUrl.startsWith(t.repoUrl)),
    )
    const parts = store.activeExternalThemeUrl.split('/tree/')
    const refPart = parts[1]?.split('/')[0] || ''
    const commitShort = /^[a-f0-9]{40}$/i.test(refPart) ? refPart.slice(0, 7) : refPart
    return {
      name: matched?.name || '第三方 GitHub 前端主题',
      sourceLabel: 'GitHub 外部反代主题',
      commit: commitShort,
      githubUrl: matched?.repoUrl || parts[0] || store.activeExternalThemeUrl,
      cover: matched?.previewUrl || '',
      colors: matched?.previewColors || (['#0b0d12', '#151922', '#f97316'] as [string, string, string]),
      canReset: true,
    }
  }

  const active = store.activeTheme || store.builtinThemes[0]
  const isDefault =
    active?.id === 'aurora-glass' &&
    !store.themeOptions.sakuraEffect &&
    !store.themeOptions.compactCards &&
    (store.themeOptions.glassBlur ?? 14) === 14

  return {
    name: active?.name || 'Aurora Glass 极光玻璃',
    sourceLabel: active?.source === 'remote' ? '远程 Token 主题' : '内置精选主题',
    commit: '',
    githubUrl: active?.repoUrl || '',
    cover: active?.previewUrl || '',
    colors: active?.previewColors || (['#0f172a', '#1e293b', '#38bdf8'] as [string, string, string]),
    canReset: !isDefault,
  }
})

async function refreshStore() {
  refreshing.value = true
  setStatus()
  try {
    await store.loadThemeStore(true)
    setStatus('已刷新远程主题商店清单缓存。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '刷新主题商店失败')
  } finally {
    refreshing.value = false
  }
}

function previewBuiltinOrTokenTheme(theme: ThemeManifestItem) {
  if (!theme.tokens) return
  previewingId.value = theme.id
  applyThemeTokens(theme)
  setStatus(`正在实时预览「${theme.name}」，点击「应用」保存或「退出预览」还原。`)
}

function resetPreview() {
  previewingId.value = null
  if (store.activeTheme) applyThemeTokens(store.activeTheme)
  applyThemeOptions(store.themeOptions)
}

async function applyBuiltinOrTokenTheme(theme: ThemeManifestItem) {
  applyingId.value = theme.id
  setStatus()
  try {
    const isGlobal = applyGlobal.value && store.isAdmin()
    await store.applyTheme(theme, isGlobal)
    previewingId.value = null
    setStatus(`已切换主题「${theme.name}」${isGlobal ? '（全局生效）' : ''}。`)
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '切换主题失败')
  } finally {
    applyingId.value = null
  }
}

async function previewExternalTheme(themeUrl: string, id: string) {
  if (!store.isAdmin()) {
    setStatus('', '预览第三方 GitHub 前端主题需要管理员登录权限。')
    return
  }
  previewingId.value = id
  setStatus()
  try {
    const previewUrl = await store.createExternalThemePreview(themeUrl)
    window.open(previewUrl, '_blank', 'noopener,noreferrer')
    setStatus('已在新标签页打开第三方主题安全预览（如需恢复原皮可访问 /?builtin=1）。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '创建预览会话失败')
  } finally {
    previewingId.value = null
  }
}

async function applyExternalTheme(themeUrl: string, themeId: string, label: string) {
  if (!store.isAdmin()) {
    setStatus('', '启用第三方 GitHub 前端主题反代需要管理员权限。')
    return
  }
  applyingId.value = themeId
  setStatus()
  try {
    await store.applyExternalTheme(themeUrl, themeId)
    setStatus(`已全局启用外部主题「${label}」，刷新页面即可查看效果（访问 /?builtin=1 可随时切回内置原皮）。`)
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '应用外部主题失败')
  } finally {
    applyingId.value = null
  }
}

async function handleResetDefault() {
  applyingId.value = '__reset__'
  setStatus()
  try {
    await store.resetThemeToDefault(store.isAdmin())
    previewingId.value = null
    setStatus('已恢复默认内置主题（Aurora Glass）并清除外部反代配置。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '恢复默认主题失败')
  } finally {
    applyingId.value = null
  }
}

async function handleToggleSakura() {
  const next = !store.themeOptions.sakuraEffect
  try {
    await store.updateThemeOptions({ sakuraEffect: next }, applyGlobal.value && store.isAdmin())
    setStatus(next ? '已开启樱花飘落动态背景。' : '已关闭樱花飘落动态背景。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '保存外观选项失败')
  }
}

async function handleToggleCompact() {
  const next = !store.themeOptions.compactCards
  try {
    await store.updateThemeOptions({ compactCards: next }, applyGlobal.value && store.isAdmin())
    setStatus(next ? '已开启紧凑卡片圆角风格。' : '已恢复标准卡片风格。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '保存外观选项失败')
  }
}

async function handleGlassBlurChange(e: Event) {
  const val = Number((e.target as HTMLInputElement).value)
  applyThemeOptions({ ...store.themeOptions, glassBlur: val })
  try {
    await store.updateThemeOptions({ glassBlur: val }, applyGlobal.value && store.isAdmin())
  } catch {
    // non-fatal
  }
}

async function handleLoadVersions(theme: ThemeManifestItem) {
  if (!theme.repoUrl || loadingVersions[theme.id]) return
  loadingVersions[theme.id] = true
  try {
    const versions = await store.loadThemeVersions(theme.repoUrl)
    if (versions.length > 0) {
      loadedVersions[theme.id] = versions
      selectedVersionIdx[theme.id] = 0
    } else {
      setStatus('', '未能从 GitHub 获取到该主题的历史 Commit 版本。')
    }
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '加载版本列表失败')
  } finally {
    loadingVersions[theme.id] = false
  }
}

async function handleSaveStoreSource(reset = false) {
  applyingId.value = '__source__'
  setStatus()
  try {
    const target = reset ? '' : customStoreUrlInput.value.trim()
    await store.saveThemeStoreSource(target)
    customStoreUrlInput.value = store.customThemeStoreUrl || ''
    setStatus(reset ? '已恢复默认主题商店清单源并刷新。' : '已保存自定义主题商店清单源并刷新。')
  } catch (e) {
    setStatus('', e instanceof Error ? e.message : '保存商店源地址失败')
  } finally {
    applyingId.value = null
  }
}

function handleClose() {
  resetPreview()
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    @click.self="handleClose"
  >
    <div class="sp-glass flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Palette class="h-5 w-5 text-accent" />
          <div>
            <h2 class="text-lg font-semibold">主题商店与外观设置</h2>
            <p class="text-xs text-text-muted">
              内置 8 套精选风格 · 兼容 CF-Server-Monitor 主题商店清单与 GitHub 反代预览
            </p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button v-if="previewingId" class="sp-btn sp-btn-ghost text-xs" @click="resetPreview">
            <RotateCcw class="h-3.5 w-3.5" />
            退出预览
          </button>
          <button class="sp-btn sp-btn-ghost text-xs" :disabled="refreshing" @click="refreshStore">
            <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': refreshing }" />
            刷新商店
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" aria-label="关闭" @click="handleClose">
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>

      <!-- Scrollable Content -->
      <div class="space-y-5 overflow-y-auto p-6">
        <!-- 安全提示横幅（对标 CF-Server-Monitor） -->
        <div class="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
          <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div class="space-y-0.5">
            <div class="font-medium text-amber-200">第三方主题安全与防锁死提示</div>
            <p class="text-text-muted">
              内置主题与 Token 主题仅修改 CSS 变量，离线可用且零风险；若启用第三方 GitHub 完整前端反代主题，请确认来源可信。若第三方主题异常，随时访问
              <code class="rounded bg-black/30 px-1.5 py-0.5 text-amber-300">/?builtin=1</code>
              即可强制切回内置原皮。
            </p>
          </div>
        </div>

        <!-- 当前生效主题卡片（对标 CF-Server-Monitor） -->
        <div class="flex flex-wrap items-center gap-4 rounded-2xl border border-border-main bg-black/20 p-4">
          <div
            class="flex h-16 w-28 shrink-0 items-end overflow-hidden rounded-xl border border-white/10 p-2"
            :style="
              currentThemeCard.cover && !brokenCovers['__current__']
                ? undefined
                : {
                    background: `linear-gradient(135deg, ${currentThemeCard.colors[0]} 0%, ${currentThemeCard.colors[1]} 65%, ${currentThemeCard.colors[2]} 100%)`,
                  }
            "
          >
            <img
              v-if="currentThemeCard.cover && !brokenCovers['__current__']"
              :src="currentThemeCard.cover"
              :alt="currentThemeCard.name"
              class="h-full w-full object-cover"
              @error="brokenCovers['__current__'] = true"
            />
            <div v-else class="flex gap-1">
              <span
                v-for="c in currentThemeCard.colors"
                :key="c"
                class="h-3 w-3 rounded-full border border-white/30"
                :style="{ background: c }"
              />
            </div>
          </div>

          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-base font-semibold">{{ currentThemeCard.name }}</span>
              <span class="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                ● 使用中
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
              <span>{{ currentThemeCard.sourceLabel }}</span>
              <span v-if="currentThemeCard.commit" class="inline-flex items-center gap-1 font-mono text-[11px]">
                <GitBranch class="h-3 w-3" />
                {{ currentThemeCard.commit }}
              </span>
              <a
                v-if="currentThemeCard.githubUrl"
                :href="currentThemeCard.githubUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-accent hover:underline"
              >
                GitHub <ExternalLink class="h-3 w-3" />
              </a>
            </div>
          </div>

          <div v-if="currentThemeCard.canReset && store.isAuthenticated()" class="shrink-0">
            <button
              class="sp-btn sp-btn-ghost text-xs"
              :disabled="applyingId === '__reset__'"
              @click="handleResetDefault"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              恢复默认主题
            </button>
          </div>
        </div>

        <!-- 氛围与外观快捷设置（樱花特效 / 紧凑卡片 / 毛玻璃强度 / 全局应用） -->
        <div class="grid grid-cols-1 gap-3 rounded-2xl border border-border-main bg-black/15 p-4 md:grid-cols-4">
          <button
            type="button"
            class="flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition"
            :class="
              store.themeOptions.sakuraEffect
                ? 'border-pink-400/50 bg-pink-500/15 text-pink-200'
                : 'border-border-main bg-black/15 text-text-muted hover:text-text-main'
            "
            @click="handleToggleSakura"
          >
            <span class="flex items-center gap-1.5 font-medium">
              <Sparkles class="h-3.5 w-3.5 text-pink-400" />
              樱花飘落特效
            </span>
            <span class="rounded px-1.5 py-0.5 text-[10px] bg-black/30">
              {{ store.themeOptions.sakuraEffect ? '已开启' : '关闭' }}
            </span>
          </button>

          <button
            type="button"
            class="flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition"
            :class="
              store.themeOptions.compactCards
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border-main bg-black/15 text-text-muted hover:text-text-main'
            "
            @click="handleToggleCompact"
          >
            <span class="font-medium">紧凑卡片风格</span>
            <span class="rounded px-1.5 py-0.5 text-[10px] bg-black/30">
              {{ store.themeOptions.compactCards ? '已开启' : '标准' }}
            </span>
          </button>

          <div class="flex flex-col justify-center rounded-xl border border-border-main bg-black/15 px-3 py-1.5 text-xs">
            <div class="flex items-center justify-between text-[11px] text-text-muted">
              <span>毛玻璃模糊度</span>
              <span class="font-mono text-text-main">{{ store.themeOptions.glassBlur ?? 14 }}px</span>
            </div>
            <input
              type="range"
              min="0"
              max="32"
              step="2"
              :value="store.themeOptions.glassBlur ?? 14"
              class="mt-1 w-full accent-[var(--sp-accent)]"
              @change="handleGlassBlurChange"
            />
          </div>

          <label
            v-if="store.isAdmin()"
            class="flex cursor-pointer items-center justify-between rounded-xl border border-border-main bg-black/15 px-3 py-2 text-xs"
          >
            <span class="font-medium text-text-muted">应用到全站与访客</span>
            <input v-model="applyGlobal" type="checkbox" class="accent-[var(--sp-accent)]" />
          </label>
          <div
            v-else
            class="flex items-center justify-center rounded-xl border border-border-main bg-black/10 px-3 py-2 text-[11px] text-text-muted"
          >
            {{ store.isAuthenticated() ? '当前仅对个人账号生效' : '登录后可保存个人主题' }}
          </div>
        </div>

        <!-- 状态提示 -->
        <p v-if="message" class="rounded-xl bg-accent-soft px-4 py-2.5 text-xs text-accent">
          {{ message }}
        </p>
        <p v-if="errorMessage" class="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {{ errorMessage }}
        </p>

        <!-- 搜索、分类与按 Star 排序工具栏 -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-1.5 rounded-xl border border-border-main bg-black/20 p-1 text-xs">
            <button
              class="rounded-lg px-3 py-1.5 font-medium transition"
              :class="activeCategory === 'all' ? 'bg-accent text-slate-950' : 'text-text-muted hover:text-text-main'"
              @click="activeCategory = 'all'"
            >
              全部 ({{ store.builtinThemes.length + store.remoteThemes.length }})
            </button>
            <button
              class="rounded-lg px-3 py-1.5 font-medium transition"
              :class="activeCategory === 'builtin' ? 'bg-accent text-slate-950' : 'text-text-muted hover:text-text-main'"
              @click="activeCategory = 'builtin'"
            >
              内置主题 ({{ store.builtinThemes.length }})
            </button>
            <button
              class="rounded-lg px-3 py-1.5 font-medium transition"
              :class="activeCategory === 'remote' ? 'bg-accent text-slate-950' : 'text-text-muted hover:text-text-main'"
              @click="activeCategory = 'remote'"
            >
              社区商店 ({{ store.remoteThemes.length }})
            </button>
          </div>

          <div class="flex flex-1 flex-wrap items-center justify-end gap-2.5">
            <label class="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted">
              <Star class="h-3.5 w-3.5 text-amber-400" />
              <span>按 Star 排序</span>
              <input v-model="sortByStars" type="checkbox" class="accent-[var(--sp-accent)]" />
            </label>
            <div class="relative w-full sm:w-64">
              <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                v-model.trim="searchQuery"
                type="search"
                class="sp-input !py-1.5 !pl-8 text-xs"
                placeholder="搜索主题名、作者、标签..."
              />
            </div>
          </div>
        </div>

        <!-- 加载状态 -->
        <div v-if="loading" class="py-10 text-center text-xs text-text-muted">
          正在加载主题商店清单...
        </div>

        <!-- 内置精选主题 -->
        <section v-if="filteredBuiltinThemes.length > 0">
          <h3 class="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
            内置精选主题（零依赖离线可用 · {{ filteredBuiltinThemes.length }}）
          </h3>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div
              v-for="theme in filteredBuiltinThemes"
              :key="theme.id"
              class="flex flex-col rounded-2xl border p-4 transition-all"
              :class="
                !store.activeExternalThemeUrl && store.activeTheme?.id === theme.id
                  ? 'border-accent bg-accent-soft/35'
                  : 'border-border-main bg-black/15'
              "
            >
              <div
                class="relative mb-3 flex h-24 items-end justify-between rounded-xl border border-white/10 p-2.5"
                :style="{
                  background: `linear-gradient(135deg, ${theme.previewColors[0]} 0%, ${theme.previewColors[1]} 65%, ${theme.previewColors[2]} 100%)`,
                }"
              >
                <div class="flex gap-1.5">
                  <span
                    v-for="c in theme.previewColors"
                    :key="c"
                    class="h-3.5 w-3.5 rounded-full border border-white/30"
                    :style="{ background: c }"
                  />
                </div>
                <span
                  v-if="!store.activeExternalThemeUrl && store.activeTheme?.id === theme.id"
                  class="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                >
                  ● 使用中
                </span>
              </div>

              <div class="flex-1">
                <div class="flex items-center justify-between gap-2">
                  <div class="truncate text-sm font-semibold">{{ theme.name }}</div>
                  <span class="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-text-muted">
                    {{ theme.mode === 'light' ? '浅色' : '深色' }}
                  </span>
                </div>
                <div v-if="theme.tags?.length" class="mt-1.5 flex flex-wrap gap-1">
                  <span
                    v-for="tag in theme.tags"
                    :key="tag"
                    class="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px] text-text-muted"
                  >
                    {{ tag }}
                  </span>
                </div>
                <p class="mt-2 line-clamp-2 text-xs text-text-muted">{{ theme.description }}</p>
              </div>

              <div class="mt-3 flex items-center justify-between gap-2 border-t border-border-main/60 pt-3">
                <span class="text-[11px] text-text-muted">v{{ theme.version }}</span>
                <div class="flex gap-1.5">
                  <button
                    class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs"
                    @click="previewBuiltinOrTokenTheme(theme)"
                  >
                    <Eye class="h-3.5 w-3.5" />
                    预览
                  </button>
                  <button
                    class="sp-btn sp-btn-primary !px-3 !py-1 text-xs"
                    :disabled="applyingId === theme.id"
                    @click="applyBuiltinOrTokenTheme(theme)"
                  >
                    <Check
                      v-if="!store.activeExternalThemeUrl && store.activeTheme?.id === theme.id"
                      class="h-3.5 w-3.5"
                    />
                    {{ !store.activeExternalThemeUrl && store.activeTheme?.id === theme.id ? '使用中' : '应用' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 社区远程主题商店（CFSM-Theme-Store 兼容） -->
        <section v-if="activeCategory !== 'builtin'">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-text-muted">
              社区远程主题商店（{{ filteredRemoteThemes.length }} / {{ store.remoteThemes.length }}）
            </h3>
            <a
              v-if="store.themeStoreSourceUrl"
              :href="store.themeStoreSourceUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 text-xs text-accent hover:underline"
            >
              查看当前 themes.json 清单 <ExternalLink class="h-3 w-3" />
            </a>
          </div>

          <div
            v-if="filteredRemoteThemes.length === 0"
            class="rounded-2xl border border-dashed border-border-main p-6 text-center text-xs text-text-muted"
          >
            {{ searchQuery ? '没有匹配搜索条件的社区主题。' : '当前未能拉取到远程主题清单（网络受限或清单为空），内置主题仍可离线使用。' }}
          </div>

          <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div
              v-for="theme in filteredRemoteThemes"
              :key="theme.id"
              class="flex flex-col rounded-2xl border p-4 transition-all"
              :class="
                store.activeExternalThemeUrl && store.activeExternalThemeUrl === getSelectedThemeUrl(theme)
                  ? 'border-accent bg-accent-soft/35'
                  : 'border-border-main bg-black/15'
              "
            >
              <!-- 封面图 -->
              <div
                class="relative mb-3 flex h-28 items-end overflow-hidden rounded-xl border border-white/10"
                :style="{
                  background: `linear-gradient(135deg, ${theme.previewColors[0]} 0%, ${theme.previewColors[1]} 65%, ${theme.previewColors[2]} 100%)`,
                }"
              >
                <img
                  v-if="theme.previewUrl && !brokenCovers[theme.id]"
                  :src="theme.previewUrl"
                  :alt="theme.name"
                  class="h-full w-full object-cover"
                  loading="lazy"
                  @error="brokenCovers[theme.id] = true"
                />
                <span
                  v-if="typeof theme.stars === 'number' && theme.stars > 0"
                  class="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-amber-300"
                >
                  <Star class="h-3 w-3 fill-amber-300" />
                  {{ theme.stars }}
                </span>
              </div>

              <div class="flex-1 space-y-2">
                <div class="flex items-start justify-between gap-2">
                  <div class="truncate text-sm font-semibold">{{ theme.name }}</div>
                  <span
                    class="shrink-0 rounded-full px-2 py-0.5 text-[10px]"
                    :class="
                      theme.tokens
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : theme.compatibleWith === 'cfsm-theme-store'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-black/30 text-text-muted'
                    "
                    :title="
                      theme.tokens
                        ? '安全 CSS 变量主题，全版本兼容'
                        : theme.compatibleWith === 'cfsm-theme-store'
                          ? '该主题来自 CF-Server-Monitor 商店，仅建议预览或适配 Solis-Panel 接口的自定义主题'
                          : '外部 GitHub 前端反代主题'
                    "
                  >
                    {{
                      theme.tokens
                        ? 'Token 主题'
                        : theme.compatibleWith === 'cfsm-theme-store'
                          ? 'CFSM 前端主题'
                          : '前端反代'
                    }}
                  </span>
                </div>

                <div v-if="theme.tags?.length" class="flex flex-wrap gap-1">
                  <span
                    v-for="tag in theme.tags.slice(0, 4)"
                    :key="tag"
                    class="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px] text-text-muted"
                  >
                    {{ tag }}
                  </span>
                </div>

                <p class="line-clamp-2 text-xs text-text-muted">{{ theme.description }}</p>
                <div class="text-[11px] text-text-muted">作者：{{ theme.author }}</div>

                <!-- 版本选择器（对标 CF-Server-Monitor） -->
                <div v-if="getThemeVersions(theme).length > 0" class="space-y-1 pt-1">
                  <select
                    :value="selectedVersionIdx[theme.id] ?? 0"
                    class="sp-input !py-1 text-xs"
                    @change="selectedVersionIdx[theme.id] = Number(($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="(v, idx) in getThemeVersions(theme)" :key="v.commitId || idx" :value="idx">
                      {{ v.version }}{{ v.releaseDate ? ` · ${v.releaseDate}` : '' }}
                    </option>
                  </select>
                  <p v-if="getSelectedVersion(theme)?.changelog" class="line-clamp-2 text-[11px] text-text-muted">
                    {{ getSelectedVersion(theme)?.changelog }}
                  </p>
                </div>
                <div v-else-if="theme.repoUrl && !theme.tokens" class="pt-1">
                  <button
                    class="sp-btn sp-btn-ghost w-full !py-1 text-[11px]"
                    :disabled="loadingVersions[theme.id]"
                    @click="handleLoadVersions(theme)"
                  >
                    <GitBranch class="h-3 w-3" />
                    {{ loadingVersions[theme.id] ? '正在拉取 GitHub 版本...' : '拉取 GitHub 历史版本' }}
                  </button>
                </div>
              </div>

              <!-- 操作按钮 -->
              <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-border-main/60 pt-3">
                <button
                  v-if="theme.tokens"
                  class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs"
                  @click="previewBuiltinOrTokenTheme(theme)"
                >
                  <Eye class="h-3.5 w-3.5" />
                  预览
                </button>
                <button
                  v-else-if="getSelectedThemeUrl(theme)"
                  class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs"
                  :disabled="previewingId === theme.id"
                  @click="previewExternalTheme(getSelectedThemeUrl(theme), theme.id)"
                >
                  <Eye class="h-3.5 w-3.5" />
                  预览
                </button>

                <button
                  v-if="theme.tokens"
                  class="sp-btn sp-btn-primary !px-2.5 !py-1 text-xs"
                  :disabled="applyingId === theme.id"
                  @click="applyBuiltinOrTokenTheme(theme)"
                >
                  应用
                </button>
                <button
                  v-else-if="getSelectedThemeUrl(theme)"
                  class="sp-btn sp-btn-primary !px-2.5 !py-1 text-xs"
                  :disabled="applyingId === theme.id"
                  @click="applyExternalTheme(getSelectedThemeUrl(theme), theme.id, theme.name)"
                >
                  切换主题
                </button>

                <a
                  v-if="theme.repoUrl"
                  :href="theme.repoUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="sp-btn sp-btn-ghost !px-2 !py-1 text-xs"
                  title="查看 GitHub 仓库"
                >
                  <ExternalLink class="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </section>

        <!-- 折叠区：自定义 GitHub 主题 URL 与主题商店源地址（对标 CF-Server-Monitor） -->
        <div class="rounded-2xl border border-border-main bg-black/15">
          <button
            type="button"
            class="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium"
            @click="customExpanded = !customExpanded"
          >
            <span class="flex items-center gap-2">
              <ChevronDown v-if="customExpanded" class="h-4 w-4 text-accent" />
              <ChevronRight v-else class="h-4 w-4 text-text-muted" />
              <span>自定义主题 URL 与远程商店清单源（高级设置）</span>
            </span>
            <span class="text-[11px] text-text-muted">支持 GitHub 仓库反代与自建 themes.json</span>
          </button>

          <div v-if="customExpanded" class="space-y-4 border-t border-border-main/60 p-4 text-xs">
            <!-- 自定义 GitHub 主题 URL -->
            <div class="space-y-2">
              <label class="block font-medium text-text-main">自定义第三方 GitHub 主题 URL</label>
              <p class="text-[11px] text-text-muted">
                格式：<code>https://github.com/作者/仓库名/tree/分支名或CommitID</code>（仓库根目录需包含
                <code>index.html</code> 与 <code>assets/</code>）。
              </p>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model.trim="customThemeUrl"
                  type="text"
                  class="sp-input flex-1 text-xs"
                  placeholder="https://github.com/Author/my-solis-panel-theme/tree/main"
                />
                <button
                  class="sp-btn sp-btn-ghost shrink-0 text-xs"
                  :disabled="!customThemeUrl || previewingId === '__custom__'"
                  @click="previewExternalTheme(customThemeUrl, '__custom__')"
                >
                  <Eye class="h-3.5 w-3.5" />
                  预览
                </button>
                <button
                  class="sp-btn sp-btn-primary shrink-0 text-xs"
                  :disabled="!customThemeUrl || applyingId === '__custom__'"
                  @click="applyExternalTheme(customThemeUrl, '__custom__', '自定义 GitHub 主题')"
                >
                  应用自定义主题
                </button>
              </div>
            </div>

            <!-- 自定义主题商店源 URL -->
            <div v-if="store.isAdmin()" class="space-y-2 border-t border-border-main/50 pt-4">
              <label class="block font-medium text-text-main">自定义主题商店清单源（themes.json）</label>
              <p class="text-[11px] text-text-muted">
                可替换为您自己维护的 <code>themes.json</code>（兼容 <code>{"schema":1,"themes":[...]}</code>
                格式，支持 CSS Token 主题与 GitHub 反代主题）。留空保存即恢复默认源。
              </p>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model.trim="customStoreUrlInput"
                  type="url"
                  class="sp-input flex-1 text-xs"
                  placeholder="https://raw.githubusercontent.com/your-org/solis-panel-themes/main/themes.json"
                />
                <button
                  class="sp-btn sp-btn-primary shrink-0 text-xs"
                  :disabled="applyingId === '__source__'"
                  @click="handleSaveStoreSource(false)"
                >
                  保存并刷新
                </button>
                <button
                  class="sp-btn sp-btn-ghost shrink-0 text-xs"
                  :disabled="applyingId === '__source__'"
                  @click="handleSaveStoreSource(true)"
                >
                  恢复默认源
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
