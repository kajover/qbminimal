// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { confirmAdded, toast } from './use-toast'

const texts = () => [...document.querySelectorAll('[data-sonner-toast]:not([data-removed="true"]) [data-title]')].map(e => e.textContent)
const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 60)))

describe('repeated confirmations', () => {
  afterEach(async () => {
    toast.dismiss()
    await waitFor(() => expect(texts()).toEqual([]))
  })

  it('counts torrents added one after the other in one notification', async () => {
    render(<Toaster />)
    act(() => confirmAdded('Torrent added', 1))
    expect(await screen.findByText('Torrent added')).toBeInTheDocument()
    act(() => { confirmAdded('1 added', 1); confirmAdded('2 added', 2) })
    await settle()
    expect(texts()).toEqual(['4 added'])
  })

  it('moves the count to the front when something else has come since', async () => {
    render(<Toaster />)
    act(() => { confirmAdded('1 added', 1); toast.error('Failed') })
    await settle()
    act(() => confirmAdded('1 added', 1))
    await waitFor(() => expect(texts()).toEqual(['2 added', 'Failed']))
  })

  it('shows the same confirmation once, and different ones apart', async () => {
    render(<Toaster />)
    act(() => { toast.success('Rule saved'); toast.success('Rule saved'); toast.success('Cookies saved') })
    await settle()
    expect(texts()).toEqual(['Cookies saved', 'Rule saved'])
  })

  it('starts from the beginning once the last one is gone', async () => {
    render(<Toaster />)
    act(() => confirmAdded('1 added', 1))
    await settle()
    act(() => { toast.dismiss() })
    await waitFor(() => expect(texts()).toEqual([]))
    act(() => confirmAdded('1 added', 1))
    await settle()
    expect(texts()).toEqual(['1 added'])
  })
})
