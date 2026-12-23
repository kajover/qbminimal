// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { toast } from '@/hooks/use-toast'
import { ApiError, qbitClient } from '@/lib/api'
import { SSLParametersForm } from './SSLParametersForm'

it('says what is expected when qBittorrent cannot read a certificate', async () => {
  vi.spyOn(qbitClient, 'getSSLParameters').mockResolvedValue({} as never)
  vi.spyOn(qbitClient, 'setSSLParameters').mockRejectedValue(new ApiError(415, 'Unsupported Media Type'))
  const failed = vi.spyOn(toast, 'error')
  render(<QueryClientProvider client={new QueryClient()}><SSLParametersForm hash="h" /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: /^SSL torrent certificate/ }))
  fireEvent.change(await screen.findByLabelText('Certificate'), { target: { value: 'not one' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save SSL settings' }))
  await waitFor(() => expect(failed).toHaveBeenCalledWith('Failed to save the SSL settings', { description: 'Only for SSL torrents. Paste each in PEM format.' }))
  expect(screen.getByLabelText('Certificate')).toHaveValue('not one')
})
