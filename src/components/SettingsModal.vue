<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Bookmark,
  Bot,
  Code2,
  Copy,
  Download,
  Globe,
  KeyRound,
  LogOut,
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
import { useAppStore } from '@/stores/app'
import type { CustomSnippet, SearchEngine, SiteSetting, UploadedFileItem, UserInfo } from '@/types'
import { parseBrowserBookmarksHtml } from '@/utils/bookmarkParser'

const props = defineProps<{
  initialTab?: TabId
}>()

const emit = defineEmits<{ close: [] }>()
const store = useAppStore()

type TabId = 'site' | 'search' | 'probe' | 'files' | 'backup' | 'custom' | 'users' | 'security'
const activeTab = ref<TabId>(props.initialTab || 'site')
const notice = ref('')
const isError = ref(false)

function flash(msg: string, err = false) {
  notice.value = msg
  isError.value = err
  setTimeout(() => {
    if (notice.value === msg) notice.value = ''
  }, 4500)
}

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

// --- Search Engines (Unlimited!) ---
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
        'sun-panel-cf': {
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
    flash('站点与主页配置已保存生效。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '保存失败', true)
  }
}

async function addSearchEngine() {
  const name = newEngine.value.name.trim()
  const url = newEngine.value.url.trim()
  if (!name || !url.includes('%s')) {
    flash('请填写搜索引擎名称，且 URL 必须包含 %s 作为搜索词占位符。', true)
    return
  }
  const engine: SearchEngine = {
    id: `eng_${Date.now()}`,
    name,
    url,
  }
  store.searchEngineConfig.engines = [...store.searchEngineConfig.engines, engine]
  newEngine.value = { name: '', url: '' }
  await store.saveUserConfig()
  flash(`已添加搜索引擎「${name}」。`)
}

async function removeSearchEngine(id: string) {
  if (store.searchEngineConfig.engines.length <= 1) {
    flash('至少需要保留一个搜索引擎。', true)
    return
  }
  store.searchEngineConfig.engines = store.searchEngineConfig.engines.filter((e) => e.id !== id)
  if (store.searchEngineConfig.currentId === id) {
    store.searchEngineConfig.currentId = store.searchEngineConfig.engines[0].id
  }
  await store.saveUserConfig()
  flash('已删除搜索引擎。')
}

