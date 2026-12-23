// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ArticleList } from './ArticleList'

it('counts an article opened with the middle button as opened', () => {
  const onOpened = vi.fn()
  render(<ArticleList articles={[{ id: '1', feedUID: 'f', title: 'News', link: 'https://a.test/1', isRead: false }]} onOpened={onOpened} onDownload={() => {}} />)
  for (const link of screen.getAllByRole('link')) {
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, button: 2 }))
  }
  expect(onOpened).toHaveBeenCalledTimes(2)
})
