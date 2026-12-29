import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, getStoredToken, setStoredToken } from '@/api/client'
import { applyThemeOptions, applyThemeTokens } from '@/themes/applyTheme'
import type {
  ItemCard,
  ItemGroup,
  PanelConfig,
  ProbeSnapshot,
  SearchEngineConfig,
  SiteSetting,
  ThemeManifestItem,
  ThemeOptions,
  ThemeVersionItem,
  UrlHealthResult,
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
  schemaVersion: 2,
  networkMode: 'wan',
  autoNetworkDetect: false,
  lanProbeUrls: [],
  showClock: true,
  showSearch: true,
  showProbe: true,
  backgroundBlur: 14,
  backgroundOpacity: 0.85,
  backgroundImage: '',
  backgroundVideo: '',
}

const DEFAULT_SITE_SETTING: SiteSetting = {
  title: 'Sun-Panel CF',
  faviconUrl: '/favicon.ico',
  icp: '',
  footerText: '',
  loginBgUrl: '',
  isEnableLoginCaptcha: false,
  turnstileSiteKey: '',
}

interface BootstrapResponse {
  siteSetting: SiteSetting
  auth: { user: UserInfo; visitMode: 0 | 1 }
  userConfig: { panel?: PanelConfig; searchEngine?: SearchEngineConfig }
  groups: ItemGroup[]
  itemsByGroup: Record<number, ItemCard[]>
  activeTheme: {
    themeId: string
    theme: ThemeManifestItem
    options?: ThemeOptions
    externalThemeUrl?: string
  }
  bindings: { d1: boolean; r2: boolean; kv: boolean }
  version: string
}

function applySiteMeta(setting: SiteSetting) {
  if (setting.title) {
    document.title = setting.title
  }
  if (setting.faviconUrl) {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (link) link.href = setting.faviconUrl
  }
}

