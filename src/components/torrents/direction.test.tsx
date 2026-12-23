// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { Torrent } from '@/types'
import { setCatalogForTests, textDirection } from '@/i18n'
import { CardName } from './CardName'

afterEach(() => setCatalogForTests({}, 'en'))

it('knows which languages read right to left', () => {
  expect(textDirection()).toBe('ltr')
  setCatalogForTests({}, 'ar')
  expect(textDirection()).toBe('rtl')
})

it('cuts a name at its own end, whichever way the page reads', () => {
  render(<CardName torrent={{ hash: 'a', name: 'Fedora' } as Torrent} />)
  expect(screen.getByTitle('Fedora')).toHaveAttribute('dir', 'auto')
})
