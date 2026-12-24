import { ChartNoAxesColumn, Download, FileText, Plus, Rss, Search, Settings, type LucideIcon } from 'lucide-react'
import { t } from '@/i18n'

export type PageId = 'torrents' | 'add' | 'rss' | 'search' | 'logs' | 'statistics' | 'settings'

const PAGES: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: 'torrents', get label() { return t('Torrents') }, icon: Download },
  { id: 'add', get label() { return t('Add') }, icon: Plus },
  { id: 'rss', label: 'RSS', icon: Rss },
  { id: 'search', get label() { return t('Search') }, icon: Search },
  { id: 'logs', get label() { return t('Logs') }, icon: FileText },
  { id: 'statistics', get label() { return t('Statistics') }, icon: ChartNoAxesColumn },
  { id: 'settings', get label() { return t('Settings') }, icon: Settings },
]

// Logs and Statistics sit apart from the other pages in the menu and sidebar, and stay off the phone tab bar.
const EXTRA: PageId[] = ['logs', 'statistics']
export const MAIN_PAGES = PAGES.filter(page => !EXTRA.includes(page.id))
export const EXTRA_PAGES = PAGES.filter(page => EXTRA.includes(page.id))

// Every page in the order the menu lists them, for the G and number keys.
export const MENU_PAGES = [...MAIN_PAGES, ...EXTRA_PAGES]
