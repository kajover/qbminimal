import { describe, expect, it } from 'vitest'
import { ALL_PREFS, PREFERENCE_SECTIONS, getChangedPreferences, getSupportedPrefs, switchedOff, toFormValue, toStoredValue, type PrefDef } from './preferences'

const def = (key: string) => {
  const found = ALL_PREFS.find(p => p.key === key)
  if (!found) throw new Error(`No preference ${key}`)
  return found
}

describe('preference values', () => {
  it('shows speeds in KiB/s and stores bytes', () => {
    expect(toFormValue(def('dl_limit'), 102400)).toBe(100)
    expect(toStoredValue(def('dl_limit'), '100')).toBe(102400)
  })

  it('keeps 0 and -1 as they are, since they mean no limit', () => {
    expect(toFormValue(def('dl_limit'), 0)).toBe(0)
    expect(toStoredValue(def('dl_limit'), '0')).toBe(0)
    expect(toStoredValue(def('max_connec'), '-1')).toBe(-1)
  })

  it('stores the chosen option with its original type', () => {
    expect(toStoredValue(def('encryption'), '1')).toBe(1)
    expect(toStoredValue(def('proxy_type'), 'SOCKS5')).toBe('SOCKS5')
    expect(toFormValue(def('auto_tmm_enabled'), true)).toBe('true')
    expect(toStoredValue(def('auto_tmm_enabled'), 'false')).toBe(false)
  })

  it('rejects text and fractions in whole-number fields', () => {
    expect(toStoredValue(def('listen_port'), 'abc')).toBeUndefined()
    expect(toStoredValue(def('listen_port'), '1.5')).toBeUndefined()
    expect(toStoredValue(def('listen_port'), '')).toBeUndefined()
  })
})

