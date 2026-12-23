// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { RSSPromptDialog } from './RSSPromptDialog'

it('just closes when a feed keeps its name, as qBittorrent refuses a name already taken', () => {
  const move = vi.spyOn(qbitClient, 'moveRSSItem').mockResolvedValue(undefined as never)
  const onClose = vi.fn()
  render(<QueryClientProvider client={new QueryClient()}><RSSPromptDialog prompt={{ kind: 'rename', path: 'News\\Feed' } as never} folders={[]} onClose={onClose} /></QueryClientProvider>)
  fireEvent.submit(screen.getByRole('textbox').closest('form')!)
  expect(onClose).toHaveBeenCalled()
  expect(move).not.toHaveBeenCalled()
})
