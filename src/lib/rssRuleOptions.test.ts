import { expect, it } from 'vitest'
import type { RSSRule } from '@/types'
import { episodeFilter, withRuleAdding } from './rssRuleOptions'

it.each([
  ['', ''], ['  ', ''], ['1x2;8-15;30-;', '1x2;8-15;30-;'], ['1x2;8-15', '1x2;8-15;'], ['1X2; 8-15 ;', '1x2;8-15;'], ['1x2,5', '1x2;5;'], ['01x05', '01x05;'],
  ['2', null], ['S01E02', null], ['1x', null], ['1xa;', null], ['1x1-2-3;', null],
])('reads the episodes "%s" the way qBittorrent does', (typed, stored) => expect(episodeFilter(typed)).toBe(stored))

it('turns automatic management off only when another location is entered', () => {
  const rule = { enabled: true, mustContain: '', mustNotContain: '', useRegex: false, affectedFeeds: [], assignedCategory: '', savePath: '', torrentParams: { use_auto_tmm: true, save_path: '' } } as RSSRule
  const adding = { tags: '', addStopped: '', contentLayout: '' } as const
  expect(withRuleAdding(rule, adding).torrentParams).toMatchObject({ use_auto_tmm: true })
  expect(withRuleAdding({ ...rule, savePath: '/data/tv' }, adding).torrentParams).toMatchObject({ use_auto_tmm: false, save_path: '/data/tv' })
})
