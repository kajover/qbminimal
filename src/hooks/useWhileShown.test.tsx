// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { RSSPromptDialog } from '@/components/rss/RSSPromptDialog'
import type { Prompt } from '@/components/rss/rssActions'
import { RSSRules } from '@/components/rss/RSSRules'
import { BulkPromptDialog } from '@/components/torrents/BulkPromptDialog'
import type { BulkPrompt } from '@/components/torrents/bulkActions'
import { qbitClient } from '@/lib/api'
import type { Torrent } from '@/types'

const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } })}>{ui}</QueryClientProvider>)

// Answers when told to.
const slowly = () => {
  let answer = () => {}
  const promise = new Promise<undefined>(resolve => { answer = () => resolve(undefined) })
  return { promise, answer: () => act(async () => { answer(); await new Promise(resolve => setTimeout(resolve, 20)) }) }
}

it('leaves an RSS dialog opened meanwhile as it is', async () => {
  const slow = slowly()
  const add = vi.spyOn(qbitClient, 'addRSSFeed').mockReturnValue(slow.promise)
  function Page() {
    const [prompt, setPrompt] = useState<Prompt | null>({ kind: 'addFeed' })
    return prompt ? <RSSPromptDialog prompt={prompt} folders={[]} onClose={() => setPrompt(null)} /> : <button onClick={() => setPrompt({ kind: 'addFolder' })}>next</button>
  }
  show(<Page />)
  const box = screen.getByRole('textbox')
  fireEvent.change(box, { target: { value: 'https://a.test/rss' } })
  fireEvent.submit(box.closest('form')!)
  await waitFor(() => expect(add).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(await screen.findByText('next'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Linux' } })
  await slow.answer()
  expect(screen.getByRole('textbox')).toHaveValue('Linux')
})

it('leaves an action\'s dialog opened meanwhile as it is', async () => {
  const slow = slowly()
  const move = vi.spyOn(qbitClient, 'setLocation').mockReturnValue(slow.promise)
  function Page() {
    const [prompt, setPrompt] = useState<BulkPrompt | null>('location')
    return <><button onClick={() => setPrompt('comment')}>next</button><BulkPromptDialog torrents={[{ hash: 'h', name: 'x', tags: '', save_path: '/a' } as Torrent]} prompt={prompt} onClose={() => setPrompt(null)} /></>
  }
  show(<Page />)
  fireEvent.submit(screen.getByRole('textbox').closest('form')!)
  await waitFor(() => expect(move).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(await screen.findByText('next'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'mine' } })
  await slow.answer()
  expect(screen.getByRole('textbox')).toHaveValue('mine')
})

it('saves a rule once, however often Save is pressed, and leaves the next one open', async () => {
  const slow = slowly()
  vi.spyOn(qbitClient, 'getRSSRules').mockImplementation(async () => { await slow.promise; return {} })
  const save = vi.spyOn(qbitClient, 'setRSSRule').mockResolvedValue(undefined)
  show(<RSSRules />)
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'One' } })
  const button = screen.getByRole('button', { name: 'Save' })
  fireEvent.click(button)
  fireEvent.click(button)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Two' } })
  await slow.answer()
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
  await act(() => new Promise(resolve => setTimeout(resolve, 30)))
  expect(screen.getByLabelText('Name')).toHaveValue('Two')
  expect(save).toHaveBeenCalledTimes(1)
})