async function setDefaultEngine(id: string) {
  store.searchEngineConfig.currentId = id
  await store.saveUserConfig()
  flash('已更新默认搜索引擎。')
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
      flash(`已保存并成功连接探针！检测到 ${res.data.serverCount} 台服务器节点。`)
    } else {
      flash(`已保存配置。${res.data.error || '暂时无法连接到 CF-Server-Monitor。'}`, true)
    }
  } catch (e) {
    flash(e instanceof Error ? e.message : '保存探针配置失败', true)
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
    if (store.isAdmin() && uploadAsPublic.value) {
      fd.append('isPublic', '1')
    }
    await api.upload('/api/file/uploadImg', fd)
    await loadFiles()
    flash('图片已上传至 Cloudflare R2。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '上传失败', true)
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function toggleFilePublic(item: UploadedFileItem) {
  await api.post('/api/file/togglePublic', { id: item.id, isPublic: !item.isPublic })
  await loadFiles()
  flash(!item.isPublic ? '已设为公共图库（所有账号可见）。' : '已设为私有图片。')
}

async function deleteFile(id: number) {
  await api.post('/api/file/deletes', { ids: [id] })
  await loadFiles()
  flash('已从 R2 中删除文件。')
}

function copyText(text: string) {
  navigator.clipboard?.writeText(text)
  flash('已复制到剪贴板。')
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
  flash('已保存全局自定义 CSS/JS（持久化于 D1 与边缘缓存），刷新页面即可生效。')
}

async function loadSnippets() {
  const res = await api.post<{ list: CustomSnippet[] }>('/api/panel/snippets/list').catch(() => null)
  if (res?.data?.list) snippets.value = res.data.list
}

async function saveSnippet() {
  if (!snippetForm.value.name.trim()) {
    flash('请填写代码片段名称。', true)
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
  flash('代码片段已保存，刷新页面后自动注入。')
}

async function toggleSnippet(s: CustomSnippet) {
  await api.post('/api/panel/snippets/save', { ...s, enabled: !s.enabled })
  await loadSnippets()
  flash(!s.enabled ? `已启用「${s.name}」` : `已停用「${s.name}」`)
}

async function deleteSnippet(id: number) {
  await api.post('/api/panel/snippets/delete', { id })
  await loadSnippets()
  flash('已删除代码片段。')
}

async function exportJson() {
  const res = await api.post<Record<string, unknown>>('/api/panel/config/export')
  const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `sun-panel-cf-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  flash('配置备份已导出为 JSON 文件。')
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
    flash(`导入成功：共 ${res.data.importedGroups} 个分组、${res.data.importedItems} 张卡片。`)
  } catch (e) {
    flash(e instanceof Error ? e.message : 'JSON 备份格式无效', true)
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
      flash('未在该 HTML 文件中解析到有效书签链接。', true)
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
    flash(`浏览器书签导入成功：${res.data.importedGroups} 个分类、${res.data.importedItems} 条书签！`)
  } catch (e) {
    flash(e instanceof Error ? e.message : '导入书签失败', true)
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
    flash('账号创建成功。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '创建账号失败', true)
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
    flash('已更新用户角色（该用户旧登录态已自动失效）。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '更新角色失败', true)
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
    flash(nextStatus === 2 ? '已禁用该账号并立即踢出登录。' : '已重新启用该账号。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '更新状态失败', true)
  }
}

async function deleteUser(id: number) {
  try {
    await api.post('/api/panel/users/deletes', { userIds: [id] })
    await loadUsers()
    flash('账号已删除。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '删除账号失败', true)
  }
}

async function savePublicUser(id: number | null) {
  await api.post('/api/panel/users/setPublicVisitUser', { userId: id })
  publicUserId.value = id
  flash(id ? '已开启访客公开访问模式。' : '已关闭访客模式（未登录将强制跳转登录页）。')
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
  flash('已生成新的 OpenAPI / MCP 令牌。')
}

async function updatePassword() {
  try {
    const res = await api.post<{ token?: string }>('/api/user/updatePassword', pwdForm.value)
    if (res.data?.token) {
      store.updateSessionToken(res.data.token)
    }
    pwdForm.value = { oldPassword: '', newPassword: '' }
    flash('密码已更新，当前会话已无缝续期，其他设备的旧令牌已全部失效。')
  } catch (e) {
    flash(e instanceof Error ? e.message : '修改密码失败', true)
  }
}

async function logoutAllDevices() {
  await store.logout(true)
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    @click.self="emit('close')"
  >
    <div class="sp-glass flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Settings class="h-5 w-5 text-accent" />
          <div>
            <h2 class="text-lg font-semibold">系统与个性化设置</h2>
            <p class="text-[11px] text-text-muted">
              版本 {{ store.appVersion }} · 绑定状态：D1 ✓ / R2 {{ store.bindings.r2 ? '✓' : '未绑定' }} / KV
              {{ store.bindings.kv ? '✓' : '自动降级' }}
            </p>
          </div>
        </div>
        <button class="sp-btn sp-btn-ghost !p-2" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <!-- Navigation Tabs -->
      <div class="flex flex-wrap gap-1 border-b border-border-main bg-black/10 px-6 py-2 text-xs">
        <button class="sp-btn !px-3 !py-1.5" :class="activeTab === 'site' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'site'">站点与主页</button>
        <button class="sp-btn !px-3 !py-1.5" :class="activeTab === 'search' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'search'">搜索引擎</button>
        <button v-if="store.isAdmin()" class="sp-btn !px-3 !py-1.5" :class="activeTab === 'probe' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'probe'">探针设置</button>
        <button class="sp-btn !px-3 !py-1.5" :class="activeTab === 'files' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'files'">图库 (R2)</button>
        <button class="sp-btn !px-3 !py-1.5" :class="activeTab === 'backup' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'backup'">备份与书签</button>
        <button v-if="store.isAdmin()" class="sp-btn !px-3 !py-1.5" :class="activeTab === 'custom' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'custom'">代码片段</button>
        <button v-if="store.isAdmin()" class="sp-btn !px-3 !py-1.5" :class="activeTab === 'users' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'users'">多账号管理</button>
        <button class="sp-btn !px-3 !py-1.5" :class="activeTab === 'security' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'security'">安全 &amp; MCP</button>
      </div>

      <div class="flex-1 space-y-4 overflow-y-auto p-6">
        <div
          v-if="notice"
          class="rounded-lg px-3.5 py-2 text-xs"
          :class="isError ? 'bg-red-500/15 text-red-300' : 'bg-accent-soft text-accent'"
        >
          {{ notice }}
        </div>

        <!-- Tab 1: Site & Home Personalization -->
        <div v-if="activeTab === 'site'" class="max-w-3xl space-y-5">
          <div v-if="store.isAdmin()" class="space-y-3 rounded-2xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center gap-2 text-sm font-semibold">
              <Globe class="h-4 w-4 text-accent" /> 全站品牌与登录页定制（PRO 特性）
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs text-text-muted">站点标题（同步注入 HTML Title）</label>
                <input v-model="siteForm.title" class="sp-input text-xs" placeholder="Sun-Panel CF" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">站点 Favicon 图标 URL</label>
                <input v-model="siteForm.faviconUrl" class="sp-input text-xs" placeholder="/favicon.ico 或 https://..." />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">登录页自定义背景图 URL</label>
                <input v-model="siteForm.loginBgUrl" class="sp-input text-xs" placeholder="https://... 或 /uploads/..." />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">自定义页脚文案 / ICP 备案号</label>
                <input v-model="siteForm.footerText" class="sp-input text-xs" placeholder="例如：Powered by Cloudflare Workers" />
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 border-t border-border-main/50 pt-3 sm:grid-cols-2">
              <label class="flex items-center gap-2 text-xs">
                <input v-model="siteForm.isEnableLoginCaptcha" type="checkbox" class="accent-[var(--sp-accent)]" />
                启用 Cloudflare Turnstile 登录人机验证（需同时配 Secret 环境变量 <code>TURNSTILE_SECRET_KEY</code>）
              </label>
              <div>
                <input
                  v-model="siteForm.turnstileSiteKey"
                  class="sp-input text-xs"
                  placeholder="Turnstile Site Key（公钥）"
                />
              </div>
            </div>
          </div>

          <div class="space-y-3 rounded-2xl border border-border-main bg-black/15 p-4">
            <div class="text-sm font-semibold">个人主页模块、智能网选与动态壁纸</div>
            <div class="flex flex-wrap gap-4 text-xs">
              <label class="flex items-center gap-1.5">
                <input v-model="panelForm.showClock" type="checkbox" class="accent-[var(--sp-accent)]" /> 显示顶部时钟
              </label>
              <label class="flex items-center gap-1.5">
                <input v-model="panelForm.showSearch" type="checkbox" class="accent-[var(--sp-accent)]" /> 显示多引擎搜索栏
              </label>
              <label class="flex items-center gap-1.5">
                <input v-model="panelForm.showProbe" type="checkbox" class="accent-[var(--sp-accent)]" /> 显示探针状态入口
              </label>
              <label class="flex items-center gap-1.5 font-medium text-emerald-300">
                <input v-model="panelForm.autoNetworkDetect" type="checkbox" class="accent-[var(--sp-accent)]" />
                启用智能网选（自动检测内网可达性）
              </label>
            </div>

            <div v-if="panelForm.autoNetworkDetect">
              <label class="mb-1 block text-xs text-text-muted">
                内网探测地址（每行一个，留空则自动使用卡片中配置的内网地址进行浏览器端 1.5s 并发探测）
              </label>
              <textarea
                v-model="lanProbeText"
                rows="2"
                class="sp-input font-mono text-xs"
                placeholder="http://192.168.1.1&#10;http://nas.local:5000"
              />
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs text-text-muted">自定义静态背景图 URL（支持 R2 路径）</label>
                <input v-model="panelForm.backgroundImage" class="sp-input text-xs" placeholder="https://... 或 /uploads/..." />
              </div>
              <div>
                <label class="mb-1 block text-xs text-text-muted">动态视频壁纸 URL（MP4/WebM，优先级高于图片）</label>
                <input v-model="panelForm.backgroundVideo" class="sp-input text-xs" placeholder="https://cdn.example.com/bg.mp4" />
              </div>
            </div>
          </div>

          <button class="sp-btn sp-btn-primary text-xs" @click="saveSiteAndPanel">保存站点与主页配置</button>
        </div>

        <!-- Tab 2: Unlimited Search Engines -->
        <div v-if="activeTab === 'search'" class="max-w-2xl space-y-4">
          <div class="rounded-2xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="flex items-center gap-2 text-sm font-semibold">
              <Search class="h-4 w-4 text-accent" /> 添加自定义搜索引擎（已解除数量限制）
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-5">
              <input v-model="newEngine.name" class="sp-input text-xs sm:col-span-1" placeholder="名称，如 百度" />
              <input
                v-model="newEngine.url"
                class="sp-input text-xs sm:col-span-3"
                placeholder="https://www.baidu.com/s?wd=%s"
              />
              <button class="sp-btn sp-btn-primary text-xs" @click="addSearchEngine">
                <Plus class="h-3.5 w-3.5" /> 添加
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div
              v-for="eng in store.searchEngineConfig.engines"
              :key="eng.id"
              class="flex items-center justify-between gap-3 rounded-xl border border-border-main bg-black/10 px-4 py-2.5 text-xs"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 font-semibold">
                  <span>{{ eng.name }}</span>
                  <span
                    v-if="store.searchEngineConfig.currentId === eng.id"
                    class="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] text-accent"
                  >
                    默认
                  </span>
                </div>
                <div class="truncate font-mono text-[11px] text-text-muted">{{ eng.url }}</div>
              </div>
              <div class="flex gap-1.5">
                <button
                  v-if="store.searchEngineConfig.currentId !== eng.id"
                  class="sp-btn sp-btn-ghost !px-2 !py-1 text-[11px]"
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
        <div v-if="activeTab === 'probe'" class="max-w-xl space-y-4">
          <p class="text-xs text-text-muted">
            对接你部署的 <strong>CF-Server-Monitor</strong> Worker，复用其原生 <code>/api/servers</code> 与
            <code>/api/history/all</code> 接口，支持边缘缓存与 5 分钟 Cron 自动预热。
          </p>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="probeForm.enabled" type="checkbox" class="accent-[var(--sp-accent)]" />
            启用 CF-Server-Monitor 探针集成
          </label>
          <div>
            <label class="mb-1 block text-xs text-text-muted">CF-Server-Monitor 访问地址</label>
            <input v-model="probeForm.baseUrl" class="sp-input text-sm" placeholder="https://status.example.com" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-text-muted">
              X-App-Password（推荐只读凭证，可绕过 Turnstile）
              <span v-if="probeMeta.hasAppPassword" class="text-emerald-400"> · 已配置</span>
            </label>
            <input v-model="probeForm.appPassword" type="password" class="sp-input text-sm" placeholder="留空表示保持原有配置" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-text-muted">
              Bearer JWT Token（可选替代方案）
              <span v-if="probeMeta.hasBearerToken" class="text-emerald-400"> · 已配置</span>
            </label>
            <input v-model="probeForm.bearerToken" type="password" class="sp-input text-sm" placeholder="留空表示保持原有配置" />
          </div>
          <button class="sp-btn sp-btn-primary text-xs" @click="saveProbeCfg">保存并测试连接</button>
        </div>

        <!-- Tab 4: Files & Public Gallery -->
        <div v-if="activeTab === 'files'" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs text-text-muted">
              管理 Cloudflare R2 图床文件（访问路径 <code>/uploads/*</code>，已启用安全沙箱响应头）。
              <span v-if="!store.bindings.r2" class="text-amber-300">当前未绑定 R2，请先在 CF 控制台绑定 BUCKET 或直接使用 Iconify 图标。</span>
            </p>
            <div class="flex items-center gap-3">
              <label v-if="store.isAdmin()" class="flex items-center gap-1.5 text-xs text-text-muted">
                <input v-model="uploadAsPublic" type="checkbox" class="accent-[var(--sp-accent)]" /> 上传到公共图库
              </label>
              <label class="sp-btn sp-btn-primary cursor-pointer text-xs">
                <Upload class="h-3.5 w-3.5" />
                {{ uploading ? '上传中...' : '上传图片' }}
                <input type="file" accept="image/*" class="hidden" @change="onFileSelected" />
              </label>
            </div>
          </div>

          <div v-if="files.length === 0" class="rounded-xl border border-dashed border-border-main p-8 text-center text-xs text-text-muted">
            暂无已上传图片。
          </div>
          <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div v-for="f in files" :key="f.id" class="space-y-2 rounded-xl border border-border-main bg-black/15 p-2.5">
              <div class="relative">
                <img :src="f.src" :alt="f.fileName" class="h-20 w-full rounded-lg bg-black/20 object-contain" />
                <span
                  v-if="f.isPublic"
                  class="absolute left-1 top-1 rounded bg-emerald-500/80 px-1.5 py-0.5 text-[10px] text-slate-950 font-medium"
                >
                  公共
                </span>
              </div>
              <div class="truncate text-[11px]">{{ f.fileName }}</div>
              <div class="flex gap-1">
                <button class="sp-btn sp-btn-ghost flex-1 !py-1 text-[11px]" @click="copyText(f.src)">
                  <Copy class="h-3 w-3" /> 复制
                </button>
                <button
                  v-if="store.isAdmin()"
                  class="sp-btn sp-btn-ghost !px-2 !py-1 text-[10px]"
                  :title="f.isPublic ? '设为私有' : '设为公共图库'"
                  @click="toggleFilePublic(f)"
                >
                  {{ f.isPublic ? '私有' : '公开' }}
                </button>
                <button
                  v-if="f.isOwner || store.isAdmin()"
                  class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400"
                  @click="deleteFile(f.id)"
                >
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 5: Backup & Browser Bookmark Import -->
        <div v-if="activeTab === 'backup'" class="max-w-2xl space-y-4">
          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="text-sm font-medium">导出完整配置备份</div>
            <p class="text-xs text-text-muted">将所有分组、导航卡片、小部件、主页配置和搜索引擎导出为 JSON。</p>
            <button class="sp-btn sp-btn-primary text-xs" @click="exportJson">
              <Download class="h-3.5 w-3.5" /> 导出 JSON 备份
            </button>
          </div>

          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="text-sm font-medium">导入 JSON 备份（兼容原版 Sun-Panel 与本版格式）</div>
            <label class="flex items-center gap-2 text-xs text-text-muted">
              <input v-model="replaceOnImport" type="checkbox" class="accent-[var(--sp-accent)]" />
              导入前清空并覆盖现有分组与卡片
            </label>
            <div class="flex flex-wrap gap-2">
              <label class="sp-btn sp-btn-ghost w-fit cursor-pointer text-xs">
                <Upload class="h-3.5 w-3.5" /> 选择 JSON 备份文件
                <input type="file" accept="application/json,.json" class="hidden" @change="onImportJson" />
              </label>
              <label class="sp-btn sp-btn-primary w-fit cursor-pointer text-xs">
                <Bookmark class="h-3.5 w-3.5" /> 导入浏览器书签 (.html)
                <input type="file" accept=".html,.htm,text/html" class="hidden" @change="onImportBookmarksHtml" />
              </label>
            </div>
            <p class="text-[11px] text-text-muted">
              支持 Chrome / Edge / Firefox 导出的标准书签 HTML 文件，浏览器本地解析文件夹层级并自动匹配网站图标。
            </p>
          </div>
        </div>

        <!-- Tab 6: V2 Snippets + Global Custom CSS/JS -->
        <div v-if="activeTab === 'custom'" class="space-y-5">
          <div class="space-y-3 rounded-2xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center gap-2 text-sm font-semibold">
              <Code2 class="h-4 w-4 text-accent" /> 代码片段管理器（V2 PRO 特性）
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input v-model="snippetForm.name" class="sp-input text-xs sm:col-span-2" placeholder="片段名称，如：卡片悬浮光晕" />
              <select v-model="snippetForm.type" class="sp-input text-xs">
                <option value="css" class="bg-slate-900">CSS 样式片段</option>
                <option value="js" class="bg-slate-900">JS 脚本片段</option>
              </select>
              <button class="sp-btn sp-btn-primary text-xs" @click="saveSnippet">
                <Plus class="h-3.5 w-3.5" /> {{ snippetForm.id ? '更新片段' : '添加片段' }}
              </button>
            </div>
            <textarea
              v-model="snippetForm.content"
              rows="4"
              class="sp-input font-mono text-xs"
              placeholder="在此编写 CSS 或 JS 代码，保存后自动聚合到 /custom/index.css 或 /custom/index.js"
            />
            <div v-if="snippets.length > 0" class="space-y-1.5 pt-2">
              <div
                v-for="s in snippets"
                :key="s.id"
                class="flex items-center justify-between rounded-xl border border-border-main bg-black/20 px-3 py-2 text-xs"
              >
                <div class="flex items-center gap-2">
                  <span class="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent">
                    {{ s.type }}
                  </span>
                  <span class="font-medium">{{ s.name }}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <button
                    class="sp-btn sp-btn-ghost !px-2 !py-1 text-[11px]"
                    @click="snippetForm = { id: s.id, name: s.name, type: s.type, content: s.content, enabled: s.enabled }"
                  >
                    编辑
                  </button>
                  <button
                    class="sp-btn !px-2 !py-1 text-[11px]"
                    :class="s.enabled ? 'sp-btn-primary' : 'sp-btn-ghost'"
                    @click="toggleSnippet(s)"
                  >
                    {{ s.enabled ? '已启用' : '已停用' }}
                  </button>
                  <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" @click="deleteSnippet(s.id)">
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="space-y-3 rounded-2xl border border-border-main bg-black/15 p-4">
            <div class="text-sm font-semibold">全局原始 CSS / JS（持久化于 D1 与边缘缓存）</div>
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
        <div v-if="activeTab === 'users'" class="space-y-5">
          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center gap-2 text-sm font-medium">
              <Users class="h-4 w-4 text-accent" /> 访客公开访问账号
            </div>
            <select
              :value="publicUserId ?? ''"
              class="sp-input max-w-sm text-xs"
              @change="savePublicUser(($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null)"
            >
              <option value="" class="bg-slate-900">关闭访客模式（必须登录）</option>
              <option v-for="u in users" :key="u.id" :value="u.id" class="bg-slate-900">
                {{ u.name || u.username }} ({{ u.username }})
              </option>
            </select>
          </div>

          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="text-sm font-medium">创建新账号（无人数限制）</div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-5">
              <input v-model="newUser.username" class="sp-input text-xs" placeholder="用户名 / 邮箱" />
              <input v-model="newUser.name" class="sp-input text-xs" placeholder="显示昵称" />
              <input v-model="newUser.password" type="password" class="sp-input text-xs" placeholder="初始密码（至少6位）" />
              <select v-model="newUser.role" class="sp-input text-xs">
                <option :value="2" class="bg-slate-900">普通用户</option>
                <option :value="1" class="bg-slate-900">管理员</option>
              </select>
              <button class="sp-btn sp-btn-primary text-xs" @click="createUser">
                <Plus class="h-3.5 w-3.5" /> 创建
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div
              v-for="u in users"
              :key="u.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-main bg-black/10 px-4 py-2.5 text-xs"
            >
              <div>
                <div class="font-semibold">
                  {{ u.name || u.username }}
                  <span class="font-normal text-text-muted">({{ u.username }})</span>
                </div>
                <div class="mt-0.5 flex items-center gap-2 text-[11px] text-text-muted">
                  <span>{{ u.role === 1 ? '管理员' : '普通用户' }}</span>
                  <span>·</span>
                  <span :class="(u.status ?? 1) === 1 ? 'text-emerald-400' : 'text-rose-400'">
                    {{ (u.status ?? 1) === 1 ? '正常' : '已禁用' }}
                  </span>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-[11px]" @click="toggleUserRole(u)">
                  {{ u.role === 1 ? '降为普通用户' : '设为管理员' }}
                </button>
                <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-[11px]" @click="toggleUserStatus(u)">
                  {{ (u.status ?? 1) === 1 ? '禁用' : '启用' }}
                </button>
                <button class="sp-btn sp-btn-ghost !px-2 !py-1 text-rose-400" @click="deleteUser(u.id)">
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 8: Security, OpenAPI & Remote MCP Server -->
        <div v-if="activeTab === 'security'" class="max-w-2xl space-y-5">
          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center gap-2 text-sm font-medium">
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

          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2 text-sm font-medium">
                <Bot class="h-4 w-4 text-accent" /> AI Remote MCP Server 接入（PRO 亮点）
              </div>
              <button class="sp-btn sp-btn-ghost !px-2.5 !py-1 text-xs" @click="copyText(mcpConfigJson)">
                <Copy class="h-3.5 w-3.5" /> 复制配置
              </button>
            </div>
            <p class="text-xs text-text-muted">
              支持直接在 Claude / Cursor / Antigravity 中通过 Streamable HTTP MCP 协议管理分组、增删导航卡片及查询探针状态。
            </p>
            <pre class="overflow-x-auto rounded-lg border border-border-main bg-black/30 p-3 font-mono text-[11px] text-text-main">{{ mcpConfigJson }}</pre>
          </div>

          <div class="space-y-3 rounded-xl border border-border-main bg-black/15 p-4">
            <div class="flex items-center gap-2 text-sm font-medium">
              <ShieldCheck class="h-4 w-4 text-emerald-400" /> 修改登录密码
            </div>
            <input v-model="pwdForm.oldPassword" type="password" class="sp-input text-xs" placeholder="当前密码" />
            <input v-model="pwdForm.newPassword" type="password" class="sp-input text-xs" placeholder="新密码（至少 6 位）" />
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button class="sp-btn sp-btn-primary text-xs" @click="updatePassword">保存新密码</button>
              <button class="sp-btn sp-btn-ghost text-xs text-rose-300" @click="logoutAllDevices">
                <LogOut class="h-3.5 w-3.5" /> 强制退出所有设备
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
