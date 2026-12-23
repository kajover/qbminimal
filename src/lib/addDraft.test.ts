// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { addDraft, forgetDraft, rememberPlaceForNext } from './addDraft'
import { buildAddParams, DEFAULT_ADD_OPTIONS } from './addTorrent'

beforeEach(() => { localStorage.clear(); forgetDraft() })

it('starts the Add page where a search result was last added, unless something is entered there', () => {
  rememberPlaceForNext({ savePath: '/films', category: 'movies' })
  expect(addDraft.current.options).toMatchObject({ savePath: '/films', category: 'movies' })
  addDraft.current = { ...addDraft.current, links: 'magnet:?xt=1' }
  rememberPlaceForNext({ savePath: '/music', category: '' })
  expect(addDraft.current.options).toMatchObject({ savePath: '/films', category: 'movies' })
})

it('forgets what was entered', () => {
  addDraft.current = { ...addDraft.current, links: 'magnet:?xt=1' }
  forgetDraft()
  expect(addDraft.current.links).toBe('')
})

it('sends no folders under automatic management, which ignores them', () => {
  const options = { ...DEFAULT_ADD_OPTIONS, savePath: '/films', useDownloadPath: 'true' as const, downloadPath: '/tmp' }
  expect(buildAddParams(options, ['a'], 1)).toMatchObject({ savepath: '/films', downloadPath: '/tmp' })
  const automatic = buildAddParams({ ...options, autoTMM: 'true' }, ['a'], 1)
  for (const key of ['savepath', 'useDownloadPath', 'downloadPath']) expect(automatic).not.toHaveProperty(key)
})

it('keeps a folder picked on Add before any link when something is added from Search', () => {
  forgetDraft()
  addDraft.current = { ...addDraft.current, options: { ...addDraft.current.options, savePath: '/picked' } }
  rememberPlaceForNext({ savePath: '/films', category: 'movies' })
  expect(addDraft.current.options.savePath).toBe('/picked')
  forgetDraft()
})
