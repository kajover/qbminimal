// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'

const api = vi.hoisted(() => ({
  getTags: async () => ['iso', 'hd', 'old'],
  addTags: vi.fn(async () => undefined),
  removeTags: vi.fn(async () => undefined),
  getMainData: vi.fn(async (): Promise<unknown> => ({ rid: 1, full_update: true, torrents: {} })),
  getCategories: async () => ({ linux: { name: 'linux', savePath: '' } }),
  setCategory: vi.fn(async () => undefined),
  setComment: vi.fn(async () => undefined),
  moveInQueue: vi.fn(async () => undefined),
  setShareLimits: vi.fn(async () => undefined),
}))

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, qbitClient: new Proxy(api, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => []) }) }
})

const { BulkPromptDialog } = await import('./BulkPromptDialog')
const { loadBarActions } = await import('@/lib/actionBar')

const torrent = (hash: string, tags: string) => ({ hash, name: hash, tags, category: '', priority: 0 }) as Torrent

describe('Set tags', () => {
  it('starts from the tags the torrents have, and adds and removes only what changed', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><BulkPromptDialog torrents={[torrent('a', 'iso, hd'), torrent('b', 'iso')]} prompt="setTags" onClose={() => {}} /></QueryClientProvider>)
    const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) })

    // Both have iso, only one has hd, neither has old.
    await waitFor(() => expect(box('old')).toHaveAttribute('aria-checked', 'false'))
    expect(box('iso')).toHaveAttribute('aria-checked', 'true')
    expect(box('hd')).toHaveAttribute('aria-checked', 'mixed')

    await userEvent.click(box('hd'))
    expect(box('hd')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(box('iso'))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'new')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => expect(api.addTags).toHaveBeenCalledWith(['a', 'b'], ['hd', 'new']))
    expect(api.removeTags).toHaveBeenCalledWith(['a', 'b'], ['iso'])
  })

  it('turns pinned Add tags and Remove tags into one Set tags', () => {
    localStorage.setItem('qbminimal.actionBar', JSON.stringify(['recheck', 'addTags', 'removeTags']))
    expect(loadBarActions('wide')).toEqual(['recheck', 'setTags'])
    localStorage.clear()
  })
})

describe('typed tags', () => {
  it('takes a typed name as that tag, or a new one', async () => {
    const { typedTags } = await import('@/lib/tagChanges')
    expect(typedTags('Movies', ['movies'])).toEqual(['movies'])
    expect(typedTags('linux', ['Linux', 'linux'])).toEqual(['linux'])
    expect(typedTags('4k, new', ['4k-hdr'])).toEqual(['4k', 'new'])
  })
})

describe('torrents that differ', () => {
  const show = (torrents: Torrent[], prompt: 'category' | 'comment' | 'queuePosition' | 'shareLimits') => {
    const onClose = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><BulkPromptDialog torrents={torrents} prompt={prompt} onClose={onClose} /></QueryClientProvider>)
    return { onClose, apply: () => userEvent.click(screen.getByRole('button', { name: 'Apply' })) }
  }
  const differing = [{ ...torrent('a', ''), category: 'linux', comment: 'one' }, { ...torrent('b', ''), category: 'other', comment: 'two' }]

  it('keeps their categories until one is picked', async () => {
    const { onClose, apply } = show(differing, 'category')
    await apply()
    expect(onClose).toHaveBeenCalled()
    expect(api.setCategory).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'No category' }))
    await apply()
    await waitFor(() => expect(api.setCategory).toHaveBeenCalledWith(['a', 'b'], ''))
  })

  it('keeps their comments until something is typed', async () => {
    const { onClose, apply } = show(differing, 'comment')
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveAttribute('placeholder', 'Unchanged')
    await apply()
    expect(onClose).toHaveBeenCalled()
    expect(api.setComment).not.toHaveBeenCalled()
  })

  it('keeps their seeding limits until some are chosen', async () => {
    const limited = differing.map((one, i) => ({ ...one, ratio_limit: i + 1, seeding_time_limit: -1, inactive_seeding_time_limit: -1 }))
    const { onClose, apply } = show(limited, 'shareLimits')
    const choice = screen.getByRole('combobox', { name: 'Seeding limits' })
    expect(choice).toHaveDisplayValue('Unchanged')
    await apply()
    expect(onClose).toHaveBeenCalled()
    expect(api.setShareLimits).not.toHaveBeenCalled()
    await userEvent.selectOptions(choice, 'none')
    await apply()
    await waitFor(() => expect(api.setShareLimits).toHaveBeenCalledWith(['a', 'b'], expect.objectContaining({ ratioLimit: -1, inactiveSeedingTimeLimit: -1 })))
  })

  it('says when reaching the limits deletes files', () => {
    show(differing.map(one => ({ ...one, ratio_limit: 2, seeding_time_limit: -1, inactive_seeding_time_limit: -1, share_limit_action: 'RemoveWithContent' })), 'shareLimits')
    expect(screen.getByRole('alert')).toHaveTextContent('Remove the torrent and delete its files')
  })

  it('still erases a comment they share', async () => {
    const { apply } = show(differing.map(one => ({ ...one, comment: 'same' })), 'comment')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Comment' }))
    await apply()
    await waitFor(() => expect(api.setComment).toHaveBeenCalledWith(['a', 'b'], ''))
  })

  it('moves from the queue position a torrent has by now', async () => {
    const queue = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`q${i + 1}`, { ...torrent(`q${i + 1}`, ''), priority: i + 1 }]))
    api.getMainData.mockResolvedValue({ rid: 1, full_update: true, torrents: queue })
    // Opened while it was at 10; one above it has finished since.
    const { apply } = show([{ ...torrent('q9', ''), priority: 10 }], 'queuePosition')
    await screen.findByText(/20 its end/)
    await userEvent.clear(screen.getByRole('spinbutton'))
    await userEvent.type(screen.getByRole('spinbutton'), '8')
    await apply()
    await waitFor(() => expect(api.moveInQueue).toHaveBeenCalledWith(['q9'], 'up'))
    await screen.findByRole('button', { name: 'Apply' })
    expect(api.moveInQueue).toHaveBeenCalledTimes(1)
  })
})

it.each([['category', 'New category: xyz'], ['setTags', 'New tag: xyz']] as const)('shows a new name that was picked as ticked (%s)', async (prompt, create) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><BulkPromptDialog torrents={[torrent('a', '')]} prompt={prompt} onClose={() => {}} /></QueryClientProvider>)
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'xyz')
  await userEvent.click(await screen.findByText(create))
  const row = screen.getAllByText('xyz').map(text => text.closest('[aria-checked="true"], [aria-pressed="true"]')).find(Boolean)
  expect(row).toBeTruthy()
})
