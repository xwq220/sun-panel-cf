<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Activity,
  Bookmark,
  Bot,
  Code2,
  Copy,
  Database,
  Download,
  Globe,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Palette,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-vue-next'
import { api } from '@/api/client'
import { useToast } from '@/composables/useToast'
import { useAppStore } from '@/stores/app'
import type { CustomSnippet, SearchEngine, SiteSetting, UploadedFileItem, UserInfo } from '@/types'
import { parseBrowserBookmarksHtml } from '@/utils/bookmarkParser'

type TabId = 'overview' | 'site' | 'search' | 'probe' | 'files' | 'backup' | 'custom' | 'users' | 'security'

const props = defineProps<{
  initialTab?: TabId
}>()

const emit = defineEmits<{ close: []; openAppearance: [] }>()
const store = useAppStore()
const toast = useToast()

const activeTab = ref<TabId>(props.initialTab || 'overview')

const POPULAR_ENGINES: Array<{ name: string; url: string }> = [
  { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  { name: '百度', url: 'https://www.baidu.com/s?wd=%s' },
  { name: 'GitHub', url: 'https://github.com/search?q=%s' },
  { name: 'Bilibili', url: 'https://search.bilibili.com/all?keyword=%s' },
  { name: '知乎', url: 'https://www.zhihu.com/search?q=%s' },
  { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  { name: 'Perplexity', url: 'https://www.perplexity.ai/search?q=%s' },
]

// --- Stats for Overview ---
const totalCardCount = computed(() =>
  Object.values(store.itemsByGroup).reduce((sum, list) => sum + list.length, 0),
)
const totalWidgetCount = computed(() =>
  Object.values(store.itemsByGroup).reduce(
    (sum, list) => sum + list.filter((i) => i.cardType === 1).length,
    0,
  ),
)

// --- Site & Panel Settings ---
const siteForm = ref<SiteSetting>({ ...store.siteSetting })
const lanProbeText = ref((store.panelConfig.lanProbeUrls || []).join('\n'))
const panelForm = ref({
  showClock: store.panelConfig.showClock ?? true,
  showSearch: store.panelConfig.showSearch ?? true,
  showProbe: store.panelConfig.showProbe ?? true,
  autoNetworkDetect: Boolean(store.panelConfig.autoNetworkDetect),
  backgroundImage: store.panelConfig.backgroundImage || '',
  backgroundVideo: store.panelConfig.backgroundVideo || '',
})

// --- Search Engines ---
const newEngine = ref({ name: '', url: '' })

// --- Probe Config ---
const probeForm = ref({ enabled: true, baseUrl: '', appPassword: '', bearerToken: '' })
const probeMeta = ref({ hasAppPassword: false, hasBearerToken: false })

// --- R2 Files & Public Gallery ---
const files = ref<UploadedFileItem[]>([])
const uploading = ref(false)
const uploadAsPublic = ref(false)

// --- Custom CSS / JS & V2 Snippets ---
const customCss = ref('')
const customJs = ref('')
const snippets = ref<CustomSnippet[]>([])
const snippetForm = ref({ id: 0, name: '', type: 'css' as 'css' | 'js', content: '', enabled: true })

// --- Users ---
const users = ref<UserInfo[]>([])
const publicUserId = ref<number | null>(null)
const newUser = ref({ username: '', name: '', password: '', role: 2 })

// --- OpenAPI / MCP & Password ---
const openApiToken = ref('')
const pwdForm = ref({ oldPassword: '', newPassword: '' })

// --- Import / Export ---
const replaceOnImport = ref(false)

const mcpEndpointUrl = computed(() => `${window.location.origin}/mcp`)
const mcpConfigJson = computed(() =>
  JSON.stringify(
    {
      mcpServers: {
        'solis-panel': {
          url: mcpEndpointUrl.value,
          headers: {
            Authorization: `Bearer ${openApiToken.value || 'YOUR_OPENAPI_TOKEN'}`,
          },
        },
      },
    },
    null,
    2,
  ),
)

const navGroups = computed(() => {
  const admin = store.isAdmin()
  return [
    {
      label: '工作台',
      items: [{ id: 'overview' as TabId, label: '系统概览', icon: LayoutDashboard }],
    },
    {
      label: '个性与内容',
      items: [
        { id: 'site' as TabId, label: '站点与主页', icon: Globe },
        { id: 'search' as TabId, label: '搜索引擎', icon: Search },
        { id: 'files' as TabId, label: 'R2 图库', icon: ImageIcon },
        ...(admin ? [{ id: 'custom' as TabId, label: '代码片段', icon: Code2 }] : []),
      ],
    },
    {
      label: '集成与系统',
      items: [
        ...(admin ? [{ id: 'probe' as TabId, label: '服务器探针', icon: Activity }] : []),
        { id: 'backup' as TabId, label: '备份与书签', icon: Bookmark },
        ...(admin ? [{ id: 'users' as TabId, label: '账号与权限', icon: Users }] : []),
        { id: 'security' as TabId, label: '安全 & MCP', icon: ShieldCheck },
      ],
    },
  ]
})

onMounted(async () => {
  await Promise.all([loadFiles(), loadOpenApi()])
  if (store.isAdmin()) {
    await Promise.all([loadProbeCfg(), loadCustomCode(), loadSnippets(), loadUsers()])
  }
})

async function saveSiteAndPanel() {
  try {
    if (store.isAdmin()) {
      await store.saveSiteSetting({ ...siteForm.value })
    }
    const probeUrls = lanProbeText.value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    store.panelConfig = {
      ...store.panelConfig,
      showClock: panelForm.value.showClock,
      showSearch: panelForm.value.showSearch,
      showProbe: panelForm.value.showProbe,
      autoNetworkDetect: panelForm.value.autoNetworkDetect,
      lanProbeUrls: probeUrls,
      backgroundImage: panelForm.value.backgroundImage.trim(),
      backgroundVideo: panelForm.value.backgroundVideo.trim(),
    }
    await store.saveUserConfig()
    toast.success('站点与主页配置已保存生效')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '保存失败')
  }
}

async function addSearchEngine(preset?: { name: string; url: string }) {
  const name = (preset ? preset.name : newEngine.value.name).trim()
  const url = (preset ? preset.url : newEngine.value.url).trim()
  if (!name || !url.includes('%s')) {
    toast.error('请填写搜索引擎名称，且 URL 必须包含 %s 占位符')
    return
  }
  if (store.searchEngineConfig.engines.some((e) => e.url === url)) {
    toast.info(`「${name}」已在搜索引擎列表中`)
    return
  }
  const engine: SearchEngine = { id: `eng_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name, url }
  store.searchEngineConfig.engines = [...store.searchEngineConfig.engines, engine]
  if (!preset) newEngine.value = { name: '', url: '' }
  await store.saveUserConfig()
  toast.success(`已添加搜索引擎「${name}」`)
}

async function removeSearchEngine(id: string) {
  if (store.searchEngineConfig.engines.length <= 1) {
    toast.error('至少需要保留一个搜索引擎')
    return
  }
  store.searchEngineConfig.engines = store.searchEngineConfig.engines.filter((e) => e.id !== id)
  if (store.searchEngineConfig.currentId === id) {
    store.searchEngineConfig.currentId = store.searchEngineConfig.engines[0].id
  }
  await store.saveUserConfig()
  toast.success('已删除搜索引擎')
}

async function setDefaultEngine(id: string) {
  store.searchEngineConfig.currentId = id
  await store.saveUserConfig()
  toast.success('已更新默认搜索引擎')
}

async function loadProbeCfg() {
  const res = await api
    .get<{ enabled: boolean; baseUrl: string; hasAppPassword: boolean; hasBearerToken: boolean }>(
      '/api/probe/config',
    )
    .catch(() => null)
  if (res?.data) {
    probeForm.value.enabled = res.data.enabled
    probeForm.value.baseUrl = res.data.baseUrl
    probeMeta.value = {
      hasAppPassword: res.data.hasAppPassword,
      hasBearerToken: res.data.hasBearerToken,
    }
  }
}

async function saveProbeCfg() {
  try {
    const payload: Record<string, unknown> = {
      enabled: probeForm.value.enabled,
      baseUrl: probeForm.value.baseUrl,
    }
    if (probeForm.value.appPassword) payload.appPassword = probeForm.value.appPassword
    if (probeForm.value.bearerToken) payload.bearerToken = probeForm.value.bearerToken
    const res = await api.post<{ reachable: boolean; serverCount: number; error?: string }>(
      '/api/probe/config',
      payload,
    )
    probeForm.value.appPassword = ''
    probeForm.value.bearerToken = ''
    await store.loadProbeSnapshot(true)
    if (res.data.reachable) {
      toast.success(`已保存并连接探针！检测到 ${res.data.serverCount} 台服务器节点`)
    } else {
      toast.error(`已保存配置：${res.data.error || '暂时无法连接到 CF-Server-Monitor'}`)
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '保存探针配置失败')
  }
}

async function loadFiles() {
  const res = await api.post<{ list: UploadedFileItem[] }>('/api/file/getList').catch(() => null)
  if (res?.data?.list) files.value = res.data.list
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const fd = new FormData()
    fd.append('imgfile', file)
    fd.append('type', '2')
    if (store.isAdmin() && uploadAsPublic.value) fd.append('isPublic', '1')
    await api.upload('/api/file/uploadImg', fd)
    await loadFiles()
    toast.success('图片已上传至 Cloudflare R2')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function toggleFilePublic(item: UploadedFileItem) {
  await api.post('/api/file/togglePublic', { id: item.id, isPublic: !item.isPublic })
  await loadFiles()
  toast.success(!item.isPublic ? '已设为公共图库' : '已设为私有图片')
}

async function deleteFile(item: UploadedFileItem) {
  const ok = await toast.confirm({
    title: '删除文件',
    message: `确定从 Cloudflare R2 中永久删除「${item.fileName}」吗？`,
    confirmText: '删除文件',
    danger: true,
  })
  if (!ok) return
  await api.post('/api/file/deletes', { ids: [item.id] })
  await loadFiles()
  toast.success('文件已删除')
}

function fmtBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function copyText(text: string) {
  navigator.clipboard?.writeText(text)
  toast.success('已复制到剪贴板')
}

async function loadCustomCode() {
  const res = await api
    .post<{ cssContent: string; jsContent: string }>('/api/panel/globalSetting/getCustomJsAndCssCode')
    .catch(() => null)
  if (res?.data) {
    customCss.value = res.data.cssContent || ''
    customJs.value = res.data.jsContent || ''
  }
}

async function saveCustomCode() {
  await api.post('/api/panel/globalSetting/saveCustomJsAndCssCode', {
    cssContent: customCss.value,
    jsContent: customJs.value,
  })
  toast.success('已保存全局自定义代码，刷新页面生效')
}

async function loadSnippets() {
  const res = await api.post<{ list: CustomSnippet[] }>('/api/panel/snippets/list').catch(() => null)
  if (res?.data?.list) snippets.value = res.data.list
}

async function saveSnippet() {
  if (!snippetForm.value.name.trim()) {
    toast.error('请填写代码片段名称')
    return
  }
  await api.post('/api/panel/snippets/save', {
    id: snippetForm.value.id || undefined,
    name: snippetForm.value.name.trim(),
    type: snippetForm.value.type,
    content: snippetForm.value.content,
    enabled: snippetForm.value.enabled,
  })
  snippetForm.value = { id: 0, name: '', type: 'css', content: '', enabled: true }
  await loadSnippets()
  toast.success('代码片段已保存')
}

async function toggleSnippet(s: CustomSnippet) {
  await api.post('/api/panel/snippets/save', { ...s, enabled: !s.enabled })
  await loadSnippets()
  toast.success(!s.enabled ? `已启用「${s.name}」` : `已停用「${s.name}」`)
}

async function deleteSnippet(s: CustomSnippet) {
  const ok = await toast.confirm({
    title: '删除代码片段',
    message: `确定删除代码片段「${s.name}」吗？`,
    confirmText: '确认删除',
    danger: true,
  })
  if (!ok) return
  await api.post('/api/panel/snippets/delete', { id: s.id })
  await loadSnippets()
  toast.success('代码片段已删除')
}

async function exportJson() {
  const res = await api.post<Record<string, unknown>>('/api/panel/config/export')
  const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `solis-panel-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('配置备份已导出')
}

async function onImportJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const json = JSON.parse(text)
    const res = await api.post<{ importedGroups: number; importedItems: number }>(
      '/api/panel/config/import',
      { ...json, replace: replaceOnImport.value },
    )
    await store.loadGroupsAndItems()
    await store.loadUserConfig()
    toast.success(`导入成功：${res.data.importedGroups} 个分组、${res.data.importedItems} 张卡片`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'JSON 备份格式无效')
  } finally {
    input.value = ''
  }
}

