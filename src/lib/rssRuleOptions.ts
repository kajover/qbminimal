import type { RSSRule } from '@/types'
import { parseTags } from './torrentFilters'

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
      category: rule.assignedCategory,
      save_path: rule.savePath,
      tags: parseTags(adding.tags),
      ...(stopped !== null && { stopped }),
      ...(layout && { content_layout: layout }),
    },
  }
}
