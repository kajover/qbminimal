// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { SettingsView } from './SettingsView'

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SettingsView /></QueryClientProvider>)
const field = () => screen.getByRole('searchbox', { name: 'Search' })

it('leaves the Enter and Esc that finish a word in Chinese, Japanese or Korean alone', () => {
  show()
  fireEvent.change(field(), { target: { value: 'theme' } })
  fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })
  fireEvent.keyDown(field(), { key: 'Escape', isComposing: true })
  expect(field()).toHaveValue('theme')
  fireEvent.keyDown(field(), { key: 'Enter' })
  expect(field()).toHaveValue('')
})

it('says that qBittorrent\'s settings couldn\'t be loaded, not that nothing was found', async () => {
  vi.spyOn(qbitClient, 'getPreferences').mockRejectedValue(new Error('Failed to fetch'))
  show()
  fireEvent.change(field(), { target: { value: 'port' } })
  expect(await screen.findByText('Couldn\'t load qBittorrent\'s settings')).toBeInTheDocument()
  expect(screen.queryByText('Nothing found')).toBeNull()
})