export const useAppStore = defineStore('app', () => {
  const token = ref(getStoredToken())
  const user = ref<UserInfo | null>(null)
  const visitMode = ref<0 | 1>(1) // 0 = logged in, 1 = guest/public
  const siteSetting = ref<SiteSetting>({ ...DEFAULT_SITE_SETTING })
  const siteTitle = ref('Sun-Panel CF')
  const bindings = ref({ d1: true, r2: false, kv: false })
  const appVersion = ref('1.2.0-cf')

  const groups = ref<ItemGroup[]>([])
  const itemsByGroup = ref<Record<number, ItemCard[]>>({})
  const panelConfig = ref<PanelConfig>({ ...DEFAULT_PANEL })
  const searchEngineConfig = ref<SearchEngineConfig>({ ...DEFAULT_ENGINES })

  const activeTheme = ref<ThemeManifestItem | null>(null)
  const themeOptions = ref<ThemeOptions>({ sakuraEffect: false, compactCards: false, glassBlur: 14 })
  const activeExternalThemeUrl = ref('')
  const builtinThemes = ref<ThemeManifestItem[]>([])
  const remoteThemes = ref<ThemeManifestItem[]>([])
  const themeStoreSourceUrl = ref('')
  const customThemeStoreUrl = ref('')

  const probe = ref<ProbeSnapshot | null>(null)
  const probeLoading = ref(false)
  const cardHealthMap = ref<Record<string, UrlHealthResult>>({})

  const loading = ref(false)
  const isAuthenticated = () => visitMode.value === 0 && Boolean(token.value) && Boolean(user.value)
  const isAdmin = () => isAuthenticated() && user.value?.role === 1

  function applyBootstrapPayload(data: BootstrapResponse) {
    siteSetting.value = { ...DEFAULT_SITE_SETTING, ...(data.siteSetting || {}) }
    siteTitle.value = siteSetting.value.title || 'Sun-Panel CF'
    applySiteMeta(siteSetting.value)

    user.value = data.auth.user
    visitMode.value = data.auth.visitMode
    bindings.value = data.bindings || { d1: true, r2: false, kv: false }
    appVersion.value = data.version || '1.2.0-cf'

    panelConfig.value = { ...DEFAULT_PANEL, ...(data.userConfig?.panel || {}) }
    if (data.userConfig?.searchEngine?.engines?.length) {
      searchEngineConfig.value = data.userConfig.searchEngine
    } else {
      searchEngineConfig.value = { ...DEFAULT_ENGINES }
    }

    groups.value = data.groups || []
    itemsByGroup.value = data.itemsByGroup || {}

    if (data.activeTheme?.theme) {
      activeTheme.value = data.activeTheme.theme
      applyThemeTokens(data.activeTheme.theme)
    }
    if (data.activeTheme?.options) {
      themeOptions.value = {
        sakuraEffect: Boolean(data.activeTheme.options.sakuraEffect),
        compactCards: Boolean(data.activeTheme.options.compactCards),
        glassBlur:
          typeof data.activeTheme.options.glassBlur === 'number'
            ? data.activeTheme.options.glassBlur
            : 14,
      }
      applyThemeOptions(themeOptions.value)
    }
    activeExternalThemeUrl.value = data.activeTheme?.externalThemeUrl || ''
  }

  /**
   * Single-request aggregated bootstrap (replaces 6+N waterfall).
   */
  async function bootstrap() {
    loading.value = true
    try {
      const res = await api.get<BootstrapResponse>('/api/panel/bootstrap')
      applyBootstrapPayload(res.data)
      // Load probe snapshot asynchronously in background without blocking initial paint
      if (panelConfig.value.showProbe !== false) {
        loadProbeSnapshot(false).catch(() => null)
      }
    } finally {
      loading.value = false
    }
  }

  async function loadPublicSiteSetting() {
    const res = await api.post<Partial<SiteSetting>>('/api/panel/globalSetting/getSiteSetting').catch(() => null)
    if (res?.data) {
      siteSetting.value = { ...DEFAULT_SITE_SETTING, ...res.data }
      siteTitle.value = siteSetting.value.title || 'Sun-Panel CF'
      applySiteMeta(siteSetting.value)
    }
  }

  async function saveSiteSetting(next: SiteSetting) {
    await api.post('/api/panel/globalSetting/saveSiteSetting', next)
    siteSetting.value = { ...next }
    siteTitle.value = next.title || 'Sun-Panel CF'
    applySiteMeta(siteSetting.value)
  }

  async function loadUserConfig() {
    const res = await api
      .post<{ panel?: PanelConfig; searchEngine?: SearchEngineConfig }>('/api/panel/userConfig/get')
      .catch(() => null)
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
    const res = await api.get<BootstrapResponse>('/api/panel/bootstrap')
    groups.value = res.data.groups || []
    itemsByGroup.value = res.data.itemsByGroup || {}
  }

  async function loadActiveTheme() {
    const res = await api
      .get<{
        themeId: string
        theme: ThemeManifestItem
        options?: ThemeOptions
        externalThemeUrl?: string
      }>('/api/themes/active')
      .catch(() => null)
    if (res?.data?.theme) {
      activeTheme.value = res.data.theme
      applyThemeTokens(res.data.theme)
    }
    if (res?.data?.options) {
      themeOptions.value = {
        sakuraEffect: Boolean(res.data.options.sakuraEffect),
        compactCards: Boolean(res.data.options.compactCards),
        glassBlur: typeof res.data.options.glassBlur === 'number' ? res.data.options.glassBlur : 14,
      }
      applyThemeOptions(themeOptions.value)
    }
    activeExternalThemeUrl.value = res?.data?.externalThemeUrl || ''
  }

  async function loadThemeStore(refresh = false) {
    const res = await api.get<{
      sourceUrl: string
      customSourceUrl?: string
      activeExternalThemeUrl?: string
      builtinThemes: ThemeManifestItem[]
      remoteThemes: ThemeManifestItem[]
    }>(`/api/themes/store${refresh ? '?refresh=1' : ''}`)
    builtinThemes.value = res.data.builtinThemes || []
    remoteThemes.value = res.data.remoteThemes || []
    themeStoreSourceUrl.value = res.data.sourceUrl || ''
    customThemeStoreUrl.value = res.data.customSourceUrl || ''
    activeExternalThemeUrl.value = res.data.activeExternalThemeUrl || ''
  }

  async function applyTheme(theme: ThemeManifestItem, applyGlobal = false) {
    activeTheme.value = theme
    applyThemeTokens(theme)
    applyThemeOptions(themeOptions.value)
    if (isAuthenticated()) {
      await api.post('/api/themes/apply', {
        themeId: theme.id,
        themeSource: theme.source,
        manifestUrl: theme.manifestUrl || '',
        options: themeOptions.value,
        themeSnapshot: theme.source === 'remote' ? theme : undefined,
        applyGlobal,
      })
      if (applyGlobal) activeExternalThemeUrl.value = ''
    }
  }

  async function updateThemeOptions(patch: Partial<ThemeOptions>, applyGlobal = false) {
    themeOptions.value = { ...themeOptions.value, ...patch }
    applyThemeOptions(themeOptions.value)
    if (isAuthenticated() && activeTheme.value) {
      await api.post('/api/themes/apply', {
        themeId: activeTheme.value.id,
        themeSource: activeTheme.value.source,
        manifestUrl: activeTheme.value.manifestUrl || '',
        options: themeOptions.value,
        themeSnapshot: activeTheme.value.source === 'remote' ? activeTheme.value : undefined,
        applyGlobal,
      })
    }
  }

  async function applyExternalTheme(themeUrl: string, themeId = 'external-github') {
    const res = await api.post<{ externalThemeUrl: string }>('/api/themes/apply', {
      themeId,
      themeSource: 'external',
      manifestUrl: themeUrl,
      options: themeOptions.value,
      applyGlobal: true,
    })
    activeExternalThemeUrl.value = res.data.externalThemeUrl || themeUrl
  }

  async function resetThemeToDefault(applyGlobal = false) {
    await api.post('/api/themes/reset', { applyGlobal })
    activeExternalThemeUrl.value = ''
    themeOptions.value = { sakuraEffect: false, compactCards: false, glassBlur: 14 }
    applyThemeOptions(themeOptions.value)
    await loadActiveTheme()
  }

  async function saveThemeStoreSource(sourceUrl: string) {
    const res = await api.post<{
      sourceUrl: string
      customSourceUrl?: string
      builtinThemes: ThemeManifestItem[]
      remoteThemes: ThemeManifestItem[]
    }>('/api/themes/source', { sourceUrl })
    builtinThemes.value = res.data.builtinThemes || []
    remoteThemes.value = res.data.remoteThemes || []
    themeStoreSourceUrl.value = res.data.sourceUrl || ''
    customThemeStoreUrl.value = res.data.customSourceUrl || ''
  }

  async function createExternalThemePreview(themeUrl: string): Promise<string> {
    const res = await api.post<{ previewUrl: string }>('/api/themes/preview-session', { themeUrl })
    return res.data.previewUrl
  }

  async function loadThemeVersions(repoUrl: string): Promise<ThemeVersionItem[]> {
    const res = await api.get<{ versions: ThemeVersionItem[] }>(
      `/api/themes/versions?repoUrl=${encodeURIComponent(repoUrl)}`,
    )
    return res.data.versions || []
  }

  async function loadProbeSnapshot(force = false) {
    probeLoading.value = true
    try {
      const res = await api
        .get<ProbeSnapshot>(`/api/probe/servers${force ? '?refresh=1' : ''}`)
        .catch(() => null)
      if (res?.data) {
        probe.value = res.data
      }
    } finally {
      probeLoading.value = false
    }
  }

  async function checkCardsHealth() {
    if (!isAuthenticated()) return
    const urls: string[] = []
    for (const list of Object.values(itemsByGroup.value)) {
      for (const item of list) {
        if (item.cardType === 0 && item.url && /^https?:\/\//i.test(item.url)) {
          urls.push(item.url)
        }
      }
    }
    const unique = Array.from(new Set(urls))
    for (let i = 0; i < unique.length; i += 15) {
      const batch = unique.slice(i, i + 15)
      const res = await api
        .post<{ results: UrlHealthResult[] }>('/api/widgets/checkUrls', { urls: batch })
        .catch(() => null)
      if (res?.data?.results) {
        const next = { ...cardHealthMap.value }
        for (const r of res.data.results) {
          next[r.url] = r
        }
        cardHealthMap.value = next
      }
    }
  }

  async function login(username: string, password: string, turnstileToken?: string) {
    const res = await api.post<UserInfo & { token: string }>('/api/login', {
      username,
      password,
      turnstileToken,
    })
    token.value = res.data.token
    setStoredToken(res.data.token)
    user.value = {
      id: res.data.id,
      username: res.data.username,
      name: res.data.name,
      headImage: res.data.headImage,
      role: res.data.role,
      isDefaultPassword: res.data.isDefaultPassword,
    }
    visitMode.value = 0
    await bootstrap()
  }

  function updateSessionToken(nextToken: string) {
    token.value = nextToken
    setStoredToken(nextToken)
    if (user.value) {
      user.value = { ...user.value, isDefaultPassword: false }
    }
  }

  async function logout(allDevices = false) {
    await api.post('/api/logout', { allDevices }).catch(() => null)
    token.value = ''
    setStoredToken('')
    user.value = null
    visitMode.value = 1
    await bootstrap().catch(() => null)
  }

  function setNetworkMode(mode: 'wan' | 'lan', persist = false) {
    panelConfig.value.networkMode = mode
    if (persist && isAuthenticated()) {
      saveUserConfig().catch(() => null)
    }
  }

  function toggleNetworkMode() {
    setNetworkMode(panelConfig.value.networkMode === 'wan' ? 'lan' : 'wan', true)
  }

  return {
    token,
    user,
    visitMode,
    siteSetting,
    siteTitle,
    bindings,
    appVersion,
    groups,
    itemsByGroup,
    panelConfig,
    searchEngineConfig,
    activeTheme,
    themeOptions,
    activeExternalThemeUrl,
    builtinThemes,
    remoteThemes,
    themeStoreSourceUrl,
    customThemeStoreUrl,
    probe,
    probeLoading,
    cardHealthMap,
    loading,
    isAuthenticated,
    isAdmin,
    bootstrap,
    loadPublicSiteSetting,
    saveSiteSetting,
    loadGroupsAndItems,
    loadUserConfig,
    saveUserConfig,
    loadThemeStore,
    applyTheme,
    updateThemeOptions,
    applyExternalTheme,
    resetThemeToDefault,
    saveThemeStoreSource,
    createExternalThemePreview,
    loadThemeVersions,
    loadProbeSnapshot,
    checkCardsHealth,
    login,
    updateSessionToken,
    logout,
    setNetworkMode,
    toggleNetworkMode,
  }
})
