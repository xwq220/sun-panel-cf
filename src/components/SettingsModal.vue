<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Copy, Download, KeyRound, Plus, Settings, Trash2, Upload, Users, X } from 'lucide-vue-next'
import { api } from '@/api/client'
import { useAppStore } from '@/stores/app'
import type { UploadedFileItem, UserInfo } from '@/types'

const emit = defineEmits<{ close: [] }>()
const store = useAppStore()

type TabId = 'probe' | 'files' | 'backup' | 'custom' | 'users' | 'security'
const activeTab = ref<TabId>(store.isAdmin() ? 'probe' : 'files')
const notice = ref('')
const isError = ref(false)

function flash(msg: string, err = false) {
  notice.value = msg
  isError.value = err
  setTimeout(() => {
    if (notice.value === msg) notice.value = ''
  }, 4000)
}

// --- Probe Config ---
const probeForm = ref({ enabled: true, baseUrl: '', appPassword: '', bearerToken: '' })
const probeMeta = ref({ hasAppPassword: false, hasBearerToken: false })

// --- R2 Files ---
const files = ref<UploadedFileItem[]>([])
const uploading = ref(false)

// --- Custom CSS / JS ---
const customCss = ref('')
const customJs = ref('')

// --- Users ---
const users = ref<UserInfo[]>([])
const publicUserId = ref<number | null>(null)
const newUser = ref({ username: '', name: '', password: '', role: 2 })

// --- OpenAPI & Password ---
const openApiToken = ref('')
const pwdForm = ref({ oldPassword: '', newPassword: '' })

// --- Import / Export ---
const replaceOnImport = ref(false)

onMounted(async () => {
  await Promise.all([loadFiles(), loadOpenApi()])
  if (store.isAdmin()) {
    await Promise.all([loadProbeCfg(), loadCustomCode(), loadUsers()])
  }
})

async function loadProbeCfg() {
  const res = await api.get<{ enabled: boolean; baseUrl: string; hasAppPassword: boolean; hasBearerToken: boolean }>('/api/probe/config').catch(() => null)
  if (res?.data) {
    probeForm.value.enabled = res.data.enabled
    probeForm.value.baseUrl = res.data.baseUrl
    probeMeta.value = { hasAppPassword: res.data.hasAppPassword, hasBearerToken: res.data.hasBearerToken }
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
    const res = await api.post<{ reachable: boolean; serverCount: number; error?: string }>('/api/probe/config', payload)
    probeForm.value.appPassword = ''
    probeForm.value.bearerToken = ''
    await store.loadProbeSnapshot(true)
    if (res.data.reachable) {
      flash(`Saved & connected! Found ${res.data.serverCount} server(s).`)
    } else {
      flash(`Saved. ${res.data.error || 'Could not reach CF-Server-Monitor yet.'}`, true)
    }
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Save failed', true)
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
    await api.upload('/api/file/uploadImg', fd)
    await loadFiles()
    flash('File uploaded to Cloudflare R2.')
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Upload failed', true)
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function deleteFile(id: number) {
  await api.post('/api/file/deletes', { ids: [id] })
  await loadFiles()
  flash('File deleted from R2.')
}

function copyText(text: string) {
  navigator.clipboard?.writeText(text)
  flash('Copied to clipboard.')
}

async function loadCustomCode() {
  const res = await api.post<{ cssContent: string; jsContent: string }>('/api/panel/globalSetting/getCustomJsAndCssCode').catch(() => null)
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
  flash('Saved custom CSS/JS to Cloudflare KV. Reload page to apply.')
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
  flash('Configuration exported.')
}

async function onImportJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const json = JSON.parse(text)
    await api.post('/api/panel/config/import', { ...json, replace: replaceOnImport.value })
    await store.loadGroupsAndItems()
    await store.loadUserConfig()
    flash('Configuration imported successfully.')
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Invalid JSON backup', true)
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
    flash('User created.')
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Failed to create user', true)
  }
}

async function deleteUser(id: number) {
  try {
    await api.post('/api/panel/users/deletes', { userIds: [id] })
    await loadUsers()
    flash('User deleted.')
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Failed to delete user', true)
  }
}

async function savePublicUser(id: number | null) {
  await api.post('/api/panel/users/setPublicVisitUser', { userId: id })
  publicUserId.value = id
  flash(id ? 'Guest mode enabled for selected user.' : 'Guest mode disabled.')
}

async function loadOpenApi() {
  const res = await api.post<{ status: boolean; token: string }>('/api/openApi/getTokenStatusInfo').catch(() => null)
  if (res?.data) openApiToken.value = res.data.token || ''
}

async function refreshOpenApi() {
  const res = await api.post<{ token: string }>('/api/openApi/refreshToken')
  openApiToken.value = res.data.token
  flash('New OpenAPI token generated.')
}

