// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { ConnectionBanner } from './ConnectionBanner'

it('asks again for what failed once qBittorrent can be reached', async () => {
  let up = false
  const answer = <T,>(value: T) => async () => { if (!up) throw new Error('Failed to fetch'); return value }
  vi.spyOn(qbitClient, 'getMainData').mockImplementation(answer({ rid: 1, full_update: true, torrents: {}, server_state: {} }) as never)
  const load = vi.fn(answer('loaded'))
  const Part = () => <p>{useQuery({ queryKey: ['part'], queryFn: load }).data ?? 'failed'}</p>
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><ConnectionBanner /><Part /></QueryClientProvider>)
  // The list is asked for once more before it counts as unreachable.
  await screen.findByText(/^Can't reach qBittorrent/, undefined, { timeout: 3000 })
  up = true
  await client.refetchQueries({ queryKey: ['torrents'] })
  await waitFor(() => expect(screen.getByText('loaded')).toBeInTheDocument())
  expect(load).toHaveBeenCalledTimes(2)
})
