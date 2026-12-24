import { describe, expect, it } from 'vitest'
import { DEFAULT_ADD_OPTIONS, buildAddParams, defaultDownloadPath, defaultSavePath, describeAddResult, magnetHash, parseLinks, readMetadata, selectedSize } from './addTorrent'

describe('parseLinks', () => {
  it('counts a link pasted twice once', () => {
    expect(parseLinks('magnet:?a\nhttps://x.test/a.torrent\n magnet:?a ')).toEqual(['magnet:?a', 'https://x.test/a.torrent'])
  })
  it('keeps one link per non-blank line', () => {
    expect(parseLinks(' magnet:?a \n\nhttps://x.test/a.torrent\n')).toEqual(['magnet:?a', 'https://x.test/a.torrent'])
  })
})

describe('buildAddParams', () => {
  it('sends only the links when nothing else is chosen', () => {
    expect(buildAddParams(DEFAULT_ADD_OPTIONS, ['magnet:?a', 'magnet:?b'], 2)).toEqual({ urls: 'magnet:?a\nmagnet:?b' })
  })

  it('maps the chosen options to qBittorrent\'s names', () => {
    const params = buildAddParams({
      ...DEFAULT_ADD_OPTIONS,
      category: 'Linux',
      tags: 'iso, , stable',
      savePath: ' /srv ',
      useDownloadPath: 'true',
      downloadPath: '/tmp',
      contentLayout: 'NoSubfolder',
      start: 'false',
      stopCondition: 'FilesChecked',
      skipChecking: true,
      dlLimitKiB: '100',
      upLimitKiB: '0',
    }, ['magnet:?a'], 1)
    expect(params).toEqual({
      urls: 'magnet:?a',
      category: 'Linux',
      tags: 'iso,stable',
      savepath: '/srv',
      useDownloadPath: 'true',
      downloadPath: '/tmp',
      contentLayout: 'NoSubfolder',
      stopped: 'true',
      skip_checking: 'true',
      seedMode: 'true',
      dlLimit: '102400',
      upLimit: '-1',
    })
  })

  it('sends a stop condition only for torrents that start', () => {
    // Never is said too: with nothing sent, qBittorrent stops it where its own setting says so.
    expect(buildAddParams({ ...DEFAULT_ADD_OPTIONS, stopCondition: 'None' }, ['m'], 1)).toMatchObject({ stopCondition: 'None' })
    expect(buildAddParams(DEFAULT_ADD_OPTIONS, ['m'], 1)).not.toHaveProperty('stopCondition')
    expect(buildAddParams({ ...DEFAULT_ADD_OPTIONS, start: 'true', stopCondition: 'MetadataReceived' }, ['m'], 1)).toMatchObject({ stopped: 'false', stopCondition: 'MetadataReceived' })
  })

  it('sends custom seeding limits with their action', () => {
    const params = buildAddParams({ ...DEFAULT_ADD_OPTIONS, shareLimits: { mode: 'custom', ratio: '2', seedingMinutes: '', inactiveMinutes: '', action: 'Stop' } }, ['m'], 1)
    expect(params).toMatchObject({ ratioLimit: '2', seedingTimeLimit: '-1', inactiveSeedingTimeLimit: '-1', shareLimitAction: 'Stop' })
  })

  it('refuses a new name for several torrents', () => {
    expect(typeof buildAddParams({ ...DEFAULT_ADD_OPTIONS, rename: 'x' }, ['a', 'b'], 2)).toBe('string')
  })

  it('refuses negative speed limits', () => {
    expect(typeof buildAddParams({ ...DEFAULT_ADD_OPTIONS, dlLimitKiB: '-5' }, ['a'], 1)).toBe('string')
  })
})

describe('describeAddResult', () => {
  it('reads qBittorrent 5.2 counts', () => {
    expect(describeAddResult({ success_count: 2, failure_count: 1, pending_count: 0 }, 3)).toEqual({ ok: false, message: '2 added, 1 failed' })
    expect(describeAddResult({ success_count: 0, failure_count: 0, pending_count: 1 }, 1)).toEqual({ ok: true, message: '1 still downloading the .torrent file' })
  })

  it('reads older plain-text answers', () => {
    expect(describeAddResult('Ok.', 1)).toEqual({ ok: true, message: 'Torrent added', added: 1 })
    expect(describeAddResult({ success_count: 2 }, 2)).toEqual({ ok: true, message: '2 added', added: 2 })
    expect(describeAddResult('Fails.', 1).ok).toBe(false)
  })
})

describe('readMetadata', () => {
  it('waits while only the hash is known', () => {
    expect(readMetadata({ hash: 'abc' })).toBeNull()
    expect(readMetadata({})).toBeNull()
  })

  it('reads the file list once it arrives', () => {
    expect(readMetadata({ hash: 'abc', info: { name: 'Show', length: 30, files: [{ path: 'Show/a.mkv', length: 30 }] } })).toEqual({
      name: 'Show', size: 30, files: [{ path: 'Show/a.mkv', length: 30 }],
    })
  })
})