async function onImportBookmarksHtml(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const html = await file.text()
    const parsed = parseBrowserBookmarksHtml(html)
    if (parsed.items.length === 0) {
      toast.error('未在该 HTML 文件中解析到有效书签')
      return
    }
    const res = await api.post<{ importedGroups: number; importedItems: number }>(
      '/api/panel/config/import',
      {
        groups: parsed.groups,
        items: parsed.items,
        replace: replaceOnImport.value,
      },
    )
    await store.loadGroupsAndItems()
    toast.success(`浏览器书签导入成功：${res.data.importedGroups} 个分类、${res.data.importedItems} 条书签`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '导入书签失败')
  } finally {
    input.value = ''
  }
}

async function loadUsers() {
  const [listRes, pubRes] = await Promise.all([
    api.post<{ list: UserInfo[] }>('/api/panel/users/getList').catch(() => null),
    api.post<{ userId: number | null }>('/api/panel/users/getPublicVisitUser').catch(() => null),
  ])
  if (listRes?.data?.list) users.value = listRes.data.list
  if (pubRes?.data) publicUserId.value = pubRes.data.userId
}

async function createUser() {
  try {
    await api.post('/api/panel/users/create', newUser.value)
    newUser.value = { username: '', name: '', password: '', role: 2 }
    await loadUsers()
    toast.success('账号创建成功')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '创建账号失败')
  }
}

