// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import * as toasts from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import * as clipboard from '@/lib/clipboard'
import { ApiKeyField } from './CustomFields'

it('says so when the new key can\'t be copied, as it\'s shown only once', async () => {
  vi.spyOn(qbitClient, 'rotateApiKey').mockResolvedValue('qbt_new')
  vi.spyOn(clipboard, 'copyText').mockResolvedValue(false)
  const error = vi.spyOn(toasts.toast, 'error')
  const client = new QueryClient()
  client.setQueryData(['app', 'webApiVersion'], '2.15.1')
  render(<QueryClientProvider client={client}><ApiKeyField value="" /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: /^Create a(n API)? key/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Create' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))
  await waitFor(() => expect(error).toHaveBeenCalledWith("Couldn't copy API key"))
})
