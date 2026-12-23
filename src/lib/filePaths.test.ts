import { describe, expect, it } from 'vitest'
import { filesFolder, getNameProblem, getRenamedPath, pathInFolder } from './filePaths'

describe('getRenamedPath', () => {
  it('keeps the folders and replaces the last part', () => {
    expect(getRenamedPath('Show/Season 1/ep1.mkv', 'Episode 1.mkv')).toBe('Show/Season 1/Episode 1.mkv')
  })

  it('renames a top-level item', () => {
    expect(getRenamedPath('movie.mkv', 'film.mkv')).toBe('film.mkv')
  })
})

describe('getNameProblem', () => {
  it('accepts an ordinary name', () => {
    expect(getNameProblem('Episode 1.mkv')).toBeNull()
  })

  it.each([[''], ['   '], ['a/b'], ['a\\b'], ['..']])('rejects %j', (name) => {
    expect(getNameProblem(name)).not.toBeNull()
  })
})

describe('filesFolder', () => {
  it('is the folder for incomplete files while the files are there', () => {
    expect(filesFolder({ save_path: '/data', download_path: '/part', content_path: '/part/Show' })).toBe('/part')
    expect(filesFolder({ save_path: '/data', download_path: '/part', content_path: '/data/Show' })).toBe('/data')
  })

  it('tells folders inside each other and alike names apart', () => {
    expect(filesFolder({ save_path: '/data/', download_path: '/data/part', content_path: '/data/part/Show' })).toBe('/data/part')
    expect(filesFolder({ save_path: '/part/done', download_path: '/part', content_path: '/part/done/Show' })).toBe('/part/done')
    expect(filesFolder({ save_path: '/partly', download_path: '/part', content_path: '/partly/Show' })).toBe('/partly')
    expect(filesFolder({ save_path: 'C:\\data', download_path: 'C:\\part', content_path: 'C:\\part\\Show' })).toBe('C:\\part')
  })

  it('is the save path without a folder for incomplete files, or when nothing says where they are', () => {
    expect(filesFolder({ save_path: '/data', download_path: '', content_path: '/data/Show' })).toBe('/data')
    expect(filesFolder({ save_path: '/data', content_path: undefined })).toBe('/data')
  })
})

it('writes a file\'s place as the server\'s system does', () => {
  expect(pathInFolder('/data/', 'Show/1.mkv')).toBe('/data/Show/1.mkv')
  expect(pathInFolder('C:\\Files\\', 'Show/1.mkv')).toBe('C:\\Files\\Show\\1.mkv')
  expect(pathInFolder('\\\\nas\\share', 'Show/1.mkv')).toBe('\\\\nas\\share\\Show\\1.mkv')
  expect(pathInFolder(undefined, 'Show/1.mkv')).toBe('Show/1.mkv')
})
