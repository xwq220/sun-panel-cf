<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  Check,
  Image as ImageIcon,
  LayoutGrid,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Moon,
  X,
} from 'lucide-vue-next'
import { useToast } from '@/composables/useToast'
import { useAppStore } from '@/stores/app'
import { applyThemeOptions, applyThemeTokens, WALLPAPER_PRESETS } from '@/themes/applyTheme'
import type { AmbientEffect, CardStyleMode, ThemeManifestItem, ThemeOptions } from '@/types'

const emit = defineEmits<{ close: []; openSiteSettings: [] }>()
const store = useAppStore()
const toast = useToast()

type StudioTab = 'themes' | 'layout' | 'wallpaper'
const activeTab = ref<StudioTab>('themes')
const modeFilter = ref<'all' | 'dark' | 'light'>('all')
const loading = ref(false)
const applyingId = ref<string | null>(null)
const previewTheme = ref<ThemeManifestItem | null>(null)
const applyGlobal = ref(false)

onMounted(async () => {
  loading.value = true
  try {
    await store.loadThemeStore()
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '加载内置主题失败')
  } finally {
    loading.value = false
  }
})

function filteredThemes() {
  if (modeFilter.value === 'all') return store.builtinThemes
  return store.builtinThemes.filter((t) => t.mode === modeFilter.value)
}

function handlePreview(theme: ThemeManifestItem) {
  previewTheme.value = theme
  applyThemeTokens(theme)
  applyThemeOptions(store.themeOptions)
  toast.info(`正在实时预览「${theme.name}」`)
}

function exitPreview() {
  if (!previewTheme.value) return
  previewTheme.value = null
  if (store.activeTheme) applyThemeTokens(store.activeTheme)
  applyThemeOptions(store.themeOptions)
}

async function handleApplyTheme(theme: ThemeManifestItem) {
  applyingId.value = theme.id
  try {
    const isGlobal = applyGlobal.value && store.isAdmin()
    await store.applyTheme(theme, isGlobal)
    previewTheme.value = null
    toast.success(`已应用主题「${theme.name}」${isGlobal ? '（全站生效）' : ''}`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '切换主题失败')
  } finally {
    applyingId.value = null
  }
}

async function updateOption(patch: Partial<ThemeOptions>, silent = false) {
  try {
    await store.updateThemeOptions(patch, applyGlobal.value && store.isAdmin())
    if (!silent) toast.success('外观设置已保存')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '保存外观设置失败')
  }
}

async function handleReset() {
  applyingId.value = '__reset__'
  try {
    await store.resetThemeToDefault(store.isAdmin())
    previewTheme.value = null
    toast.success('已恢复默认主题「Solis Dawn」')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '恢复默认失败')
  } finally {
    applyingId.value = null
  }
}

function handleClose() {
  exitPreview()
  emit('close')
}

const CARD_STYLE_OPTIONS: Array<{ id: CardStyleMode; title: string; desc: string }> = [
  { id: 'detailed', title: '标准详卡', desc: '图标 + 标题 + 副标题描述，信息直观' },
  { id: 'minimal', title: '极简图标', desc: '居中大圆角应用图标，清爽桌面体验' },
  { id: 'compact', title: '紧凑高密', desc: '单行紧致排布，轻松容纳 50+ 常用链接' },
]

const AMBIENT_OPTIONS: Array<{ id: AmbientEffect; title: string; desc: string }> = [
  { id: 'none', title: '纯净无特效', desc: '极简零干扰，最低性能占用' },
  { id: 'aurora', title: '流动极光', desc: '柔和双色呼吸光晕，层次立体' },
  { id: 'sakura', title: '樱花飘落', desc: '轻盈花瓣缓缓飘落，氛围拉满' },
  { id: 'stars', title: '星尘微光', desc: '静谧星光微微闪烁，适配深色主题' },
]

