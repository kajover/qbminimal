import { describe, expect, it, vi } from 'vitest'
import { canInstall, installUpdate, OLD_TAGS, releaseTorrentUrl, removeOldVersion, updateTarget, UpdateError, type UpdateClient } from './selfUpdate'

describe('update folder', () => {
  it('puts the new version next to the current folder, in the same path style', () => {
    expect(updateTarget('/opt/qbminimal', '1.2.3')).toEqual({ savePath: '/opt', name: 'qbminimal-1.2.3', webUiPath: '/opt/qbminimal-1.2.3' })
    expect(updateTarget('/opt/qbminimal/', '1.2.3')?.webUiPath).toBe('/opt/qbminimal-1.2.3')
    expect(updateTarget('/home/me/web uis/qbminimal//', '1.2.3')?.savePath).toBe('/home/me/web uis')
    expect(updateTarget('C:\\Apps\\qbminimal', '1.2.3')).toEqual({ savePath: 'C:\\Apps', name: 'qbminimal-1.2.3', webUiPath: 'C:\\Apps\\qbminimal-1.2.3' })
    expect(updateTarget('C:\\Apps\\qbminimal\\', '1.2.3')?.webUiPath).toBe('C:\\Apps\\qbminimal-1.2.3')
  })

  it('keeps the root or the drive as the parent', () => {
    expect(updateTarget('/qbminimal', '1.0.0')).toEqual({ savePath: '/', name: 'qbminimal-1.0.0', webUiPath: '/qbminimal-1.0.0' })
    expect(updateTarget('C:\\qbminimal', '1.0.0')).toEqual({ savePath: 'C:\\', name: 'qbminimal-1.0.0', webUiPath: 'C:\\qbminimal-1.0.0' })
    expect(updateTarget('C:/qbminimal', '1.0.0')?.webUiPath).toBe('C:/qbminimal-1.0.0')
  })

  it('has no answer without a parent folder', () => {
    expect(updateTarget('qbminimal', '1.0.0')).toBeNull()
    expect(updateTarget('  ', '1.0.0')).toBeNull()
    expect(updateTarget('/', '1.0.0')).toBeNull()
  })

  it('offers the install only with a torrent and an alternative Web UI folder', () => {
    const url = 'https://example.org/qbminimal-update.torrent'
    expect(canInstall({ alternative_webui_enabled: true, alternative_webui_path: '/opt/qbminimal' }, url)).toBe(true)
    expect(canInstall({ alternative_webui_enabled: true, alternative_webui_path: '/opt/qbminimal' }, undefined)).toBe(false)
    expect(canInstall({ alternative_webui_enabled: false, alternative_webui_path: '/opt/qbminimal' }, url)).toBe(false)
    expect(canInstall({ alternative_webui_enabled: true, alternative_webui_path: '' }, url)).toBe(false)
    expect(canInstall(undefined, url)).toBe(false)
  })
})

function fakeClient(progress: number[], state = 'downloading') {
  let polls = 0
  let added = false
  const client = {
    addTorrents: vi.fn(async () => { added = true; return { success_count: 1, failure_count: 0, pending_count: 0 } }),
    getTorrentsInfo: vi.fn(async () => {
      // Another torrent of the same name elsewhere is never taken for the update.
      const other = { hash: 'other', name: 'qbminimal-1.2.3', state: 'stalledUP', progress: 1, save_path: '/downloads' }
      if (!added) return [other]
      const value = progress[Math.min(polls++, progress.length - 1)]
      return [other, { hash: 'abc', name: 'qbminimal-1.2.3', state, progress: value, save_path: '/opt/' }]
    }),
    setPreferences: vi.fn(async () => undefined),
    deleteTorrents: vi.fn(async () => undefined),
    setForceStart: vi.fn(async () => undefined),
    deleteTags: vi.fn(async () => undefined),
  } satisfies UpdateClient
  return client
}

const run = (client: UpdateClient, extra: Partial<Parameters<typeof installUpdate>[0]> = {}) => installUpdate({
  client, torrentUrl: 'https://example.org/qbminimal-update.torrent', version: '1.2.3', currentPath: '/opt/qbminimal',
  onProgress: () => undefined, pollMs: 1, ...extra,
})

