import type { Component } from 'vue'
import {
  Bookmark,
  Bot,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Database,
  Film,
  Folder,
  Gamepad2,
  Globe,
  HardDrive,
  Home,
  LayoutGrid,
  Radio,
  Server,
  Shield,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-vue-next'

export interface GroupIconOption {
  name: string
  label: string
  component: Component
}

export const GROUP_ICON_OPTIONS: GroupIconOption[] = [
  { name: 'LayoutGrid', label: '网格', component: LayoutGrid },
  { name: 'Cloud', label: '云服务', component: Cloud },
  { name: 'Code2', label: '开发', component: Code2 },
  { name: 'Server', label: '服务器', component: Server },
  { name: 'HardDrive', label: 'NAS存储', component: HardDrive },
  { name: 'Film', label: '影音', component: Film },
  { name: 'Home', label: '智能家居', component: Home },
  { name: 'Shield', label: '安全网络', component: Shield },
  { name: 'Terminal', label: '终端运维', component: Terminal },
  { name: 'Database', label: '数据库', component: Database },
  { name: 'Bot', label: 'AI 工具', component: Bot },
  { name: 'Bookmark', label: '书签收藏', component: Bookmark },
  { name: 'Globe', label: '网站导航', component: Globe },
  { name: 'Compass', label: '探索', component: Compass },
  { name: 'Wrench', label: '实用工具', component: Wrench },
  { name: 'Cpu', label: '监控计算', component: Cpu },
  { name: 'Radio', label: '订阅资讯', component: Radio },
  { name: 'Gamepad2', label: '娱乐游戏', component: Gamepad2 },
  { name: 'Folder', label: '文件夹', component: Folder },
  { name: 'Sparkles', label: '精选', component: Sparkles },
]

const ICON_MAP: Record<string, Component> = Object.fromEntries(
  GROUP_ICON_OPTIONS.map((item) => [item.name, item.component]),
)

export function resolveGroupIcon(name?: string): Component {
  if (!name) return LayoutGrid
  return ICON_MAP[name] || LayoutGrid
}
