import { describe, expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { renameCategory, renameTag, type LabelClient } from './renameLabels'

const client = (): LabelClient & Record<string, ReturnType<typeof vi.fn>> => ({
  createCategory: vi.fn(async () => undefined), editCategory: vi.fn(async () => undefined), setCategory: vi.fn(async () => undefined), removeCategories: vi.fn(async () => undefined),
  createTags: vi.fn(async () => undefined), addTags: vi.fn(async () => undefined), removeTags: vi.fn(async () => undefined), deleteTags: vi.fn(async () => undefined),
  getRSSRules: vi.fn(async () => ({})), setRSSRule: vi.fn(async () => undefined),
})
const torrents = [
  { hash: 'a', category: 'Linux', tags: 'iso, stable' },
  { hash: 'b', category: 'Movies', tags: 'hd' },
  { hash: 'c', category: 'Linux', tags: '' },
] as Torrent[]

describe('renaming', () => {
  it('moves a category\'s torrents to the new name and keeps its save path', async () => {
    const api = client()
    await renameCategory(api, torrents, 'Linux', 'Distros', '/data/linux')
    expect(api.createCategory).toHaveBeenCalledWith('Distros', '/data/linux', undefined)
    expect(api.setCategory).toHaveBeenCalledWith(['a', 'c'], 'Distros')
    expect(api.removeCategories).toHaveBeenCalledWith(['Linux'])
  })

  it('moves subcategories and their torrents along', async () => {
    const api = client()
    const list = [...torrents, { hash: 'd', category: 'Linux/Arm', tags: '' }] as Torrent[]
    await renameCategory(api, list, 'Linux', 'Distros', '/data/linux', undefined, { Linux: { name: 'Linux' }, 'Linux/Arm': { name: 'Linux/Arm', savePath: '/data/arm' }, LinuxOther: { name: 'LinuxOther' } })
    expect(api.createCategory).toHaveBeenCalledWith('Distros/Arm', '/data/arm', expect.objectContaining({ incomplete: 'global' }))
    expect(api.createCategory).toHaveBeenCalledTimes(2)
    expect(api.setCategory).toHaveBeenCalledWith(['d'], 'Distros/Arm')
    expect(api.setCategory).toHaveBeenCalledWith(['a', 'c'], 'Distros')
  })

  it('takes RSS rules along', async () => {
    const api = client()
    const setRule = vi.mocked(api.setRSSRule)
    vi.mocked(api.getRSSRules).mockResolvedValue({
      Old: { assignedCategory: 'Linux' },
      Sub: { assignedCategory: 'Linux/Arm', torrentParams: { category: 'Linux/Arm', tags: ['iso', 'x'], save_path: '/a' } },
      Other: { assignedCategory: 'LinuxOther' },
    } as never)
    await renameCategory(api, torrents, 'Linux', 'Distros', '')
    expect(setRule.mock.calls).toEqual([
      ['Old', { assignedCategory: 'Distros' }],
      ['Sub', { assignedCategory: 'Distros/Arm', torrentParams: { category: 'Distros/Arm', tags: ['iso', 'x'], save_path: '/a' } }],
    ])
    setRule.mockClear()
    await renameTag(api, torrents, 'iso', 'image')
    expect(setRule.mock.calls).toEqual([['Sub', { assignedCategory: 'Linux/Arm', torrentParams: { category: 'Linux/Arm', tags: ['image', 'x'], save_path: '/a' } }]])
  })

  it('moves a tag to the new name on every torrent that has it', async () => {
    const api = client()
    await renameTag(api, torrents, 'iso', 'image')
    expect(api.createTags).toHaveBeenCalledWith(['image'])
    expect(api.addTags).toHaveBeenCalledWith(['a'], ['image'])
    expect(api.removeTags).toHaveBeenCalledWith(['a'], ['iso'])
    expect(api.deleteTags).toHaveBeenCalledWith(['iso'])
  })

  it('renames an unused tag without touching any torrent', async () => {
    const api = client()
    await renameTag(api, torrents, 'unused', 'other')
    expect(api.addTags).not.toHaveBeenCalled()
    expect(api.deleteTags).toHaveBeenCalledWith(['unused'])
  })
})

it('finishes a rename that stopped halfway', async () => {
  const api = client()
  await renameCategory(api, [torrents[0]], 'Linux', 'Distros', '/new', undefined, { Linux: { name: 'Linux' }, Distros: { name: 'Distros' }, 'Linux/Arm': { name: 'Linux/Arm' }, 'Distros/Arm': { name: 'Distros/Arm' } })
  expect(api.createCategory).not.toHaveBeenCalled()
  expect(api.editCategory).toHaveBeenCalledWith('Distros', '/new', undefined)
  expect(api.setCategory).toHaveBeenCalledWith(['a'], 'Distros')
  expect(api.removeCategories).toHaveBeenCalledWith(['Linux'])
})