const GRID_COL_OPTIONS: Array<{ value: 'auto' | 4 | 5 | 6; label: string }> = [
  { value: 'auto', label: '智能自适应' },
  { value: 4, label: '4 列宽卡' },
  { value: 5, label: '5 列均衡' },
  { value: 6, label: '6 列高密' },
]
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-sm"
    @click.self="handleClose"
  >
    <div class="sp-modal flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Palette class="h-5 w-5" />
          </div>
          <div>
            <h2 class="text-base font-semibold text-text-main">外观与主题工坊</h2>
            <p class="text-xs text-text-muted">8 套精雕内置主题 · 实时可视化卡片排版、毛玻璃与动态氛围定制</p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button v-if="previewTheme" class="sp-btn sp-btn-ghost text-xs" @click="exitPreview">
            <RotateCcw class="h-3.5 w-3.5" /> 退出预览
          </button>
          <button
            v-if="store.isAuthenticated()"
            class="sp-btn sp-btn-ghost text-xs"
            :disabled="applyingId === '__reset__'"
            @click="handleReset"
          >
            <RotateCcw class="h-3.5 w-3.5" /> 恢复默认
          </button>
          <button class="sp-btn sp-btn-ghost !p-2" aria-label="关闭" @click="handleClose">
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>

      <!-- Tab Bar + Admin Global Switch -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border-main bg-black/10 px-6 py-2.5">
        <div class="flex items-center gap-1.5 rounded-xl border border-border-main bg-black/15 p-1 text-xs">
          <button
            class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition"
            :class="activeTab === 'themes' ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text-main'"
            @click="activeTab = 'themes'"
          >
            <Palette class="h-3.5 w-3.5" /> 内置主题 ({{ store.builtinThemes.length }})
          </button>
          <button
            class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition"
            :class="activeTab === 'layout' ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text-main'"
            @click="activeTab = 'layout'"
          >
            <LayoutGrid class="h-3.5 w-3.5" /> 布局与氛围
          </button>
          <button
            class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition"
            :class="activeTab === 'wallpaper' ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text-main'"
            @click="activeTab = 'wallpaper'"
          >
            <ImageIcon class="h-3.5 w-3.5" /> 精选壁纸
          </button>
        </div>

        <label v-if="store.isAdmin()" class="flex cursor-pointer items-center gap-2 text-xs text-text-muted">
          <span>同步设为全站与访客默认</span>
          <button
            type="button"
            role="switch"
            class="sp-switch"
            :data-checked="applyGlobal"
            @click="applyGlobal = !applyGlobal"
          >
            <span class="sp-switch-thumb" />
          </button>
        </label>
        <span v-else class="text-[11px] text-text-muted">
          {{ store.isAuthenticated() ? '仅对当前账号生效' : '登录后可云端保存个人外观' }}
        </span>
      </div>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto p-6">
        <!-- Tab 1: Built-in Curated Themes -->
        <div v-if="activeTab === 'themes'" class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs">
              <button
                class="rounded-full border px-3 py-1 transition"
                :class="
                  modeFilter === 'all'
                    ? 'border-accent bg-accent-soft text-accent font-medium'
                    : 'border-border-main text-text-muted hover:text-text-main'
                "
                @click="modeFilter = 'all'"
              >
                全部风格
              </button>
              <button
                class="inline-flex items-center gap-1 rounded-full border px-3 py-1 transition"
                :class="
                  modeFilter === 'dark'
                    ? 'border-accent bg-accent-soft text-accent font-medium'
                    : 'border-border-main text-text-muted hover:text-text-main'
                "
                @click="modeFilter = 'dark'"
              >
                <Moon class="h-3 w-3" /> 深色沉浸
              </button>
              <button
                class="inline-flex items-center gap-1 rounded-full border px-3 py-1 transition"
                :class="
                  modeFilter === 'light'
                    ? 'border-accent bg-accent-soft text-accent font-medium'
                    : 'border-border-main text-text-muted hover:text-text-main'
                "
                @click="modeFilter = 'light'"
              >
                <Sun class="h-3 w-3" /> 浅色明亮
              </button>
            </div>
            <span class="text-[11px] text-text-muted">点击卡片可实时预览，点击「应用」持久化保存</span>
          </div>

          <div v-if="loading" class="py-12 text-center text-xs text-text-muted">正在加载主题工坊...</div>

          <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div
              v-for="theme in filteredThemes()"
              :key="theme.id"
              class="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border transition-all"
              :class="
                store.activeTheme?.id === theme.id
                  ? 'border-accent ring-1 ring-accent/40 bg-accent-soft/20'
                  : 'border-border-main bg-black/10 hover:border-border-strong'
              "
              @click="handlePreview(theme)"
            >
              <!-- Miniature Dashboard Mockup Preview -->
              <div
                class="relative flex h-32 flex-col justify-between p-3"
                :style="{ background: theme.tokens['--sp-surface'] }"
              >
                <!-- Mini Header -->
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-1.5">
                    <span class="h-2.5 w-2.5 rounded-md" :style="{ background: theme.tokens['--sp-accent'] }" />
                    <span
                      class="h-1.5 w-10 rounded-full opacity-75"
                      :style="{ background: theme.tokens['--sp-text-main'] }"
                    />
                  </div>
                  <div class="flex gap-1">
                    <span class="h-2 w-4 rounded-full" :style="{ background: theme.tokens['--sp-surface-card'], border: `1px solid ${theme.tokens['--sp-border']}` }" />
                    <span class="h-2 w-2 rounded-full" :style="{ background: theme.tokens['--sp-accent'] }" />
                  </div>
                </div>

                <!-- Mini Search Pill -->
                <div
                  class="mx-auto flex h-4 w-3/4 items-center gap-1.5 rounded-full px-2"
                  :style="{
                    background: theme.tokens['--sp-surface-card'],
                    border: `1px solid ${theme.tokens['--sp-border']}`,
                  }"
                >
                  <span class="h-1.5 w-1.5 rounded-full" :style="{ background: theme.tokens['--sp-accent'] }" />
                  <span class="h-1 w-1/2 rounded-full opacity-40" :style="{ background: theme.tokens['--sp-text-muted'] }" />
                </div>

                <!-- Mini Bento Cards -->
                <div class="grid grid-cols-3 gap-1.5">
                  <div
                    v-for="idx in 3"
                    :key="idx"
                    class="flex items-center gap-1 rounded-lg p-1.5"
                    :style="{
                      background: theme.tokens['--sp-surface-card'],
                      border: `1px solid ${theme.tokens['--sp-border']}`,
                    }"
                  >
                    <span
                      class="h-3.5 w-3.5 shrink-0 rounded"
                      :style="{
                        background: idx === 1 ? theme.tokens['--sp-accent'] : idx === 2 ? '#38bdf8' : '#10b981',
                      }"
                    />
                    <div class="flex-1 space-y-1">
                      <span class="block h-1 w-full rounded opacity-80" :style="{ background: theme.tokens['--sp-text-main'] }" />
                      <span class="block h-1 w-2/3 rounded opacity-35" :style="{ background: theme.tokens['--sp-text-muted'] }" />
                    </div>
                  </div>
                </div>

                <!-- Active Badge -->
                <span
                  v-if="store.activeTheme?.id === theme.id"
                  class="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow"
                >
                  <Check class="h-3 w-3" /> 使用中
                </span>
              </div>

              <!-- Meta & Action -->
              <div class="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <div>
                  <div class="flex items-center justify-between gap-1">
                    <span class="truncate text-sm font-semibold text-text-main">{{ theme.name }}</span>
                    <span class="shrink-0 rounded-md border border-border-main px-1.5 py-0.5 text-[10px] text-text-muted">
                      {{ theme.mode === 'light' ? '浅色' : '深色' }}
                    </span>
                  </div>
                  <div class="mt-0.5 text-[11px] font-medium text-accent">{{ theme.subtitle }}</div>
                  <p class="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-text-muted">{{ theme.description }}</p>
                </div>

                <div class="flex items-center justify-between gap-2 pt-1">
                  <div class="flex gap-1">
                    <span
                      v-for="c in theme.previewColors"
                      :key="c"
                      class="h-3.5 w-3.5 rounded-full border border-white/25"
                      :style="{ background: c }"
                    />
                  </div>
                  <button
                    type="button"
                    class="sp-btn !px-3 !py-1 text-xs"
                    :class="store.activeTheme?.id === theme.id ? 'sp-btn-ghost' : 'sp-btn-primary'"
                    :disabled="applyingId === theme.id"
                    @click.stop="handleApplyTheme(theme)"
                  >
                    {{ store.activeTheme?.id === theme.id ? '已应用' : '应用' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 2: Layout, Card Style & Ambient Effects -->
        <div v-else-if="activeTab === 'layout'" class="space-y-6">
          <!-- Card Style Selector -->
          <section class="space-y-3">
            <div class="flex items-center gap-2 text-sm font-semibold text-text-main">
              <LayoutGrid class="h-4 w-4 text-accent" /> 导航卡片呈现风格
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                v-for="opt in CARD_STYLE_OPTIONS"
                :key="opt.id"
                type="button"
                class="flex flex-col gap-3 rounded-2xl border p-4 text-left transition"
                :class="
                  (store.themeOptions.cardStyle || 'detailed') === opt.id
                    ? 'border-accent bg-accent-soft/25'
                    : 'border-border-main bg-black/10 hover:border-border-strong'
                "
                @click="updateOption({ cardStyle: opt.id })"
              >
                <!-- Mini wireframe -->
                <div class="flex h-14 items-center justify-center rounded-xl border border-border-main bg-black/15 px-3">
                  <div v-if="opt.id === 'detailed'" class="flex w-full items-center gap-2.5">
                    <span class="h-8 w-8 rounded-lg bg-accent/80" />
                    <div class="flex-1 space-y-1.5">
                      <span class="block h-2 w-2/3 rounded bg-text-main/75" />
                      <span class="block h-1.5 w-full rounded bg-text-muted/40" />
                    </div>
                  </div>
                  <div v-else-if="opt.id === 'minimal'" class="flex flex-col items-center gap-1.5">
                    <span class="h-8 w-8 rounded-xl bg-accent/80" />
                    <span class="block h-1.5 w-10 rounded bg-text-main/70" />
                  </div>
                  <div v-else class="flex w-full items-center gap-2">
                    <span class="h-5 w-5 rounded bg-accent/80" />
                    <span class="block h-2 w-1/2 rounded bg-text-main/75" />
                  </div>
                </div>
                <div>
                  <div class="text-xs font-semibold text-text-main">{{ opt.title }}</div>
                  <div class="mt-0.5 text-[11px] text-text-muted">{{ opt.desc }}</div>
                </div>
              </button>
            </div>
          </section>

          <!-- Grid Columns & Sliders -->
          <section class="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div class="sp-panel-section space-y-2.5 p-4">
              <div class="flex items-center gap-1.5 text-xs font-semibold text-text-main">
                <Sliders class="h-3.5 w-3.5 text-accent" /> 桌面端网格列数
              </div>
              <div class="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  v-for="col in GRID_COL_OPTIONS"
                  :key="String(col.value)"
                  type="button"
                  class="rounded-lg border px-2.5 py-1.5 transition"
                  :class="
                    (store.themeOptions.gridCols || 'auto') === col.value
                      ? 'border-accent bg-accent-soft text-accent font-medium'
                      : 'border-border-main text-text-muted hover:text-text-main'
                  "
                  @click="updateOption({ gridCols: col.value })"
                >
                  {{ col.label }}
                </button>
              </div>
            </div>

            <div class="sp-panel-section flex flex-col justify-between p-4">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-text-main">毛玻璃模糊度</span>
                <span class="font-mono text-accent">{{ store.themeOptions.glassBlur ?? 16 }}px</span>
              </div>
              <input
                type="range"
                min="0"
                max="32"
                step="2"
                :value="store.themeOptions.glassBlur ?? 16"
                class="my-3 w-full accent-[var(--sp-accent)]"
                @change="updateOption({ glassBlur: Number(($event.target as HTMLInputElement).value) }, true)"
              />
              <span class="text-[11px] text-text-muted">数值越大卡片越通透柔和，0px 为纯平质感</span>
            </div>

            <div class="sp-panel-section flex flex-col justify-between p-4">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-text-main">卡片圆角弧度</span>
                <span class="font-mono text-accent">{{ store.themeOptions.cardRadius ?? 16 }}px</span>
              </div>
              <input
                type="range"
                min="8"
                max="24"
                step="2"
                :value="store.themeOptions.cardRadius ?? 16"
                class="my-3 w-full accent-[var(--sp-accent)]"
                @change="updateOption({ cardRadius: Number(($event.target as HTMLInputElement).value) }, true)"
              />
              <span class="text-[11px] text-text-muted">从干练直角（8px）到柔润胶囊（24px）自由调节</span>
            </div>
          </section>

          <!-- Ambient Background Effects -->
          <section class="space-y-3">
            <div class="flex items-center gap-2 text-sm font-semibold text-text-main">
              <Sparkles class="h-4 w-4 text-accent" /> 动态氛围背景特效
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                v-for="eff in AMBIENT_OPTIONS"
                :key="eff.id"
                type="button"
                class="rounded-2xl border p-3.5 text-left transition"
                :class="
                  (store.themeOptions.ambientEffect || 'none') === eff.id
                    ? 'border-accent bg-accent-soft/25'
                    : 'border-border-main bg-black/10 hover:border-border-strong'
                "
                @click="updateOption({ ambientEffect: eff.id })"
              >
                <div class="text-xs font-semibold text-text-main">{{ eff.title }}</div>
                <div class="mt-1 text-[11px] text-text-muted">{{ eff.desc }}</div>
              </button>
            </div>
          </section>
        </div>

        <!-- Tab 3: Built-in Artistic Wallpaper Presets & Dimming -->
        <div v-else class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="text-sm font-semibold text-text-main">精选艺术渐变壁纸（零外链 · 离线秒开）</div>
              <p class="text-xs text-text-muted">也可前往后台「站点与主页」配置自定义图片或动态视频（MP4/WebM）壁纸。</p>
            </div>
            <button
              v-if="store.isAuthenticated()"
              type="button"
              class="sp-btn sp-btn-ghost text-xs"
              @click="emit('close'); emit('openSiteSettings')"
            >
              配置自定义图片 / 视频壁纸 →
            </button>
          </div>

          <div class="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <button
              v-for="wp in WALLPAPER_PRESETS"
              :key="wp.id || 'default'"
              type="button"
              class="group overflow-hidden rounded-2xl border text-left transition"
              :class="
                (store.themeOptions.wallpaperPreset || '') === wp.id
                  ? 'border-accent ring-1 ring-accent/40'
                  : 'border-border-main hover:border-border-strong'
              "
              @click="updateOption({ wallpaperPreset: wp.id })"
            >
              <div
                class="relative h-28 w-full"
                :style="{ background: wp.css || store.activeTheme?.tokens['--sp-surface'] }"
              >
                <span class="absolute left-2.5 top-2.5 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white">
                  {{ wp.tag }}
                </span>
                <span
                  v-if="(store.themeOptions.wallpaperPreset || '') === wp.id"
                  class="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg"
                >
                  <Check class="h-3.5 w-3.5" />
                </span>
              </div>
              <div class="bg-black/15 px-3.5 py-2.5 text-xs font-medium text-text-main">{{ wp.name }}</div>
            </button>
          </div>

          <div class="sp-panel-section flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div class="text-xs font-semibold text-text-main">自定义壁纸遮罩暗度</div>
              <div class="text-[11px] text-text-muted">当使用自定义图片或视频壁纸时，调整暗化遮罩以保证文字清晰可读</div>
            </div>
            <div class="flex items-center gap-3 sm:w-64">
              <input
                type="range"
                min="0"
                max="80"
                step="5"
                :value="store.themeOptions.wallpaperDim ?? 35"
                class="flex-1 accent-[var(--sp-accent)]"
                @change="updateOption({ wallpaperDim: Number(($event.target as HTMLInputElement).value) }, true)"
              />
              <span class="w-10 text-right font-mono text-xs text-accent">{{ store.themeOptions.wallpaperDim ?? 35 }}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