async function toggleUserRole(u: UserInfo) {
  try {
    await api.post('/api/panel/users/update', {
      id: u.id,
      name: u.name,
      role: u.role === 1 ? 2 : 1,
      status: u.status ?? 1,
    })
    await loadUsers()
    toast.success('已更新账号角色')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '更新角色失败')
  }
}

async function toggleUserStatus(u: UserInfo) {
  try {
    const nextStatus = (u.status ?? 1) === 1 ? 2 : 1
    await api.post('/api/panel/users/update', {
      id: u.id,
      name: u.name,
      role: u.role,
      status: nextStatus,
    })
    await loadUsers()
    toast.success(nextStatus === 2 ? '已禁用该账号并强制下线' : '已重新启用该账号')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '更新状态失败')
  }
}

async function deleteUser(u: UserInfo) {
  const ok = await toast.confirm({
    title: '删除账号',
    message: `确定永久删除账号「${u.username}」及其所有分组与卡片吗？`,
    confirmText: '确认删除',
    danger: true,
  })
  if (!ok) return
  try {
    await api.post('/api/panel/users/deletes', { userIds: [u.id] })
    await loadUsers()
    toast.success('账号已删除')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '删除账号失败')
  }
}

async function savePublicUser(id: number | null) {
  await api.post('/api/panel/users/setPublicVisitUser', { userId: id })
  publicUserId.value = id
  toast.success(id ? '已开启访客公开访问模式' : '已关闭访客模式')
}

async function loadOpenApi() {
  const res = await api
    .post<{ status: boolean; token: string }>('/api/openApi/getTokenStatusInfo')
    .catch(() => null)
  if (res?.data) openApiToken.value = res.data.token || ''
}

async function refreshOpenApi() {
  const res = await api.post<{ token: string }>('/api/openApi/refreshToken')
  openApiToken.value = res.data.token
  toast.success('已生成新的 OpenAPI / MCP 令牌')
}

