import { expect, it } from 'vitest'
import { disguiseFiles, incognitoName } from './incognito'

it('gives files and folders made-up names, the same part always the same one', () => {
  const base = incognitoName('h').replace(/\.(iso|mkv)$/, '')
  const names = disguiseFiles([{ name: 'Real/one.mkv' }, { name: 'Real/Subs/one.srt' }, { name: 'Real/Subs/two.srt' }, { name: 'Real/More/one.mkv' }], 'h').map(file => file.name)
  expect(names).toEqual([`${base}/${base}-1.mkv`, `${base}/${base}-extras-1/${base}-2.srt`, `${base}/${base}-extras-1/${base}-3.srt`, `${base}/${base}-extras-2/${base}-1.mkv`])
})
