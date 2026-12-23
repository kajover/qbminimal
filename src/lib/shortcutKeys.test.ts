import { expect, it } from 'vitest'
import { pressedKey } from './shortcutKeys'

it.each([
  ['English', 's', 'KeyS', 's'],
  ['English with Shift', 'S', 'KeyS', 's'],
  ['French, where A is on the Q key', 'a', 'KeyQ', 'a'],
  ['Russian', 'ы', 'KeyS', 's'],
  ['Greek', 'σ', 'KeyS', 's'],
  ['Arabic', 'س', 'KeyS', 's'],
  ['Arabic digits', '٣', 'Digit3', '3'],
  ['a named key', 'Escape', 'Escape', 'escape'],
  ['a question mark in Russian', '?', 'Digit7', '?'],
])('reads the key as the shortcuts name it: %s', (_name, key, code, expected) => {
  expect(pressedKey({ key, code })).toBe(expected)
})
