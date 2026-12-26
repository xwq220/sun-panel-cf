import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, getStoredToken, setStoredToken } from '@/api/client'
import { applyThemeTokens } from '@/themes/applyTheme'
import type {
  ItemCard,
  ItemGroup,
  PanelConfig,
  ProbeSnapshot,
  SearchEngineConfig,
  ThemeManifestItem,
  UserInfo,
} from '@/types'

const DEFAULT_ENGINES: SearchEngineConfig = {
  currentId: 'google',
  engines: [
    { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s' },
    { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
    { id: 'github', name: 'GitHub', url: 'https://github.com/search?q=%s' },
    { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  ],
}

const DEFAULT_PANEL: PanelConfig = {
  networkMode: 'wan',
  showClock: true,
  showSearch: true,
  showProbe: true,
}

export const useAppStore = defineStore('app', () => {
  const token = ref(getStoredToken())
  const user = ref<UserInfo | null>(null)
  const visitMode = ref<0 | 1>(1) // 0 = logged in, 1 = guest/public
  const siteTitle = ref('Sun-Panel CF')

  const groups = ref<ItemGroup[]>([])
  const itemsByGroup = ref<Record<number, ItemCard[]>>({})
  const panelConfig = ref<PanelConfig>({ ...DEFAULT_PANEL })
  const searchEngineConfig = ref<SearchEngineConfig>({ ...DEFAULT_ENGINES })

  const activeTheme = ref<ThemeManifestItem | null>(null)
  const builtinThemes = ref<ThemeManifestItem[]>([])
  const remoteThemes = ref<ThemeManifestItem[]>([])
  const themeStoreSourceUrl = ref('')

  const probe = ref<ProbeSnapshot | null>(null)
  const probeLoading = ref(false)

  const loading = ref(false)
  const isAuthenticated = () => visitMode.value === 0 && Boolean(token.value) && Boolean(user.value)
  const isAdmin = () => isAuthenticated() && user.value?.role === 1

  async function bootstrap() {
    loading.value = true
    try {
      // Load site title (public)
      const siteRes = await api.post<{ title?: string }>('/api/panel/globalSetting/getSiteStting').catch(() => null)
      if (siteRes?.data?.title) {
        siteTitle.value = siteRes.data.title
        document.title = siteRes.data.title
      }

      // Check auth or public guest mode
      const authRes = await api.post<{ user: UserInfo; visitMode: 0 | 1 }>('/api/user/getAuthInfo')
      user.value = authRes.data.user
      visitMode.value = authRes.data.visitMode

      // Load panel config, groups, active theme, and probe snapshot in parallel
      await Promise.all([
        loadUserConfig(),
        loadGroupsAndItems(),
        loadActiveTheme(),
        loadProbeSnapshot(false),
      ])
    } finally {
      loading.value = false
    }
  }

  async function loadUserConfig() {
    const res = await api.post<{ panel?: PanelConfig; searchEngine?: SearchEngineConfig }>('/api/panel/userConfig/get').catch(() => null)
    if (res?.data?.panel) {
      panelConfig.value = { ...DEFAULT_PANEL, ...res.data.panel }
    }
    if (res?.data?.searchEngine?.engines?.length) {
      searchEngineConfig.value = res.data.searchEngine
    }
  }

  async function saveUserConfig() {
    if (!isAuthenticated()) return
    await api.post('/api/panel/userConfig/set', {
      panel: panelConfig.value,
      searchEngine: searchEngineConfig.value,
    })
  }

  async function loadGroupsAndItems() {
    const res = await api.post<{ list: ItemGroup[] }>('/api/panel/itemIconGroup/getList')
    groups.value = res.data.list || []
    const entries = await Promise.all(
      groups.value.map(async (g) => {
        const itemsRes = await api.post<{ list: ItemCard[] }>('/api/panel/itemIcon/getListByGroupId', {
          itemIconGroupId: g.id,
        })
        return [g.id, itemsRes.data.list || []] as const
      }),
    )
    const nextMap: Record<number, ItemCard[]> = {}
    for (const [gid, list] of entries) {
      nextMap[gid] = list
    }
    itemsByGroup.value = nextMap
  }

  async function loadActiveTheme() {
    const res = await api.get<{ themeId: string; theme: ThemeManifestItem }>('/api/themes/active').catch(() => null)
    if (res?.data?.theme) {
      activeTheme.value = res.data.theme
      applyThemeTokens(res.data.theme)
    }
  }

  async function loadThemeStore(refresh = false) {
    const res = await api.get<{
      sourceUrl: string
      builtinThemes: ThemeManifestItem[]
      remoteThemes: ThemeManifestItem[]
    }>(`/api/themes/store${refresh ? '?refresh=1' : ''}`)
    builtinThemes.value = res.data.builtinThemes || []
    remoteThemes.value = res.data.remoteThemes || []
    themeStoreSourceUrl.value = res.data.sourceUrl || ''
  }

  async function applyTheme(theme: ThemeManifestItem, applyGlobal = false) {
    activeTheme.value = theme
    applyThemeTokens(theme)
    if (isAuthenticated()) {
      await api.post('/api/themes/apply', {
        themeId: theme.id,
        themeSource: theme.source,
        manifestUrl: theme.manifestUrl || '',
        applyGlobal,
      })
    }
  }

  async function loadProbeSnapshot(force = false) {
    probeLoading.value = true
    try {
      const res = await api.get<ProbeSnapshot>(`/api/probe/servers${force ? '?refresh=1' : ''}`).catch(() => null)
      if (res?.data) {
        probe.value = res.data
      }
    } finally {
      probeLoading.value = false
    }
  }

  async function login(username: string, password: string) {
    const res = await api.post<UserInfo & { token: string }>('/api/login', { username, password })
    token.value = res.data.token
    setStoredToken(res.data.token)
    user.value = {
      id: res.data.id,
      username: res.data.username,
      name: res.data.name,
      headImage: res.data.headImage,
      role: res.data.role,
    }
    visitMode.value = 0
    await bootstrap()
  }

  async function logout() {
    await api.post('/api/logout').catch(() => null)
    token.value = ''
    setStoredToken('')
    user.value = null
    visitMode.value = 1
    await bootstrap().catch(() => null)
  }

  function toggleNetworkMode() {
    panelConfig.value.networkMode = panelConfig.value.networkMode === 'wan' ? 'lan' : 'wan'
    if (isAuthenticated()) {
      saveUserConfig().catch(() => null)
    }
  }

  return {
    token,
    user,
    visitMode,
    siteTitle,
    groups,
    itemsByGroup,
    panelConfig,
    searchEngineConfig,
    activeTheme,
    builtinThemes,
    remoteThemes,
    themeStoreSourceUrl,
    probe,
    probeLoading,
    loading,
    isAuthenticated,
    isAdmin,
    bootstrap,
    loadGroupsAndItems,
    loadUserConfig,
    saveUserConfig,
    loadThemeStore,
    applyTheme,
    loadProbeSnapshot,
    login,
    logout,
    toggleNetworkMode,
  }
})
