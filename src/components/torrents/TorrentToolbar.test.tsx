// @vitest-environment jsdom
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { TorrentList } from '@/hooks/useTorrentList'
import { QuickSearchField } from './TorrentToolbar'

const setQuery = vi.fn()
function Page() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setOpen(false)}>Close</button>
      {open && <QuickSearchField list={{ query: '', setQuery } as unknown as TorrentList} wide={false} onClose={() => setOpen(false)} />}
    </>
  )
}

it('drops what was typed when Escape closes the search, and applies it when it is closed otherwise', async () => {
  const { unmount } = render(<Page />)
  await userEvent.type(screen.getByLabelText('Search'), 'abc')
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByLabelText('Search')).toBeNull()
  expect(setQuery).not.toHaveBeenCalledWith('abc')
  unmount()

  render(<Page />)
  await userEvent.type(screen.getByLabelText('Search'), 'abc')
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(setQuery).toHaveBeenLastCalledWith('abc')
})
