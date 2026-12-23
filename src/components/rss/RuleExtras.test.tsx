// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { toast } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import type { RSSRule } from '@/types'
import { RuleMenu } from './RuleExtras'

const old = { enabled: true, mustContain: 'old', previouslyMatchedEpisodes: ['1x01'] } as unknown as RSSRule

// The client keeps each method it hands out, so each is replaced once for all tests.
const rules = vi.spyOn(qbitClient, 'getRSSRules').mockImplementation(async () => ({ Show: { ...old, mustContain: 'new' } }))
const save = vi.spyOn(qbitClient, 'setRSSRule').mockResolvedValue(undefined as never)

const show = (page: ReactElement, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => {
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>)
  return client
}
afterEach(() => save.mockClear())

const open = async (item: string) => {
  show(<RuleMenu name="Show" rule={old} existing={['Show']} onEdit={() => undefined} onDelete={() => undefined} />)
  fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for Show' }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

it('clears the episodes of the rule as it is now, not as the page read it', async () => {
  await open('Clear downloaded episodes')
  fireEvent.click(await screen.findByRole('button', { name: 'Clear' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith('Show', expect.objectContaining({ mustContain: 'new', previouslyMatchedEpisodes: [] })))
})

it('copies the rule as it is now', async () => {
  await open('Copy rule')
  fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith('Show (copy)', expect.objectContaining({ mustContain: 'new', previouslyMatchedEpisodes: [] })))
})

it('does not say a rule was renamed or copied when its new name was taken elsewhere meanwhile', async () => {
  rules.mockResolvedValue({ Show: old, Taken: old })
  const rename = vi.spyOn(qbitClient, 'renameRSSRule').mockResolvedValue(undefined as never)
  for (const [item, button] of [['Rename', 'Rename'], ['Copy rule', 'Copy']]) {
    await open(item)
    fireEvent.change(await screen.findByLabelText('New rule name'), { target: { value: 'Taken' } })
    fireEvent.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(screen.getByRole('button', { name: button })).toBeEnabled())
    expect(screen.getByLabelText('New rule name')).toBeInTheDocument()
    cleanup()
  }
  expect(rename).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it('does not say a rule deleted elsewhere was renamed or cleared', async () => {
  rules.mockResolvedValue({})
  const rename = vi.spyOn(qbitClient, 'renameRSSRule').mockResolvedValue(undefined as never)
  rename.mockClear()
  const [good, bad] = [vi.spyOn(toast, 'success'), vi.spyOn(toast, 'error')]
  await open('Rename')
  fireEvent.change(await screen.findByLabelText('New rule name'), { target: { value: 'Other' } })
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
  await waitFor(() => expect(bad).toHaveBeenCalledTimes(1))
  cleanup()
  await open('Clear downloaded episodes')
  fireEvent.click(await screen.findByRole('button', { name: 'Clear' }))
  await waitFor(() => expect(bad).toHaveBeenCalledTimes(2))
  expect(good).not.toHaveBeenCalled()
  expect(rename).not.toHaveBeenCalled()
})