async function updatePassword() {
  try {
    const res = await api.post<{ token?: string }>('/api/user/updatePassword', pwdForm.value)
    if (res.data?.token) store.updateSessionToken(res.data.token)
    pwdForm.value = { oldPassword: '', newPassword: '' }
    toast.success('密码已更新，其他设备旧令牌已全部失效')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '修改密码失败')
  }
}

async function logoutAllDevices() {
  const ok = await toast.confirm({
    title: '退出所有设备',
    message: '此操作会立即吊销当前账号在所有浏览器中的登录令牌，需要重新登录。',
    confirmText: '全部退出',
    danger: true,
  })
  if (!ok) return
  await store.logout(true)
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-5 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-modal flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden md:flex-row">
      <!-- Left Desktop Navigation Sidebar -->
      <aside class="flex shrink-0 flex-col border-b border-border-main bg-black/15 md:w-56 md:border-b-0 md:border-r">
        <div class="flex items-center justify-between border-b border-border-main px-5 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Settings class="h-4 w-4" />
            </div>
            <div>
              <div class="text-sm font-semibold text-text-main">后台管理</div>
              <div class="font-mono text-[10px] text-text-muted">v{{ store.appVersion }}</div>
            </div>
          </div>
          <button class="sp-btn sp-btn-ghost !p-1.5 md:hidden" @click="emit('close')">
            <X class="h-4 w-4" />
          </button>
        </div>

        <!-- Mobile Horizontal Tabs / Desktop Vertical Sidebar -->
        <nav class="flex gap-1 overflow-x-auto p-2.5 md:flex-1 md:flex-col md:gap-4 md:overflow-y-auto md:p-3">
          <div v-for="section in navGroups" :key="section.label" class="flex gap-1 md:flex-col md:gap-1">
            <div class="hidden px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted md:block">
              {{ section.label }}
            </div>
            <button
              v-for="item in section.items"
              :key="item.id"
              type="button"
              class="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition"
              :class="
                activeTab === item.id
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-muted hover:bg-black/15 hover:text-text-main'
              "
              @click="activeTab = item.id"
            >
              <component :is="item.icon" class="h-4 w-4 shrink-0" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </nav>

        <!-- Current User Card at Bottom (Desktop) -->
        <div class="hidden border-t border-border-main p-3 md:block">
          <div class="flex items-center gap-2.5 rounded-xl bg-black/15 px-3 py-2">
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
              {{ (store.user?.name || store.user?.username || 'A').slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="truncate text-xs font-medium text-text-main">{{ store.user?.name || 'Admin' }}</div>
              <div class="truncate text-[10px] text-text-muted">{{ store.user?.role === 1 ? '管理员' : '普通用户' }}</div>
            </div>
          </div>
        </div>
      </aside>

      <!-- Right Scrollable Main Pane -->
      <div class="flex min-w-0 flex-1 flex-col overflow-hidden">
        <!-- Pane Top Header (Desktop Close Button) -->
        <div class="hidden items-center justify-between border-b border-border-main px-6 py-4 md:flex">
          <div class="text-sm font-semibold text-text-main">
            {{
              navGroups
                .flatMap((g) => g.items)
                .find((i) => i.id === activeTab)?.label || '系统设置'
            }}
          </div>
          <button class="sp-btn sp-btn-ghost !p-1.5" aria-label="关闭后台" @click="emit('close')">
            <X class="h-4 w-4" />
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-5 sm:p-6">
          <!-- Tab 0: System Overview Dashboard -->
          <div v-if="activeTab === 'overview'" class="space-y-6">
            <div class="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
              <div class="sp-panel-section p-4">
                <div class="text-xs text-text-muted">导航分组</div>
                <div class="mt-1.5 text-2xl font-bold tabular-nums text-text-main">{{ store.groups.length }}</div>
              </div>
              <div class="sp-panel-section p-4">
                <div class="text-xs text-text-muted">卡片总数</div>
                <div class="mt-1.5 text-2xl font-bold tabular-nums text-accent">{{ totalCardCount }}</div>
              </div>
              <div class="sp-panel-section p-4">
                <div class="text-xs text-text-muted">微应用小部件</div>
                <div class="mt-1.5 text-2xl font-bold tabular-nums text-emerald-400">{{ totalWidgetCount }}</div>
              </div>
              <div class="sp-panel-section p-4">
                <div class="text-xs text-text-muted">当前主题</div>
                <div class="mt-1.5 truncate text-base font-semibold text-text-main">
                  {{ store.activeTheme?.name || 'Solis Dawn' }}
                </div>
              </div>
            </div>

            <!-- Cloudflare Runtime Bindings -->
            <div class="sp-panel-section space-y-3 p-4">
              <div class="flex items-center gap-2 text-xs font-semibold text-text-main">
                <Database class="h-4 w-4 text-accent" /> Cloudflare Workers 运行环境与资源绑定
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-muted">D1 数据库</span>
                  <span class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                    已连接 · 自动迁移
                  </span>
                </div>
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-muted">R2 对象存储</span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                    :class="
                      store.bindings.r2
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-400'
                    "
                  >
                    {{ store.bindings.r2 ? '已绑定图床' : '可选未绑定' }}
                  </span>
                </div>
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-muted">KV 边缘缓存</span>
                  <span class="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                    {{ store.bindings.kv ? '已启用 KV' : 'Cache API 降级' }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Quick Shortcuts -->
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                class="sp-panel-section flex items-center gap-3 p-4 text-left transition hover:border-accent"
                @click="emit('openAppearance')"
              >
                <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Palette class="h-5 w-5" />
                </div>
                <div>
                  <div class="text-xs font-semibold text-text-main">打开外观工坊</div>
                  <div class="mt-0.5 text-[11px] text-text-muted">切换 8 套主题与卡片风格</div>
                </div>
              </button>
              <button
                type="button"
                class="sp-panel-section flex items-center gap-3 p-4 text-left transition hover:border-accent"
                @click="activeTab = 'backup'"
              >
                <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Bookmark class="h-5 w-5" />
                </div>
                <div>
                  <div class="text-xs font-semibold text-text-main">导入浏览器书签</div>
                  <div class="mt-0.5 text-[11px] text-text-muted">一键迁移 Chrome/Edge 书签</div>
                </div>
              </button>
              <button
                type="button"
                class="sp-panel-section flex items-center gap-3 p-4 text-left transition hover:border-accent"
                @click="activeTab = 'security'"
              >
                <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Bot class="h-5 w-5" />
                </div>
                <div>
                  <div class="text-xs font-semibold text-text-main">AI MCP 接入</div>
                  <div class="mt-0.5 text-[11px] text-text-muted">通过 AI 对话管理导航卡片</div>
                </div>
              </button>
            </div>
          </div>

          <!-- Tab 1: Site & Home Personalization -->
          <div v-else-if="activeTab === 'site'" class="max-w-3xl space-y-5">
            <div v-if="store.isAdmin()" class="sp-panel-section space-y-4 p-4 sm:p-5">
              <div class="text-sm font-semibold text-text-main">全站品牌与登录页定制</div>
              <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-text-muted">站点标题（自动注入 HTML Title）</label>
                  <input v-model="siteForm.title" class="sp-input text-xs" placeholder="Solis-Panel" />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-text-muted">站点 Favicon 图标 URL</label>
                  <input v-model="siteForm.faviconUrl" class="sp-input text-xs" placeholder="/favicon.svg 或 https://..." />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-text-muted">登录页自定义背景图 URL</label>
                  <input v-model="siteForm.loginBgUrl" class="sp-input text-xs" placeholder="https://... 或 /uploads/..." />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-text-muted">页脚文案 / ICP 备案号</label>
                  <input v-model="siteForm.footerText" class="sp-input text-xs" placeholder="例如：Powered by Cloudflare Workers" />
                </div>
              </div>

              <div class="grid grid-cols-1 gap-3 border-t border-border-main pt-3.5 sm:grid-cols-2 sm:items-center">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div class="font-medium text-text-main">Cloudflare Turnstile 人机验证</div>
                    <div class="text-[11px] text-text-muted">需同时在环境变量配置 <code>TURNSTILE_SECRET_KEY</code></div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="siteForm.isEnableLoginCaptcha"
                    @click="siteForm.isEnableLoginCaptcha = !siteForm.isEnableLoginCaptcha"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
                <input
                  v-model="siteForm.turnstileSiteKey"
                  class="sp-input text-xs"
                  placeholder="Turnstile Site Key（公钥）"
                />
              </div>
            </div>

            <div class="sp-panel-section space-y-4 p-4 sm:p-5">
              <div class="text-sm font-semibold text-text-main">主页模块、智能网选与自定义壁纸</div>

              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-main">显示顶部时钟与问候</span>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="panelForm.showClock"
                    @click="panelForm.showClock = !panelForm.showClock"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-main">显示 Spotlight 混合搜索栏</span>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="panelForm.showSearch"
                    @click="panelForm.showSearch = !panelForm.showSearch"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
                <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                  <span class="text-text-main">显示顶栏服务器探针状态</span>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="panelForm.showProbe"
                    @click="panelForm.showProbe = !panelForm.showProbe"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
                <div class="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-xs">
                  <span class="font-medium text-emerald-400">智能网选（自动检测内网）</span>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="panelForm.autoNetworkDetect"
                    @click="panelForm.autoNetworkDetect = !panelForm.autoNetworkDetect"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
              </div>

              <div v-if="panelForm.autoNetworkDetect">
                <label class="mb-1 block text-xs text-text-muted">
                  内网探测地址（每行一个；留空则自动探测卡片中填写的内网地址）
                </label>
                <textarea
                  v-model="lanProbeText"
                  rows="2"
                  class="sp-input font-mono text-xs"
                  placeholder="http://192.168.1.1&#10;http://nas.local:5000"
                />
              </div>

              <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-text-muted">自定义静态背景图 URL</label>
                  <input v-model="panelForm.backgroundImage" class="sp-input text-xs" placeholder="https://... 或 /uploads/..." />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-text-muted">动态视频壁纸 URL（MP4 / WebM）</label>
                  <input v-model="panelForm.backgroundVideo" class="sp-input text-xs" placeholder="https://cdn.example.com/bg.mp4" />
                </div>
              </div>
            </div>

            <button class="sp-btn sp-btn-primary text-xs" @click="saveSiteAndPanel">保存站点与主页配置</button>
          </div>

          <!-- Tab 2: Unlimited Search Engines + One-Click Presets -->
          <div v-else-if="activeTab === 'search'" class="max-w-3xl space-y-5">
            <div class="sp-panel-section space-y-3 p-4">
              <div class="text-xs font-semibold text-text-main">一键添加常用搜索引擎</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="preset in POPULAR_ENGINES"
                  :key="preset.name"
                  type="button"
                  class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs"
                  @click="addSearchEngine(preset)"
                >
                  <Plus class="h-3 w-3 text-accent" /> {{ preset.name }}
                </button>
              </div>
            </div>

            <div class="sp-panel-section space-y-3 p-4">
              <div class="text-xs font-semibold text-text-main">自定义添加搜索引擎（无数量限制）</div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-5">
                <input v-model="newEngine.name" class="sp-input text-xs sm:col-span-1" placeholder="引擎名称" />
                <input
                  v-model="newEngine.url"
                  class="sp-input text-xs sm:col-span-3"
                  placeholder="https://www.google.com/search?q=%s"
                />
                <button class="sp-btn sp-btn-primary text-xs" @click="addSearchEngine()">
                  <Plus class="h-3.5 w-3.5" /> 添加
                </button>
              </div>
            </div>

            <div class="space-y-2">
              <div
                v-for="eng in store.searchEngineConfig.engines"
                :key="eng.id"
                class="sp-panel-section flex items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 font-semibold text-text-main">
                    <span>{{ eng.name }}</span>
                    <span
                      v-if="store.searchEngineConfig.currentId === eng.id"
                      class="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] text-accent"
                    >
                      默认引擎
                    </span>
                  </div>
                  <div class="mt-0.5 truncate font-mono text-[11px] text-text-muted">{{ eng.url }}</div>
                </div>
                <div class="flex gap-1.5">
                  <button
                    v-if="store.searchEngineConfig.currentId !== eng.id"
                    class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-[11px]"
                    @click="setDefaultEngine(eng.id)"
                  >
                    设为默认
                  </button>
                  <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" @click="removeSearchEngine(eng.id)">
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tab 3: Probe -->
          <div v-else-if="activeTab === 'probe'" class="max-w-xl space-y-4">
            <div class="sp-panel-section space-y-4 p-5">
              <div class="flex items-center justify-between">
                <div>
                  <div class="text-sm font-semibold text-text-main">CF-Server-Monitor 探针集成</div>
                  <div class="mt-0.5 text-xs text-text-muted">复用原生 /api/servers 与历史曲线接口，自动边缘缓存</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  class="sp-switch"
                  :data-checked="probeForm.enabled"
                  @click="probeForm.enabled = !probeForm.enabled"
                >
                  <span class="sp-switch-thumb" />
                </button>
              </div>

              <div>
                <label class="mb-1 block text-xs text-text-muted">CF-Server-Monitor 访问地址</label>
                <input v-model="probeForm.baseUrl" class="sp-input text-xs" placeholder="https://status.example.com" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">
                  X-App-Password（推荐只读凭证）
                  <span v-if="probeMeta.hasAppPassword" class="text-emerald-400"> · 已配置</span>
                </label>
                <input v-model="probeForm.appPassword" type="password" class="sp-input text-xs" placeholder="留空表示保持原有配置" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">
                  Bearer JWT Token（可选替代方案）
                  <span v-if="probeMeta.hasBearerToken" class="text-emerald-400"> · 已配置</span>
                </label>
                <input v-model="probeForm.bearerToken" type="password" class="sp-input text-xs" placeholder="留空表示保持原有配置" />
              </div>
              <button class="sp-btn sp-btn-primary text-xs" @click="saveProbeCfg">保存并测试连接</button>
            </div>
          </div>

          <!-- Tab 4: R2 Gallery -->
          <div v-else-if="activeTab === 'files'" class="space-y-4">
            <div class="sp-panel-section flex flex-wrap items-center justify-between gap-3 p-4">
              <div class="flex items-center gap-2.5 text-xs">
                <HardDrive class="h-4 w-4 text-accent" />
                <div>
                  <div class="font-medium text-text-main">Cloudflare R2 图床与公共图库</div>
                  <div class="text-[11px] text-text-muted">
                    {{
                      store.bindings.r2
                        ? '已绑定 BUCKET，支持安全沙箱输出（/uploads/*）'
                        : '当前未绑定 R2，仍可使用内置自托管品牌图标、Iconify 在线图标与外链图片'
                    }}
                  </div>
                </div>
              </div>
              <div class="flex items-center gap-3">
                <div v-if="store.isAdmin()" class="flex items-center gap-2 text-xs text-text-muted">
                  <span>上传为公共图库</span>
                  <button
                    type="button"
                    role="switch"
                    class="sp-switch"
                    :data-checked="uploadAsPublic"
                    @click="uploadAsPublic = !uploadAsPublic"
                  >
                    <span class="sp-switch-thumb" />
                  </button>
                </div>
                <label class="sp-btn sp-btn-primary cursor-pointer text-xs">
                  <Upload class="h-3.5 w-3.5" />
                  {{ uploading ? '上传中...' : '上传图片' }}
                  <input type="file" accept="image/*" class="hidden" @change="onFileSelected" />
                </label>
              </div>
            </div>

            <div
              v-if="files.length === 0"
              class="rounded-2xl border border-dashed border-border-strong p-10 text-center text-xs text-text-muted"
            >
              暂无已上传图片。
            </div>
            <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div v-for="f in files" :key="f.id" class="sp-panel-section space-y-2 p-2.5">
                <div class="relative">
                  <img :src="f.src" :alt="f.fileName" class="h-24 w-full rounded-xl bg-black/20 object-contain p-1" />
                  <span
                    v-if="f.isPublic"
                    class="absolute left-1.5 top-1.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-slate-950"
                  >
                    公共
                  </span>
                </div>
                <div class="flex items-center justify-between gap-1 text-[11px]">
                  <span class="truncate text-text-main">{{ f.fileName }}</span>
                  <span class="shrink-0 font-mono text-[10px] text-text-muted">{{ fmtBytes(f.size) }}</span>
                </div>
                <div class="flex gap-1">
                  <button class="sp-btn sp-btn-ghost flex-1 !py-1 text-[11px]" @click="copyText(f.src)">
                    <Copy class="h-3 w-3" /> 复制
                  </button>
                  <button
                    v-if="store.isAdmin()"
                    class="sp-btn sp-btn-ghost !px-2 !py-1 text-[10px]"
                    @click="toggleFilePublic(f)"
                  >
                    {{ f.isPublic ? '私有' : '公开' }}
                  </button>
                  <button
                    v-if="f.isOwner || store.isAdmin()"
                    class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400"
                    @click="deleteFile(f)"
                  >
                    <Trash2 class="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tab 5: Backup & Browser Bookmark Import -->
          <div v-else-if="activeTab === 'backup'" class="max-w-2xl space-y-4">
            <div class="sp-panel-section space-y-3 p-5">
              <div class="text-sm font-semibold text-text-main">导出完整 JSON 备份</div>
              <p class="text-xs text-text-muted">打包导出所有分组、卡片、小部件、主页设置与搜索引擎清单。</p>
              <button class="sp-btn sp-btn-primary text-xs" @click="exportJson">
                <Download class="h-3.5 w-3.5" /> 导出 JSON 备份
              </button>
            </div>

            <div class="sp-panel-section space-y-4 p-5">
              <div class="text-sm font-semibold text-text-main">导入配置或浏览器书签</div>
              <div class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-3.5 py-2.5 text-xs">
                <span class="text-text-muted">导入前清空并覆盖现有分组与卡片</span>
                <button
                  type="button"
                  role="switch"
                  class="sp-switch"
                  :data-checked="replaceOnImport"
                  @click="replaceOnImport = !replaceOnImport"
                >
                  <span class="sp-switch-thumb" />
                </button>
              </div>
              <div class="flex flex-wrap gap-2.5">
                <label class="sp-btn sp-btn-ghost cursor-pointer text-xs">
                  <Upload class="h-3.5 w-3.5" /> 导入 JSON 备份（兼容原版 Sun-Panel）
                  <input type="file" accept="application/json,.json" class="hidden" @change="onImportJson" />
                </label>
                <label class="sp-btn sp-btn-primary cursor-pointer text-xs">
                  <Bookmark class="h-3.5 w-3.5" /> 导入浏览器书签 (.html)
                  <input type="file" accept=".html,.htm,text/html" class="hidden" @change="onImportBookmarksHtml" />
                </label>
              </div>
              <p class="text-[11px] text-text-muted">
                支持 Chrome / Edge / Firefox 导出的标准 HTML 书签文件，浏览器本地解析文件夹层级并自动匹配网站图标。
              </p>
            </div>
          </div>

          <!-- Tab 6: V2 Snippets + Global Custom Code -->
          <div v-else-if="activeTab === 'custom'" class="space-y-5">
            <div class="sp-panel-section space-y-3 p-5">
              <div class="text-sm font-semibold text-text-main">代码片段管理器（支持多条独立开关）</div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input v-model="snippetForm.name" class="sp-input text-xs sm:col-span-2" placeholder="片段名称，如：隐藏滚动条" />
                <select v-model="snippetForm.type" class="sp-input text-xs">
                  <option value="css" class="bg-slate-900 text-slate-100">CSS 样式片段</option>
                  <option value="js" class="bg-slate-900 text-slate-100">JS 脚本片段</option>
                </select>
                <button class="sp-btn sp-btn-primary text-xs" @click="saveSnippet">
                  <Plus class="h-3.5 w-3.5" /> {{ snippetForm.id ? '更新片段' : '保存片段' }}
                </button>
              </div>
              <textarea
                v-model="snippetForm.content"
                rows="4"
                class="sp-input font-mono text-xs"
                placeholder="在此编写 CSS 或 JavaScript 代码..."
              />

              <div v-if="snippets.length > 0" class="space-y-2 pt-2">
                <div
                  v-for="s in snippets"
                  :key="s.id"
                  class="flex items-center justify-between rounded-xl border border-border-main bg-black/15 px-3.5 py-2.5 text-xs"
                >
                  <div class="flex items-center gap-2">
                    <span class="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-accent">
                      {{ s.type }}
                    </span>
                    <span class="font-medium text-text-main">{{ s.name }}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <button
                      class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-[11px]"
                      @click="snippetForm = { id: s.id, name: s.name, type: s.type, content: s.content, enabled: s.enabled }"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      role="switch"
                      class="sp-switch"
                      :data-checked="s.enabled"
                      @click="toggleSnippet(s)"
                    >
                      <span class="sp-switch-thumb" />
                    </button>
                    <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" @click="deleteSnippet(s)">
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div class="sp-panel-section space-y-3 p-5">
              <div class="text-sm font-semibold text-text-main">全局原始 CSS / JS</div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">全局 CSS（/custom/index.css）</label>
                <textarea v-model="customCss" rows="4" class="sp-input font-mono text-xs" placeholder="/* Custom CSS */" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">全局 JavaScript（/custom/index.js）</label>
                <textarea v-model="customJs" rows="4" class="sp-input font-mono text-xs" placeholder="// Custom JS" />
              </div>
              <button class="sp-btn sp-btn-primary text-xs" @click="saveCustomCode">保存全局自定义代码</button>
            </div>
          </div>

          <!-- Tab 7: Multi-Account Management -->
          <div v-else-if="activeTab === 'users'" class="space-y-5">
            <div class="sp-panel-section flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div class="text-sm font-semibold text-text-main">访客公开访问账号</div>
                <div class="text-xs text-text-muted">未登录用户访问首页时展示指定账号的非私有分组</div>
              </div>
              <select
                :value="publicUserId ?? ''"
                class="sp-input text-xs sm:w-64"
                @change="savePublicUser(($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null)"
              >
                <option value="" class="bg-slate-900 text-slate-100">关闭访客模式（必须登录）</option>
                <option v-for="u in users" :key="u.id" :value="u.id" class="bg-slate-900 text-slate-100">
                  {{ u.name || u.username }} ({{ u.username }})
                </option>
              </select>
            </div>

            <div class="sp-panel-section space-y-3 p-4">
              <div class="text-xs font-semibold text-text-main">创建新账号</div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-5">
                <input v-model="newUser.username" class="sp-input text-xs" placeholder="用户名 / 邮箱" />
                <input v-model="newUser.name" class="sp-input text-xs" placeholder="显示昵称" />
                <input v-model="newUser.password" type="password" class="sp-input text-xs" placeholder="初始密码（≥6位）" />
                <select v-model="newUser.role" class="sp-input text-xs">
                  <option :value="2" class="bg-slate-900 text-slate-100">普通用户</option>
                  <option :value="1" class="bg-slate-900 text-slate-100">管理员</option>
                </select>
                <button class="sp-btn sp-btn-primary text-xs" @click="createUser">
                  <Plus class="h-3.5 w-3.5" /> 创建账号
                </button>
              </div>
            </div>

            <div class="space-y-2">
              <div
                v-for="u in users"
                :key="u.id"
                class="sp-panel-section flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div class="flex items-center gap-3">
                  <div class="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
                    {{ (u.name || u.username).slice(0, 1).toUpperCase() }}
                  </div>
                  <div>
                    <div class="font-semibold text-text-main">
                      {{ u.name || u.username }}
                      <span class="font-normal text-text-muted">({{ u.username }})</span>
                    </div>
                    <div class="mt-0.5 flex items-center gap-2 text-[11px]">
                      <span class="rounded bg-black/20 px-1.5 py-0.5 text-text-muted">
                        {{ u.role === 1 ? '管理员' : '普通用户' }}
                      </span>
                      <span :class="(u.status ?? 1) === 1 ? 'text-emerald-400' : 'text-rose-400'">
                        ● {{ (u.status ?? 1) === 1 ? '正常' : '已禁用' }}
                      </span>
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-[11px]" @click="toggleUserRole(u)">
                    {{ u.role === 1 ? '降为普通用户' : '设为管理员' }}
                  </button>
                  <button class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-[11px]" @click="toggleUserStatus(u)">
                    {{ (u.status ?? 1) === 1 ? '禁用' : '启用' }}
                  </button>
                  <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" @click="deleteUser(u)">
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tab 8: Security, OpenAPI & Remote MCP -->
          <div v-else-if="activeTab === 'security'" class="max-w-2xl space-y-5">
            <div class="sp-panel-section space-y-3 p-5">
              <div class="flex items-center gap-2 text-sm font-semibold text-text-main">
                <KeyRound class="h-4 w-4 text-accent" /> OpenAPI / MCP 访问令牌
              </div>
              <div class="flex gap-2">
                <input :value="openApiToken || '尚未生成'" readonly class="sp-input font-mono text-xs" />
                <button v-if="openApiToken" class="sp-btn sp-btn-ghost text-xs" @click="copyText(openApiToken)">
                  <Copy class="h-3.5 w-3.5" />
                </button>
                <button class="sp-btn sp-btn-primary shrink-0 text-xs" @click="refreshOpenApi">生成 / 重置</button>
              </div>
            </div>

            <div class="sp-panel-section space-y-3 p-5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2 text-sm font-semibold text-text-main">
                  <Bot class="h-4 w-4 text-accent" /> AI Remote MCP Server 接入配置
                </div>
                <button class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs" @click="copyText(mcpConfigJson)">
                  <Copy class="h-3.5 w-3.5" /> 复制配置
                </button>
              </div>
              <p class="text-xs text-text-muted">
                在支持 Streamable HTTP MCP 的 AI 客户端中粘贴下方配置，即可用自然语言管理分组、增删卡片和查探针状态。
              </p>
              <pre class="overflow-x-auto rounded-xl border border-border-main bg-black/30 p-3.5 font-mono text-[11px] text-text-main">{{ mcpConfigJson }}</pre>
            </div>

            <div class="sp-panel-section space-y-3 p-5">
              <div class="flex items-center gap-2 text-sm font-semibold text-text-main">
                <ShieldCheck class="h-4 w-4 text-emerald-400" /> 修改登录密码与会话管理
              </div>
              <input v-model="pwdForm.oldPassword" type="password" class="sp-input text-xs" placeholder="当前密码" />
              <input v-model="pwdForm.newPassword" type="password" class="sp-input text-xs" placeholder="新密码（至少 6 位）" />
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button class="sp-btn sp-btn-primary text-xs" @click="updatePassword">保存新密码</button>
                <button class="sp-btn sp-btn-ghost text-xs text-rose-400" @click="logoutAllDevices">
                  <LogOut class="h-3.5 w-3.5" /> 强制退出所有设备
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
