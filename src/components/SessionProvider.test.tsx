// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { isRemembered, useRemembered } from '@/hooks/useRemembered'
import { useSession } from '@/hooks/useSession'
import { qbitClient } from '@/lib/api'
import { SessionProvider } from './SessionProvider'

it('keeps unsaved settings when a session expires, and forgets them on logout', async () => {
  vi.spyOn(qbitClient, 'checkSession').mockResolvedValue(true)
  vi.spyOn(qbitClient, 'logout').mockResolvedValue(undefined as never)
  let expire: (() => void) | null = null
  vi.spyOn(qbitClient, 'onUnauthorized').mockImplementation((handler: (() => void) | null) => { expire = handler ?? expire })
  const Page = () => {
    const { status, signOut } = useSession()
    return <button onClick={() => void signOut()}>{status}</button>
  }
  render(<QueryClientProvider client={new QueryClient()}><SessionProvider><Page /></SessionProvider></QueryClientProvider>)
  await screen.findByText('signedIn')
  renderHook(() => useRemembered('settings.edits', { dht: false }))
  renderHook(() => useRemembered('logs.shown', 'x'))
  act(() => expire!())
  expect(screen.getByText('signedOut')).toBeInTheDocument()
  expect([isRemembered('settings.edits'), isRemembered('logs.shown')]).toEqual([true, false])
  await act(async () => screen.getByRole('button').click())
  expect(isRemembered('settings.edits')).toBe(false)
})
