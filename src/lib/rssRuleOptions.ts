import type { RSSRule } from '@/types'
import { parseTags } from './torrentFilters'

// A rule's episodes as qBittorrent reads them, such as "1x2;8-15;30-;". Without the last semicolon, or
// with a space in it, qBittorrent takes the rule but never finds a match. Null when it can't be read.
export function episodeFilter(text: string): string | null {
  const parts = text.toLowerCase().replace(/\s+/g, '').split(/[;,]/).filter(Boolean)
  if (!parts.length) return ''
  const filter = `${parts.join(';')};`
  return /^\d{1,4}x(\d{1,4}(-\d{0,4})?;)+$/.test(filter) ? filter : null
}

// What a rule does with the torrents it adds, beyond category and save location. qBittorrent 4.6
// and newer keep these in torrentParams, which wins over the older top-level fields when present,
// so both are written.
export type Choice3 = '' | 'true' | 'false'
export type ContentLayout = '' | 'Original' | 'Subfolder' | 'NoSubfolder'

export interface RuleAdding {
  tags: string
  // '' follows qBittorrent's global setting.
  addStopped: Choice3
  contentLayout: ContentLayout
}

const LAYOUTS: ContentLayout[] = ['Original', 'Subfolder', 'NoSubfolder']

export function ruleAdding(rule: RSSRule): RuleAdding {
  const params = rule.torrentParams ?? {}
  const stopped = 'stopped' in params ? params.stopped : rule.addPaused
  const layout = String(('content_layout' in params ? params.content_layout : rule.torrentContentLayout) ?? '')
  return {
    tags: Array.isArray(params.tags) ? params.tags.join(', ') : '',
    addStopped: typeof stopped === 'boolean' ? String(stopped) as Choice3 : '',
    contentLayout: LAYOUTS.includes(layout as ContentLayout) ? layout as ContentLayout : '',
  }
}

// The rule as qBittorrent stores it, with the category, save location and the choices above.
export function withRuleAdding(rule: RSSRule, adding: RuleAdding): RSSRule {
  const { stopped: _stopped, content_layout: _layout, ...params } = rule.torrentParams ?? {}
  const stopped = adding.addStopped === '' ? null : adding.addStopped === 'true'
  const layout = adding.contentLayout || null
  return {
    ...rule,
    addPaused: stopped,
    torrentContentLayout: layout,
    torrentParams: {
      // A rule saved before had its location decide this; a set save location means manual mode.
      ...(!rule.torrentParams && rule.savePath && { use_auto_tmm: false }),
      ...params,
      // qBittorrent ignores the location with automatic management, so entering another turns that off.
      ...(rule.savePath && rule.torrentParams && rule.savePath !== rule.torrentParams.save_path && { use_auto_tmm: false }),
      category: rule.assignedCategory,
      save_path: rule.savePath,
      tags: parseTags(adding.tags),
      ...(stopped !== null && { stopped }),
      ...(layout && { content_layout: layout }),
    },
  }
}

// `now` with what differs between `before` and `after`: a key changed or added takes its new value, one left out goes.
export function changedOnTop<T extends object>(now: T, before: T, after: T): T {
  const result = { ...now }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue
    if (key in after) result[key] = after[key]
    else delete result[key]
  }
  return result
}