describe('install update', () => {
  it('carries on after a request that fails', async () => {
    const client = fakeClient([0.4, 0.6, 1])
    const answer = client.getTorrentsInfo.getMockImplementation()!
    let asked = 0
    client.getTorrentsInfo.mockImplementation(async () => {
      if (++asked === 3) throw new TypeError('Failed to fetch')
      return answer()
    })
    await run(client)
    expect(asked).toBeGreaterThan(3)
    expect(client.setPreferences).toHaveBeenCalledWith({ alternative_webui_path: '/opt/qbminimal-1.2.3' })
  })

  it('does not take time out of reach for a download standing still', async () => {
    const client = fakeClient([0.4, 0.4, 1])
    const answer = client.getTorrentsInfo.getMockImplementation()!
    let asked = 0
    client.getTorrentsInfo.mockImplementation(async () => {
      if (++asked !== 3) return answer()
      await new Promise(resolve => { setTimeout(resolve, 80) })
      throw new TypeError('Failed to fetch')
    })
    await run(client, { stallMs: 50 })
    expect(client.setPreferences).toHaveBeenCalled()
  })

  it('adds the torrent, waits for it, switches the Web UI and removes the torrent but not its files', async () => {
    const client = fakeClient([0, 0.4, 1])
    const percents: number[] = []
    const onAdded = vi.fn()
    await run(client, { onProgress: percent => percents.push(percent), onAdded })
    expect(onAdded).toHaveBeenCalledOnce()
    expect(client.addTorrents).toHaveBeenCalledWith(expect.objectContaining({
      urls: 'https://example.org/qbminimal-update.torrent', savepath: '/opt', autoTMM: 'false', contentLayout: 'Original', useDownloadPath: 'false', stopped: 'false',
    }), [])
    expect(client.addTorrents.mock.calls[0]).not.toHaveProperty('0.tags')
    expect(percents).toEqual([0, 40, 100])
    expect(client.setPreferences).toHaveBeenCalledWith({ alternative_webui_path: '/opt/qbminimal-1.2.3' })
    expect(client.deleteTorrents).toHaveBeenCalledWith(['abc'], false)
    // Force-started once, so a full queue doesn't hold it back.
    expect(client.setForceStart).toHaveBeenCalledTimes(1)
    expect(client.setForceStart).toHaveBeenCalledWith(['abc'], true)
  })

  it('reports a refused add', async () => {
    const client = fakeClient([1])
    client.addTorrents.mockResolvedValueOnce({ success_count: 0, failure_count: 1, pending_count: 0 })
    await expect(run(client)).rejects.toMatchObject({ reason: 'add' })
    client.addTorrents.mockRejectedValueOnce(new Error('offline'))
    await expect(run(client)).rejects.toBeInstanceOf(UpdateError)
    expect(client.setPreferences).not.toHaveBeenCalled()
  })

  it('gives up when the progress stays the same, and removes what it added', async () => {
    const client = fakeClient([0.2])
    await expect(run(client, { stallMs: 20 })).rejects.toMatchObject({ reason: 'stalled' })
    expect(client.deleteTorrents).toHaveBeenCalledWith(['abc'], true)
    expect(client.setPreferences).not.toHaveBeenCalled()
  })

  it('stops on a torrent error', async () => {
    const client = fakeClient([0.1], 'error')
    await expect(run(client)).rejects.toMatchObject({ reason: 'failed' })
  })

  it('removes the torrent with its files when canceled', async () => {
    const client = fakeClient([0.1])
    const control = new AbortController()
    const done = run(client, { signal: control.signal, pollMs: 50 })
    setTimeout(() => control.abort(), 10)
    await expect(done).rejects.toMatchObject({ reason: 'canceled' })
    expect(client.deleteTorrents).toHaveBeenCalledWith(['abc'], true)
  })

  it('removes a torrent that qBittorrent lists only after the cancel, unless a new install took it over', async () => {
    for (const again of [false, true]) {
      const client = fakeClient([1])
      const answer = client.getTorrentsInfo.getMockImplementation()!
      let fetched = false
      client.getTorrentsInfo.mockImplementation(async () => (await answer()).filter(torrent => fetched || torrent.hash === 'other'))
      const control = new AbortController()
      const done = run(client, { signal: control.signal, pollMs: 5 })
      setTimeout(() => control.abort(), 10)
      await expect(done).rejects.toMatchObject({ reason: 'canceled' })
      expect(client.deleteTorrents).not.toHaveBeenCalled()
      const next = again ? run(client) : null
      fetched = true
      await next
      await new Promise(resolve => setTimeout(resolve, 40))
      if (again) expect(client.deleteTorrents).not.toHaveBeenCalledWith(expect.anything(), true)
      else expect(client.deleteTorrents).toHaveBeenCalledWith(['abc'], true)
    }
  })

  it('waits for files that are still moving into place', async () => {
    const client = fakeClient([1])
    let looks = 0
    const getDirectoryContent = vi.fn(async (path: string) => {
      if (path === '/opt') return ['/opt/qbminimal']
      if (++looks < 3) throw new Error('404')
      return ['/opt/qbminimal-1.2.3/public/index.html']
    })
    await run({ ...client, getDirectoryContent })
    expect(getDirectoryContent).toHaveBeenLastCalledWith('/opt/qbminimal-1.2.3/public', 'all')
    expect(looks).toBe(3)
    expect(client.setPreferences).toHaveBeenCalledOnce()
  })

  it('keeps the version in use when the new files are not where they should be', async () => {
    const client = fakeClient([1])
    const getDirectoryContent = async (path: string) => {
      if (path === '/opt') return ['/opt/qbminimal']
      throw new Error('404')
    }
    await expect(run({ ...client, getDirectoryContent }, { currentVersion: '1.2.2' })).rejects.toMatchObject({ reason: 'switch' })
    expect(client.setPreferences).not.toHaveBeenCalled()
    expect(client.addTorrents).toHaveBeenCalledOnce()
    expect(client.deleteTorrents).toHaveBeenCalledWith(['abc'], true)
  })

  it('goes on where qBittorrent can\'t list folders', async () => {
    const client = fakeClient([1])
    await run({ ...client, getDirectoryContent: async () => { throw new Error('404') } })
    expect(client.setPreferences).toHaveBeenCalledOnce()
  })

  it('does not add the torrent twice after an earlier try', async () => {
    const client = fakeClient([1])
    await run(client)
    client.addTorrents.mockClear()
    // The torrent is still listed, as after a reload in the middle of a download.
    const onAdded = vi.fn()
    await run(client, { onAdded })
    expect(client.addTorrents).not.toHaveBeenCalled()
    expect(onAdded).not.toHaveBeenCalled()
  })
})

