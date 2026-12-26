export interface UserInfo {
  id: number
  username: string
  name: string
  headImage: string
  role: number // 1 = admin, 2 = user
  status?: number
  mail?: string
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
  itemType: number // 1: text, 2: image url
  src?: string
  text?: string
  backgroundColor?: string
}

export interface ItemCard {
  id: number
  cardType: number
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
  expandParam?: Record<string, unknown>
}

export interface SearchEngine {
  id: string
  name: string
  url: string
  icon?: string
}

export interface PanelConfig {
  networkMode: 'wan' | 'lan'
  showClock: boolean
  showSearch: boolean
  showProbe: boolean
  backgroundBlur?: number
  backgroundOpacity?: number
  backgroundImage?: string
}

export interface SearchEngineConfig {
  currentId: string
  engines: SearchEngine[]
}

export interface ThemeManifestItem {
  id: string
  name: string
  description: string
  author: string
  version: string
  source: 'builtin' | 'remote'
  mode: 'light' | 'dark' | 'auto'
  previewColors: [string, string, string]
  previewUrl?: string
  repoUrl?: string
  manifestUrl?: string
  tokens?: Record<string, string>
  tags?: string[]
  compatibleWith?: 'sun-panel-cf' | 'cfsm-theme-store'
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
  createTime: number
}
