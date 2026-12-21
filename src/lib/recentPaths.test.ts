// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { recentPaths, rememberPath } from './recentPaths'

beforeEach(() => localStorage.clear())

it('keeps the last eight paths, newest first, each once', () => {
  for (let i = 1; i <= 9; i++) rememberPath(`/data/${i}`)
  rememberPath(' /data/5 ')
  rememberPath('  ')
  expect(recentPaths()).toEqual(['/data/5', '/data/9', '/data/8', '/data/7', '/data/6', '/data/4', '/data/3', '/data/2'])
})

it('starts over from something unreadable', () => {
  localStorage.setItem('qbminimal.recentPaths', '{oops')
  expect(recentPaths()).toEqual([])
})
