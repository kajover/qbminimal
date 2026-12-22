import { expect, it } from 'vitest'
import { episodeFilter } from './rssRuleOptions'

it.each([
  ['', ''], ['  ', ''], ['1x2;8-15;30-;', '1x2;8-15;30-;'], ['1x2;8-15', '1x2;8-15;'], ['1X2; 8-15 ;', '1x2;8-15;'], ['1x2,5', '1x2;5;'], ['01x05', '01x05;'],
  ['2', null], ['S01E02', null], ['1x', null], ['1xa;', null], ['1x1-2-3;', null],
])('reads the episodes "%s" the way qBittorrent does', (typed, stored) => expect(episodeFilter(typed)).toBe(stored))