describe('getChangedPreferences', () => {
  it('counts only the settings changed by hand, not those sent along with them', () => {
    const stored = { schedule_from_hour: 8, schedule_from_min: 30, max_ratio_enabled: false, max_ratio: -1 }
    expect(getChangedPreferences(stored, { schedule_from_hour: '9' }).edited).toEqual(['schedule_from_hour'])
    expect(getChangedPreferences(stored, { schedule_from_hour: '8' }).edited).toEqual([])
    // Named once, though the ratio is both blank and needed.
    expect(getChangedPreferences(stored, { max_ratio_enabled: true, max_ratio: '' }).invalid).toEqual(['Ratio'])
  })

  const original = { dl_limit: 0, listen_port: 6881, dht: true, schedule_from_hour: 8, schedule_from_min: 30, max_ratio_enabled: false, max_ratio: -1 }

  it('sends only what changed', () => {
    expect(getChangedPreferences(original, { dl_limit: '0', listen_port: '7000', dht: true })).toEqual({ changes: { listen_port: 7000 }, invalid: [], edited: ['listen_port'] })
  })

  it('sends both halves of a schedule time', () => {
    expect(getChangedPreferences(original, { schedule_from_hour: '9' }).changes).toEqual({ schedule_from_hour: 9, schedule_from_min: 30 })
  })

  it('reports invalid fields instead of sending them', () => {
    expect(getChangedPreferences(original, { listen_port: 'x' })).toEqual({ changes: {}, invalid: ['Port for incoming connections (0–65535)'], edited: ['listen_port'] })
  })

  it('needs a value when a limit is switched on', () => {
    expect(getChangedPreferences(original, { max_ratio_enabled: true }).invalid).toEqual(['Ratio'])
    expect(getChangedPreferences(original, { max_ratio_enabled: true, max_ratio: '2' })).toEqual({ changes: { max_ratio_enabled: true, max_ratio: 2 }, invalid: [], edited: ['max_ratio_enabled', 'max_ratio'] })
  })

  it('passes custom editor values through', () => {
    // qBittorrent ignores a 1 for a folder that saved elsewhere before; no path means the same to it.
    const from = (target: number | string) => getChangedPreferences({ scan_dirs: { '/watch': target, '/same': 1 } }, { scan_dirs: { '/watch': 1, '/same': 1, '/new': 1 } }).changes
    expect(from(0)).toEqual({ scan_dirs: { '/watch': '', '/same': 1, '/new': 1 } })
    expect(from('/films')).toEqual({ scan_dirs: { '/watch': '', '/same': 1, '/new': 1 } })
    expect(getChangedPreferences(original, { scan_dirs: { '/watch': 0 } }).changes).toEqual({ scan_dirs: { '/watch': 0 } })
    expect(getChangedPreferences(original, { scan_dirs: { '/watch': '/films' } }).invalid).toEqual([])
    expect(getChangedPreferences(original, { scan_dirs: { '/watch': ' ' } })).toEqual({ changes: {}, invalid: ['Folders to watch for new .torrent files'], edited: ['scan_dirs'] })
  })

  it('lists every preference key only once', () => {
    const keys = ALL_PREFS.map(p => p.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('getSupportedPrefs', () => {
  it('keeps only preferences qBittorrent reports, plus the app\'s own fields', () => {
    const defs: PrefDef[] = [
      { key: 'export_dir', label: 'Old', type: 'path' },
      { key: 'torrent_files_backup_enabled', label: 'New', type: 'bool' },
      { key: 'web_ui_password', label: 'Password', type: 'custom', custom: 'webUiPassword' },
      // Its switch is missing, so it could never be used.
      { key: 'add_trackers_url_list', label: 'List', type: 'custom', custom: 'trackerUrlList', dependsOn: 'add_trackers_from_url_enabled' },
    ]
    expect(getSupportedPrefs(defs, { export_dir: '' }).map(def => def.key)).toEqual(['export_dir', 'web_ui_password'])
    expect(getSupportedPrefs(defs, { torrent_files_backup_enabled: false }).map(def => def.key)).toEqual(['torrent_files_backup_enabled', 'web_ui_password'])
  })
})

describe('preference keys', () => {
  it('lists each preference once', () => {
    const keys = PREFERENCE_SECTIONS.flatMap(section => section.groups.flatMap(group => group.prefs.map(def => def.key)))
    expect(keys.length).toBe(new Set(keys).size)
  })
})

describe('values qBittorrent would turn into something else', () => {
  const invalid = (original: Record<string, unknown>, edits: Record<string, unknown>) => getChangedPreferences(original, edits).invalid

  it('refuses ports, hours and percentages outside their range, and says which it can be', () => {
    expect(invalid({ web_ui_port: 8080 }, { web_ui_port: '70000' })).toEqual(['Port (1\u201365535)'])
    expect(invalid({ web_ui_port: 8080 }, { web_ui_port: '0' })).toHaveLength(1)
    // 0 would mean no limit, or fetching the feeds without a break.
    expect(invalid({ max_connec: 500, max_uploads: 20, rss_refresh_interval: 30, file_log_age: 1, file_log_max_size: 65 }, { max_connec: '0', max_uploads: '0', rss_refresh_interval: '0', file_log_age: '400', file_log_max_size: '0' })).toHaveLength(5)
    expect(invalid({ max_connec: 500, rss_refresh_interval: 30 }, { max_connec: '-1', rss_refresh_interval: '1' })).toEqual([])
    // More than 32 bits hold turned a speed limit into none.
    expect(invalid({ dl_limit: 0 }, { dl_limit: '2097152' })).toHaveLength(1)
    expect(invalid({ dl_limit: 0 }, { dl_limit: '2097151' })).toEqual([])
    expect(invalid({ listen_port: 6881 }, { listen_port: '-1' })).toHaveLength(1)
    expect(invalid({ schedule_from_hour: 8, schedule_from_min: 0 }, { schedule_from_hour: '24' })).toHaveLength(1)
    expect(invalid({ dl_limit: 0 }, { dl_limit: '-5' })).toEqual(['Download'])
    expect(invalid({ web_ui_port: 8080, listen_port: 1, schedule_to_hour: 1, schedule_to_min: 1 }, { web_ui_port: '65535', listen_port: '0', schedule_to_hour: '23', schedule_to_min: '59' })).toEqual([])
  })

  it('refuses a Web UI name qBittorrent would, after saving only what came before it', () => {
    expect(invalid({ web_ui_username: 'admin' }, { web_ui_username: 'me' })).toEqual(['Username'])
    expect(invalid({ web_ui_username: 'admin' }, { web_ui_username: 'a:bc' })).toEqual(['Username'])
    expect(invalid({ web_ui_username: 'admin' }, { web_ui_username: 'me2' })).toEqual([])
  })

  it('wants the files of HTTPS and of another Web UI before switching them on', () => {
    const https = { use_https: false, web_ui_https_cert_path: '', web_ui_https_key_path: '' }
    expect(invalid(https, { use_https: true })).toEqual(['Certificate file', 'Key file'])
    expect(invalid(https, { use_https: true, web_ui_https_cert_path: '/c', web_ui_https_key_path: '/k' })).toEqual([])
    expect(invalid({ ...https, use_https: true, web_ui_https_cert_path: '/c', web_ui_https_key_path: '/k' }, { web_ui_https_key_path: ' ' })).toEqual(['Key file'])
    expect(invalid({ alternative_webui_enabled: true, alternative_webui_path: '/ui' }, { alternative_webui_path: '' })).toEqual(['Files location'])
    expect(invalid({ alternative_webui_enabled: true, alternative_webui_path: '/ui' }, { alternative_webui_enabled: false, alternative_webui_path: '' })).toEqual([])
  })
})

it('lets a value out of range stay when qBittorrent has it already', () => {
  expect(getChangedPreferences({ web_ui_port: 0, web_ui_username: 'me' }, { web_ui_port: '0', web_ui_username: 'me' }).invalid).toEqual([])
  expect(getChangedPreferences({ web_ui_port: 0 }, { web_ui_port: '70000' }).invalid).toHaveLength(1)
})

it('turns a setting off with the switch above its own switch', () => {
  const values: Record<string, unknown> = { queueing_enabled: false, dont_count_slow_torrents: true }
  const off = () => switchedOff(def('slow_torrent_dl_rate_threshold'), key => values[key])
  expect(off()).toBe(true)
  values.queueing_enabled = true
  expect(off()).toBe(false)
  values.dont_count_slow_torrents = false
  expect(off()).toBe(true)
})

it('shows a password qBittorrent takes but no longer tells, and leaves it when its box is cleared', () => {
  const reported = { proxy_auth_enabled: true }
  expect(getSupportedPrefs([def('proxy_password')], reported)).toHaveLength(1)
  expect(getSupportedPrefs([def('proxy_password')], {})).toHaveLength(0)
  expect(getChangedPreferences(reported, { proxy_password: '' })).toMatchObject({ changes: {}, edited: [] })
  expect(getChangedPreferences(reported, { proxy_password: 'x' }).changes).toHaveProperty('proxy_password', 'x')
  // Told, as before 2.17: emptied means none.
  expect(getChangedPreferences({ ...reported, proxy_password: 'x' }, { proxy_password: '' }).changes).toHaveProperty('proxy_password', '')
  expect(getChangedPreferences({}, { web_ui_password: '' }).edited).toEqual([])
})

describe('a time of day', () => {
  const stored = { schedule_from_hour: 8, schedule_from_min: 30 }

  it('counts as one change and sends both parts', () => {
    const { changes, edited } = getChangedPreferences(stored, { schedule_from_hour: '09', schedule_from_min: '05' })
    expect(changes).toEqual({ schedule_from_hour: 9, schedule_from_min: 5 })
    expect(edited).toEqual(['schedule_from_hour'])
  })

  it('names an empty one once, without the numbers of its parts', () => {
    expect(getChangedPreferences(stored, { schedule_from_hour: '', schedule_from_min: '' }).invalid).toEqual(['Start time'])
  })
})
