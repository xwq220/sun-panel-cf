export interface UserInfo {
  id: number
  username: string
  name: string
  headImage: string
  role: number // 1 = admin, 2 = user
  status?: number
  mail?: string
  isDefaultPassword?: boolean
}

export interface SiteSetting {
  title: string
  faviconUrl: string
  icp: string
  footerText: string
  loginBgUrl: string
  isEnableLoginCaptcha: boolean
  turnstileSiteKey: string
}

export interface ItemGroup {
  id: number
  icon: string
  title: string
  onlyName?: string
  description?: string
  sort: number
  publicVisitHide?: boolean
  userId?: number
}

export interface ItemIconMeta {
  itemType: number // 1: text, 2: image url / dashboard-icons, 3: iconify
  src?: string
  text?: string
  iconifyName?: string
  backgroundColor?: string
}

export type CardSize = '1x1' | '2x1' | '2x2'
export type WidgetType = 'probe' | 'weather' | 'notes' | 'countdown'

export interface CardExpandParam {
  cardSize?: CardSize
  widgetType?: WidgetType
  widgetCity?: string
  countdownTitle?: string
  countdownDate?: string
  [key: string]: unknown
}

export interface ItemCard {
  id: number
  cardType: number // 0: link card, 1: built-in widget
  icon: ItemIconMeta
  title: string
  onlyName?: string
  url: string
  lanUrl: string
  description: string
  openMethod: number // 1: current tab, 2: new tab, 3: popup window/iframe
  sort: number
  backgroundColor: string
  itemIconGroupId: number
  expandParam?: CardExpandParam
}

export interface SearchEngine {
  id: string
  name: string
  url: string
  icon?: string
}

export interface PanelConfig {
  schemaVersion?: number
  networkMode: 'wan' | 'lan'
  autoNetworkDetect?: boolean
  lanProbeUrls?: string[]
  showClock: boolean
  showSearch: boolean
  showProbe: boolean
  backgroundBlur?: number
  backgroundOpacity?: number
  backgroundImage?: string
  backgroundVideo?: string
}

export interface SearchEngineConfig {
  currentId: string
  engines: SearchEngine[]
}

export interface CustomSnippet {
  id: number
  name: string
  type: 'css' | 'js'
  content: string
  enabled: boolean
  sort: number
  updatedAt?: number
}

export type AmbientEffect = 'none' | 'aurora' | 'sakura' | 'stars'
export type CardStyleMode = 'detailed' | 'minimal' | 'compact'

export interface ThemeOptions {
  cardStyle?: CardStyleMode
  gridCols?: 'auto' | 4 | 5 | 6
  cardRadius?: number
  glassBlur?: number
  ambientEffect?: AmbientEffect
  wallpaperPreset?: string
  wallpaperDim?: number
  sakuraEffect?: boolean
  compactCards?: boolean
}

export interface ThemeManifestItem {
  id: string
  name: string
  subtitle?: string
  description: string
  author: string
  version: string
  source: 'builtin'
  mode: 'light' | 'dark'
  previewColors: [string, string, string]
  tokens: Record<string, string>
  tags?: string[]
}

export interface CfsmServer {
  id: string
  name: string
  region?: string
  cpu?: number
  ram_total?: number
  ram_used?: number
  disk_total?: number
  disk_used?: number
  net_in_speed?: number
  net_out_speed?: number
  os?: string
  ping_ct?: number | false | null
  ping_cu?: number | false | null
  ping_cm?: number | false | null
  last_updated?: number
  online?: boolean
}

export interface ProbeSnapshot {
  configured: boolean
  reachable: boolean
  source: string
  baseUrl: string
  cached: boolean
  fetchedAt: number
  error?: string
  summary: {
    total: number
    online: number
    offline: number
    avgCpu: number
    avgRamPercent: number
  }
  servers: CfsmServer[]
}

export interface UploadedFileItem {
  id: number
  src: string
  path: string
  fileName: string
  type: number
  ext: string
  size: number
  isPublic?: boolean
  isOwner?: boolean
  createTime: number
}

export interface WeatherData {
  city: string
  country: string
  temperature: number
  apparentTemperature: number
  humidity: number
  windSpeed: number
  weatherCode: number
  condition: string
  icon: string
  updatedAt: number
  cached?: boolean
}

export interface UrlHealthResult {
  url: string
  ok: boolean
  status: number
  latencyMs: number
}