async function updatePassword() {
  try {
    await api.post('/api/user/updatePassword', pwdForm.value)
    pwdForm.value = { oldPassword: '', newPassword: '' }
    flash('Password updated.')
  } catch (e) {
    flash(e instanceof Error ? e.message : 'Password update failed', true)
  }
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" @click.self="emit('close')">
    <div class="sp-glass w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
      <div class="flex items-center justify-between border-b border-border-main px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Settings class="h-5 w-5 text-accent" />
          <h2 class="text-lg font-semibold">Settings &amp; Administration</h2>
        </div>
        <button class="sp-btn sp-btn-ghost !p-2" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="flex flex-wrap gap-1 border-b border-border-main px-6 py-2 bg-black/10 text-xs">
        <button v-if="store.isAdmin()" class="sp-btn !py-1.5 !px-3" :class="activeTab === 'probe' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'probe'">Probe (CFSM)</button>
        <button class="sp-btn !py-1.5 !px-3" :class="activeTab === 'files' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'files'">R2 Files</button>
        <button class="sp-btn !py-1.5 !px-3" :class="activeTab === 'backup' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'backup'">Import / Export</button>
        <button v-if="store.isAdmin()" class="sp-btn !py-1.5 !px-3" :class="activeTab === 'custom' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'custom'">Custom CSS/JS</button>
        <button v-if="store.isAdmin()" class="sp-btn !py-1.5 !px-3" :class="activeTab === 'users' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'users'">Accounts</button>
        <button class="sp-btn !py-1.5 !px-3" :class="activeTab === 'security' ? 'sp-btn-primary' : 'text-text-muted'" @click="activeTab = 'security'">API &amp; Password</button>
      </div>

      <div class="overflow-y-auto p-6 space-y-4 flex-1">
        <div v-if="notice" class="rounded-lg px-3 py-2 text-xs" :class="isError ? 'bg-red-500/15 text-red-300' : 'bg-accent-soft text-accent'">
          {{ notice }}
        </div>

        <!-- Probe Tab -->
        <div v-if="activeTab === 'probe'" class="space-y-4 max-w-xl">
          <p class="text-xs text-text-muted">
            Connect to your deployed <strong>CF-Server-Monitor</strong> Worker. Uses its native <code>/api/servers</code>, <code>/api/server</code>, and <code>/api/history/all</code> endpoints with <code>X-App-Password</code> or Bearer JWT auth.
          </p>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="probeForm.enabled" type="checkbox" class="accent-[var(--sp-accent)]" />
            Enable CF-Server-Monitor integration
          </label>
          <div>
            <label class="block text-xs text-text-muted mb-1">CF-Server-Monitor Base URL</label>
            <input v-model="probeForm.baseUrl" class="sp-input text-sm" placeholder="https://status.example.com" />
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">
              X-App-Password (recommended read-only)
              <span v-if="probeMeta.hasAppPassword" class="text-emerald-400"> · configured</span>
            </label>
            <input v-model="probeForm.appPassword" type="password" class="sp-input text-sm" placeholder="Leave blank to keep existing" />
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">
              Bearer JWT Token (optional alternative)
              <span v-if="probeMeta.hasBearerToken" class="text-emerald-400"> · configured</span>
            </label>
            <input v-model="probeForm.bearerToken" type="password" class="sp-input text-sm" placeholder="Leave blank to keep existing" />
          </div>
          <button class="sp-btn sp-btn-primary text-xs" @click="saveProbeCfg">Save &amp; Test Connection</button>
        </div>

        <!-- Files Tab -->
        <div v-if="activeTab === 'files'" class="space-y-4">
          <div class="flex items-center justify-between">
            <p class="text-xs text-text-muted">Uploaded icons and wallpapers stored in Cloudflare R2 (served at <code>/uploads/*</code>).</p>
            <label class="sp-btn sp-btn-primary text-xs cursor-pointer">
              <Upload class="h-3.5 w-3.5" />
              {{ uploading ? 'Uploading...' : 'Upload Image' }}
              <input type="file" accept="image/*" class="hidden" @change="onFileSelected" />
            </label>
          </div>
          <div v-if="files.length === 0" class="rounded-xl border border-dashed border-border-main p-8 text-center text-xs text-text-muted">
            No uploaded files yet.
          </div>
          <div v-else class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div v-for="f in files" :key="f.id" class="rounded-xl border border-border-main bg-black/15 p-2 space-y-2">
              <img :src="f.src" :alt="f.fileName" class="h-20 w-full object-contain rounded-lg bg-black/20" />
              <div class="text-[11px] truncate">{{ f.fileName }}</div>
              <div class="flex gap-1">
                <button class="sp-btn sp-btn-ghost flex-1 !py-1 text-[11px]" @click="copyText(f.src)">
                  <Copy class="h-3 w-3" /> URL
                </button>
                <button class="sp-btn sp-btn-ghost !py-1 !px-2 text-rose-400" @click="deleteFile(f.id)">
                  <Trash2 class="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Backup Tab -->
        <div v-if="activeTab === 'backup'" class="space-y-4 max-w-xl">
          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="font-medium text-sm">Export Configuration</div>
            <p class="text-xs text-text-muted">Download all groups, navigation cards, panel style, and search engines as JSON.</p>
            <button class="sp-btn sp-btn-primary text-xs" @click="exportJson">
              <Download class="h-3.5 w-3.5" /> Export JSON Backup
            </button>
          </div>
          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="font-medium text-sm">Import Configuration</div>
            <label class="flex items-center gap-2 text-xs text-text-muted">
              <input v-model="replaceOnImport" type="checkbox" class="accent-[var(--sp-accent)]" />
              Replace existing groups &amp; cards before importing
            </label>
            <label class="sp-btn sp-btn-ghost text-xs cursor-pointer w-fit">
              <Upload class="h-3.5 w-3.5" /> Choose JSON File
              <input type="file" accept="application/json,.json" class="hidden" @change="onImportJson" />
            </label>
          </div>
        </div>

        <!-- Custom CSS/JS Tab -->
        <div v-if="activeTab === 'custom'" class="space-y-4">
          <p class="text-xs text-text-muted">Stored in Cloudflare KV and served at <code>/custom/index.css</code> and <code>/custom/index.js</code>.</p>
          <div>
            <label class="block text-xs text-text-muted mb-1">Custom CSS</label>
            <textarea v-model="customCss" rows="6" class="sp-input font-mono text-xs" placeholder="/* Custom styles */" />
          </div>
          <div>
            <label class="block text-xs text-text-muted mb-1">Custom JavaScript</label>
            <textarea v-model="customJs" rows="6" class="sp-input font-mono text-xs" placeholder="// Custom script" />
          </div>
          <button class="sp-btn sp-btn-primary text-xs" @click="saveCustomCode">Save Custom Code</button>
        </div>

        <!-- Users Tab -->
        <div v-if="activeTab === 'users'" class="space-y-5">
          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="flex items-center gap-2 font-medium text-sm"><Users class="h-4 w-4 text-accent" /> Guest / Public Visit Account</div>
            <select :value="publicUserId ?? ''" class="sp-input text-xs max-w-xs" @change="savePublicUser(($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null)">
              <option value="">Disabled (login required)</option>
              <option v-for="u in users" :key="u.id" :value="u.id">{{ u.name || u.username }} ({{ u.username }})</option>
            </select>
          </div>

          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="font-medium text-sm">Create Account</div>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input v-model="newUser.username" class="sp-input text-xs" placeholder="Username / Email" />
              <input v-model="newUser.name" class="sp-input text-xs" placeholder="Display Name" />
              <input v-model="newUser.password" type="password" class="sp-input text-xs" placeholder="Password (min 6)" />
              <button class="sp-btn sp-btn-primary text-xs" @click="createUser"><Plus class="h-3.5 w-3.5" /> Add</button>
            </div>
          </div>

          <div class="space-y-2">
            <div v-for="u in users" :key="u.id" class="flex items-center justify-between rounded-xl border border-border-main bg-black/10 px-4 py-2.5 text-xs">
              <div>
                <div class="font-semibold">{{ u.name || u.username }} <span class="text-text-muted font-normal">({{ u.username }})</span></div>
                <div class="text-text-muted">{{ u.role === 1 ? 'Admin' : 'User' }}</div>
              </div>
              <button class="sp-btn sp-btn-ghost !py-1 !px-2 text-rose-400" @click="deleteUser(u.id)"><Trash2 class="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </div>

        <!-- Security Tab -->
        <div v-if="activeTab === 'security'" class="space-y-5 max-w-xl">
          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="flex items-center gap-2 font-medium text-sm"><KeyRound class="h-4 w-4 text-accent" /> OpenAPI Token</div>
            <div class="flex gap-2">
              <input :value="openApiToken || 'Not generated'" readonly class="sp-input font-mono text-xs" />
              <button v-if="openApiToken" class="sp-btn sp-btn-ghost text-xs" @click="copyText(openApiToken)"><Copy class="h-3.5 w-3.5" /></button>
              <button class="sp-btn sp-btn-primary text-xs" @click="refreshOpenApi">Refresh</button>
            </div>
          </div>
          <div class="rounded-xl border border-border-main bg-black/15 p-4 space-y-3">
            <div class="font-medium text-sm">Change Password</div>
            <input v-model="pwdForm.oldPassword" type="password" class="sp-input text-xs" placeholder="Current password" />
            <input v-model="pwdForm.newPassword" type="password" class="sp-input text-xs" placeholder="New password (min 6 chars)" />
            <button class="sp-btn sp-btn-primary text-xs" @click="updatePassword">Update Password</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
