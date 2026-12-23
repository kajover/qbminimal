import { describe, expect, it } from 'vitest'
import type { Torrent } from '@/types'
import { finishFinder } from './finished'

type List = Record<string, Torrent>
const at = (progress: number, state = 'downloading', downloaded = 100): List => ({ a: { hash: 'a', name: 'a', progress, state, downloaded } as Torrent })
// Which refresh of the list says the torrent finished.
const finishedAt = (...lists: List[]) => {
  const find = finishFinder()
  return lists.flatMap((list, i) => (find(lists[i - 1], list).length ? [i] : []))
}

describe('finishFinder', () => {
  it('finds a torrent that reached 100% since the last refresh, once', () => {
    expect(finishedAt(at(0.5), at(0.9), at(1, 'uploading'), at(1, 'uploading'))).toEqual([2])
  })
  it('waits for the check after a download, even one that shows 100% meanwhile', () => {
    expect(finishedAt(at(0.9), at(0.2, 'checkingDL'), at(1, 'checkingDL'), at(1, 'stalledUP'))).toEqual([3])
  })
  it('goes on waiting when that check finds something missing', () => {
    expect(finishedAt(at(0.9), at(0.2, 'checkingDL'), at(0.95), at(1, 'uploading'))).toEqual([3])
  })
  it('leaves out a finished torrent that is checked again', () => {
    expect(finishedAt(at(1, 'uploading'), at(0, 'checkingResumeData'), at(0.5, 'checkingUP'), at(1, 'uploading'))).toEqual([])
  })
  it('leaves out one added with its files already there', () => {
    expect(finishedAt(at(0, 'stalledDL', 0), at(0.5, 'checkingDL', 0), at(1, 'stalledUP', 0))).toEqual([])
  })
  it('leaves out a finished one whose missing files are back', () => {
    expect(finishedAt(at(0, 'missingFiles'), at(0.5, 'checkingUP'), at(1, 'uploading'))).toEqual([])
    expect(finishedAt(at(0, 'missingFiles'), at(0.5, 'checkingDL'), at(0.8), at(1, 'uploading'))).toEqual([3])
  })
  it('says nothing on the first load', () => {
    expect(finishFinder()(undefined, at(1))).toEqual([])
  })
})
