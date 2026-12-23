// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { SettingsView } from './SettingsView'

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SettingsView /></QueryClientProvider>)

it('keeps a setting changed while others were saved, also when Settings was left before the answer', async () => {
  vi.spyOn(qbitClient, 'getPreferences').mockResolvedValue({ dl_limit: 0, up_limit: 0 } as never)
  let answer = () => {}
  vi.spyOn(qbitClient, 'setPreferences').mockImplementation(() => new Promise<void>(resolve => { answer = resolve }))
  const first = show()
  fireEvent.click(screen.getAllByRole('button', { name: 'Speed' })[0])
  const box = (key: string) => document.getElementById(`pref-${key}`) as HTMLInputElement
  await waitFor(() => expect(box('dl_limit')).not.toBeNull())
  fireEvent.change(box('dl_limit'), { target: { value: '10' } })
  fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  fireEvent.change(box('up_limit'), { target: { value: '7' } })
  first.unmount()
  await act(async () => { answer(); await new Promise(resolve => setTimeout(resolve, 20)) })
  show()
  await waitFor(() => expect(box('up_limit')).toHaveValue(7))
})
