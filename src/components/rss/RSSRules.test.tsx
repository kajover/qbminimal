// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { qbitClient } from '@/lib/api'
import { RSSRules } from './RSSRules'

it('completes the episode filter, as qBittorrent finds nothing without its last semicolon', async () => {
  vi.spyOn(qbitClient, 'getRSSRules').mockResolvedValue({})
  vi.spyOn(qbitClient, 'getRSS').mockResolvedValue({ feeds: [], folders: [], articles: {} })
  vi.spyOn(qbitClient, 'getCategories').mockResolvedValue({})
  const save = vi.spyOn(qbitClient, 'setRSSRule').mockResolvedValue(undefined)
  render(<QueryClientProvider client={new QueryClient()}><RSSRules /><Toaster /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Show' } })
  const episodes = screen.getByLabelText('Episode filter')
  fireEvent.change(episodes, { target: { value: 'S01E02' } })
  fireEvent.submit(episodes.closest('form')!)
  await waitFor(() => expect(screen.getAllByText(/^A season, then episodes/)).toHaveLength(2))
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(episodes, { target: { value: '1x2; 8-15' } })
  fireEvent.submit(episodes.closest('form')!)
  await waitFor(() => expect(save).toHaveBeenCalledWith('Show', expect.objectContaining({ episodeFilter: '1x2;8-15;' })))
})

it('does not ask for a feed while the feeds are loading or could not be loaded', async () => {
  vi.spyOn(qbitClient, 'getRSSRules').mockResolvedValue({})
  vi.spyOn(qbitClient, 'getCategories').mockResolvedValue({})
  let refuse = () => {}
  vi.spyOn(qbitClient, 'getRSS').mockImplementation(() => new Promise((_, reject) => { refuse = () => reject(new Error('no')) }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RSSRules /></QueryClientProvider>)
  await screen.findByText(/No rules/)
  fireEvent.click(screen.getByRole('button', { name: 'Add rule' }))
  await screen.findByLabelText('Name')
  expect(screen.queryByText(/^Add a feed first/)).toBeNull()
  expect(screen.getByText('Loading...')).toBeInTheDocument()
  refuse()
  expect(await screen.findByText('Couldn\'t load RSS')).toBeInTheDocument()
})