describe('updateTarget and the folder in use', () => {
  it('refuses a new folder that is the one qBittorrent uses now', () => {
    expect(updateTarget('/opt/qbminimal-1.6.8', '1.6.8')).toBeNull()
  })
})

describe('removing the previous version', () => {
  // qBittorrent with the update torrent finished, and the old release's torrent once it's added.
  function cleanupClient(old = '1.6.9') {
    let cleanupAdded = false
    let cleanupPath = ''
    return {
      addTorrents: vi.fn(async (params: Record<string, string>) => {
        if (params.skip_checking === 'true') { cleanupAdded = true; cleanupPath = params.savepath }
        return { success_count: 1, failure_count: 0, pending_count: 0 }
      }),
      getTorrentsInfo: vi.fn(async () => [
        { hash: 'new', name: 'qbminimal-1.2.3', state: 'stalledUP', progress: 1, save_path: '/opt' },
        ...(cleanupAdded ? [{ hash: 'old', name: `qbminimal-${old}`, state: 'stoppedDL', progress: 0, save_path: cleanupPath }] : []),
      ]),
      setPreferences: vi.fn(async () => undefined),
      deleteTorrents: vi.fn(async () => undefined),
      deleteTags: vi.fn(async () => undefined),
    } satisfies UpdateClient
  }

  it('knows the release torrents, which start with 1.6.8', () => {
    expect(releaseTorrentUrl('1.6.9')).toBe('https://github.com/kajover/qbminimal/releases/download/v1.6.9/qbminimal-update.torrent')
    expect(releaseTorrentUrl('1.6.8')).not.toBeNull()
    expect(releaseTorrentUrl('1.6.7')).toBeNull()
    expect(releaseTorrentUrl('test')).toBeNull()
  })

  it('adds the old release over its folder, unchecked and stopped, and deletes it with its files', async () => {
    const client = cleanupClient()
    expect(await removeOldVersion(client, '1.6.9', '/opt/qbminimal', 1)).toBe(true)
    expect(client.addTorrents).toHaveBeenCalledWith(expect.objectContaining({
      urls: 'https://github.com/kajover/qbminimal/releases/download/v1.6.9/qbminimal-update.torrent',
      savepath: '/opt/qbminimal', contentLayout: 'NoSubfolder', useDownloadPath: 'false', skip_checking: 'true', stopped: 'true',
    }), [])
    // No tag, which would show in the filters.
    expect(client.addTorrents.mock.calls[0][0]).not.toHaveProperty('tags')
    expect(client.deleteTorrents).toHaveBeenCalledWith(['old'], true)
  })

  it('adds a folder an update made as the torrent\'s own folder, so the folder goes too', async () => {
    const client = cleanupClient()
    expect(await removeOldVersion(client, '1.6.9', '/opt/qbminimal-1.6.9/', 1)).toBe(true)
    expect(client.addTorrents).toHaveBeenCalledWith(expect.objectContaining({ savepath: '/opt', contentLayout: 'Original', skip_checking: 'true' }), [])
    expect(client.deleteTorrents).toHaveBeenCalledWith(['old'], true)
  })

  it('leaves a version without a release torrent alone', async () => {
    const client = cleanupClient('1.6.7')
    expect(await removeOldVersion(client, '1.6.7', '/opt/qbminimal', 1)).toBe(false)
    expect(client.addTorrents).not.toHaveBeenCalled()
  })

  it('gives up quietly when the old torrent never shows up', async () => {
    const client = cleanupClient()
    client.getTorrentsInfo.mockResolvedValue([])
    expect(await removeOldVersion(client, '1.6.9', '/opt/qbminimal', 1)).toBe(false)
    expect(client.deleteTorrents).not.toHaveBeenCalled()
  })

  it('removes the old folder once the update is in use', async () => {
    const client = cleanupClient()
    const result = await run(client, { currentVersion: '1.6.9' })
    expect(result).toEqual({ oldRemoved: true })
    expect(client.setPreferences).toHaveBeenCalledWith({ alternative_webui_path: '/opt/qbminimal-1.2.3' })
    expect(client.deleteTorrents).toHaveBeenNthCalledWith(1, ['new'], false)
    expect(client.deleteTorrents).toHaveBeenNthCalledWith(2, ['old'], true)
    // Tags earlier versions left behind are deleted.
    expect(client.deleteTags).toHaveBeenCalledWith(OLD_TAGS)
  })
})