describe('selectedSize', () => {
  it('adds up the wanted files', () => {
    expect(selectedSize([{ length: 5 }, { length: 7 }, { length: 1 }], [1, 0, 7])).toBe(6)
  })
})


describe('magnetHash', () => {
  it('reads a hex btih in lower case', () => {
    expect(magnetHash('magnet:?xt=urn:btih:AA3156D6D0C719A83429D3DBA9918579360C217E&dn=x')).toBe('aa3156d6d0c719a83429d3dba9918579360c217e')
  })
  it('turns a base32 btih into hex', () => {
    // 32 base32 characters of "A" are 160 zero bits; "7" is 11111.
    expect(magnetHash('magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA7')).toBe('000000000000000000000000000000000000001f')
  })
  it('gives a v2-only torrent the first 40 digits, as qBittorrent does', () => {
    const v2 = 'CAF1E1C30E81CB361B9EE167C4AA64228A7FA4FA9F6105232B28AD099F3A302E'
    expect(magnetHash(`magnet:?xt=urn:btmh:1220${v2}&dn=x`)).toBe('caf1e1c30e81cb361b9ee167c4aa64228a7fa4fa')
    // A hybrid torrent goes by its v1 hash.
    expect(magnetHash(`magnet:?xt=urn:btmh:1220${v2}&xt=urn:btih:aa3156d6d0c719a83429d3dba9918579360c217e`)).toBe('aa3156d6d0c719a83429d3dba9918579360c217e')
  })
  it('reads an encoded or numbered hash, as qBittorrent does', () => {
    const hash = 'aa3156d6d0c719a83429d3dba9918579360c217e'
    expect(magnetHash(`magnet:?dn=x&xt=urn%3Abtih%3A${hash}`)).toBe(hash)
    expect(magnetHash(`magnet:?xt.1=urn:btih:${hash}&xt.2=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA7`)).toBe(hash)
  })
  it('gives null for links without one', () => {
    expect(magnetHash('https://example.com/a.torrent')).toBeNull()
    expect(magnetHash('magnet:?xt=urn:btmh:1220abcd')).toBeNull()
  })
})

describe('the folder of a torrent added without a save path', () => {
  const prefs = { save_path: '/downloads/', auto_tmm_enabled: false, use_category_paths_in_manual_mode: false }

  it('is the default folder in manual mode, whatever the category', () => {
    expect(defaultSavePath(prefs, '', undefined, '')).toBe('/downloads/')
    expect(defaultSavePath(prefs, 'films', '/media/films', '')).toBe('/downloads/')
    expect(defaultSavePath({ ...prefs, auto_tmm_enabled: true }, 'films', '/media/films', 'false')).toBe('/downloads/')
  })

  it('is the category\'s with automatic management or category paths in manual mode', () => {
    expect(defaultSavePath(prefs, 'films', '/media/films', 'true')).toBe('/media/films')
    expect(defaultSavePath({ ...prefs, use_category_paths_in_manual_mode: true }, 'films', '/media/films', '')).toBe('/media/films')
    expect(defaultSavePath(prefs, 'films', 'my films', 'true')).toBe('/downloads/my films')
    expect(defaultSavePath(prefs, 'films', '', 'true')).toBe('/downloads/films')
    expect(defaultSavePath({ save_path: 'D:\\Downloads' }, 'films', '', 'true')).toBe('D:\\Downloads\\films')
  })

  it('is left open when it can\'t be told', () => {
    expect(defaultSavePath(undefined, '', undefined, '')).toBe('')
    expect(defaultSavePath(prefs, 'films/old', '', 'true')).toBe('')
    expect(defaultSavePath(prefs, 'films/old', 'older', 'true')).toBe('/downloads/older')
  })
})

it('tells the folder for incomplete files as qBittorrent picks it, by the category where its paths count', () => {
  const prefs = { temp_path: '/temp', temp_path_enabled: true, use_category_paths_in_manual_mode: true }
  const own = (download_path: string | false | null) => ({ name: 'films', download_path })
  expect(defaultDownloadPath(prefs, '', undefined, '')).toBe('/temp')
  expect(defaultDownloadPath(prefs, 'films', own('/x'), '')).toBe('/x')
  expect(defaultDownloadPath(prefs, 'films', own('part'), '')).toBe('/temp/part')
  expect(defaultDownloadPath(prefs, 'films', own(false), '')).toBe('/temp')
  expect(defaultDownloadPath(prefs, 'films', own(null), '')).toBe('/temp/films')
  expect(defaultDownloadPath({ ...prefs, temp_path_enabled: false }, 'films', own(null), '')).toBe('/temp')
  expect(defaultDownloadPath({ ...prefs, use_category_paths_in_manual_mode: false }, 'films', own('/x'), 'false')).toBe('/temp')
  expect(defaultDownloadPath(prefs, 'films/old', undefined, '')).toBe('')
  expect(defaultDownloadPath(prefs, 'films/old', own('part'), '')).toBe('')
  expect(defaultDownloadPath(prefs, 'films/old', own('/part'), '')).toBe('/part')
})
