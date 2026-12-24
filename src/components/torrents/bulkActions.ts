import { isReannounceable } from '@/lib/torrentState'
import { ArrowDown, ArrowDownToLine, ArrowLeftRight, ArrowUp, ArrowUpToLine, FileCheck, FileDown, Fingerprint, Folder, FolderInput, Gauge, List, ListOrdered, Magnet, Megaphone, MessageSquare, Rocket, Sprout, Tag, Type, WandSparkles, Zap, type LucideIcon } from 'lucide-react'
import { useApiFeature, useSessionPausedWarning, useTorrentAction } from '@/hooks/useApi'
import { reportFailure, toast } from '@/hooks/use-toast'
import { getTorrentExportUrl, qbitClient } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { saveFile } from '@/lib/fileDownloads'
import { uniqueFileNames, zipFiles } from '@/lib/zip'
import type { Torrent } from '@/types'
import { useIncognito } from '@/lib/incognito'
import { altKey } from '@/lib/shortcutKeys'
import type { Tone } from '@/lib/tones'
import { t } from '@/i18n'

// Actions that need a value first open a small dialog.
export type BulkPrompt = 'category' | 'setTags' | 'location' | 'limits' | 'shareLimits' | 'autoOn' | 'recheck' | 'queuePosition' | 'comment'

export interface MenuEntry {
  // Stable, for remembering which actions are pinned to the selection bar.
  id: string
  label: string
  // Its keyboard shortcut, shown at the end of its menu item.
  keys?: string
  onSelect: () => void
  icon?: LucideIcon
  // Its own color, shown while it's highlighted.
  tone?: Tone
  // For an entry that turns something off again, shown pressed in a row of icons.
  pressed?: boolean
  // For an on/off option: whether it's on for every torrent, shown with a check mark.
  checked?: boolean
  disabled?: boolean
}

// Shown as sections of the More menu, and as sections or submenus of the right-click menu. A group
// of `icons` shows as a row of icon buttons, each named by a label on hover.
export interface MenuGroup {
  name: string
  entries: MenuEntry[]
  icons?: boolean
}

// Saves the torrents' .torrent files: one as it is, several as one .zip. As separate downloads, Chrome
// drops all but ten a second without a word, and iPhone Safari stops each when the next one starts.
export function exportTorrents(torrents: Torrent[]) {
  if (torrents.length === 1) saveTorrentFile(torrents[0])
  else if (torrents.length) void exportZip(torrents)
}

const EXPORTS_AT_ONCE = 6
// More names than this would fill a phone's screen.
const MISSING_NAMED = 5
async function exportZip(torrents: Torrent[]) {
  const names = uniqueFileNames(torrents.map(torrent => torrent.name), '.torrent')
  const loaded: (Uint8Array<ArrayBuffer> | undefined)[] = []
  let problem: unknown
  let next = 0
  const loadNext = async () => {
    while (next < torrents.length) {
      const i = next++
      try {
        const bytes = new Uint8Array(await (await qbitClient.exportTorrent(torrents[i].hash)).arrayBuffer())
        // Every .torrent starts with a "d". A proxy's sign-in page doesn't, and would be saved as one.
        if (bytes[0] !== 0x64) throw new Error()
        loaded[i] = bytes
      } catch (error) {
        problem = error
      }
    }
  }
  await Promise.all(Array.from({ length: EXPORTS_AT_ONCE }, loadNext))
  const files = names.flatMap((name, i) => (loaded[i] ? [{ name, bytes: loaded[i] }] : []))
  if (files.length) saveFile(zipFiles(files), 'torrents.zip')
  if (files.length === torrents.length) return
  // With some of them saved, which ones are missing says more than the reason.
  const missing = names.filter((_, i) => !loaded[i])
  const named = missing.slice(0, MISSING_NAMED).join(', ') + (missing.length > MISSING_NAMED ? ', …' : '')
  reportFailure(t('Couldn\'t save the .torrent file'), files.length ? new Error(named) : problem)
}

function saveTorrentFile(torrent: Torrent) {
  const link = document.createElement('a')
  link.href = getTorrentExportUrl(torrent.hash)
  link.download = `${torrent.name}.torrent`
  document.body.appendChild(link)
  link.click()
  link.remove()
}

// Every action's key, pressed with Option or Alt and torrents selected (S, P and D start, stop and
// delete). A letter from its name where one is free; the queue moves with the arrows, Home and End.
export const ACTION_KEYS: Record<string, string> = {
  forceStart: 'F', recheck: 'R', reannounce: 'A',
  category: 'C', setTags: 'T', location: 'L', limits: 'E', shareLimits: 'W', comment: 'M',
  queueTop: 'Home', queueUp: '↑', queueDown: '↓', queueBottom: 'End', queuePosition: 'Q',
  sequential: 'U', firstLast: 'I', superSeeding: 'B', auto: 'O',
  copyName: 'N', copyHash: 'H', copyMagnet: 'G', export: 'X',
}

// The name ACTION_KEYS gives a pressed key, by its place on the keyboard.
export function actionKeyName(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  return ({ ArrowUp: '↑', ArrowDown: '↓', Home: 'Home', End: 'End' } as Record<string, string>)[code] ?? null
}

// Everything that can be done to a set of torrents besides starting, stopping, and deleting them.
export function useBulkActions(torrents: Torrent[], ask: (prompt: BulkPrompt) => void): MenuGroup[] {
  const action = useTorrentAction()
  const warnIfPaused = useSessionPausedWarning()
  // In incognito mode the comment shown is blank, and saving that would erase the real one.
  const incognito = useIncognito()
  const canComment = useApiFeature('setComment') && !incognito
  const hashes = torrents.map(t => t.hash)
  const one = torrents.length === 1

  // `instead` may say something else than that it's done.
  const run = (id: string, label: string, work: (hashes: string[]) => Promise<unknown>, done: string, failed: string, icon?: LucideIcon, instead?: () => boolean): MenuEntry => ({
    id,
    label,
        icon,
    onSelect: () => void action.mutateAsync({ work: () => work(hashes), failed }).then(() => { if (!instead?.()) toast.success(done) }, () => undefined),
  })
  const prompt = (id: string, label: string, kind: BulkPrompt, icon?: LucideIcon): MenuEntry => ({ id, label, icon, onSelect: () => ask(kind) })
  const copy = (id: string, label: string, lines: string[], copiedMessage: string, failedMessage: string, icon?: LucideIcon): MenuEntry => ({
    id,
    label,
    icon,
    onSelect: () => void copyText(lines.join('\n')).then(copied => (copied ? toast.success(copiedMessage) : toast.error(failedMessage))),
  })
  const queue = t('Queue order changed')
  const queueFailed = t('Failed to change queue order')
  // One button forces them all, or, when they all are already, stops forcing.
  const allForced = torrents.length > 0 && torrents.every(torrent => torrent.force_start)
  // An on/off option, named the same either way and checked while it's on for all of them. Picking it
  // turns it on for those without it, or, when all have it, off for all.
  const option = (id: string, label: string, isOn: (torrent: Torrent) => boolean, set: (hashes: string[], on: boolean) => Promise<unknown>, onDone: string, offDone: string, failed: string, icon: LucideIcon, of = torrents): MenuEntry => {
    const allOn = of.length > 0 && of.every(isOn)
    const change = (allOn ? of : of.filter(torrent => !isOn(torrent))).map(torrent => torrent.hash)
    return {
      id,
      label,
      icon,
      checked: allOn,
      disabled: !of.length,
      onSelect: () => void action.mutateAsync({ work: () => set(change, !allOn), failed }).then(() => toast.success(allOn ? offDone : onDone), () => undefined),
    }
  }

  // qBittorrent has no .torrent yet for a magnet link still without its details.
  const exportable = torrents.filter(torrent => torrent.has_metadata !== false)
  // Only torrents in the queue have a place to move from.
  const queued = torrents.some(torrent => torrent.priority > 0)
  const groups: MenuGroup[] = [
    {
      name: 'Transfer',
      icons: true,
      entries: [
        { ...run('forceStart', t('Force start'), h => qbitClient.setForceStart(h, !allForced), allForced ? t('Force start off') : t('Force start on'), t('Failed to change force start'), Zap, () => !allForced && warnIfPaused()), checked: allForced },
        // Always asked first: it reads every file again. Without its details, a torrent has no files yet.
        { ...prompt('recheck', t('Recheck'), 'recheck', FileCheck), disabled: !exportable.length },
        // Stopped torrents don't talk to their trackers.
        { ...run('reannounce', t('Reannounce'), h => qbitClient.reannounceTorrents(h), t('Reannounce sent'), t('Failed to reannounce'), Megaphone), disabled: !torrents.some(torrent => isReannounceable(torrent.state)) },
      ],
    },
    {
      name: 'Organize',
      entries: [
        prompt('category', t('Category'), 'category', Folder),
        prompt('setTags', t('Tags'), 'setTags', Tag),
        prompt('location', t('Location'), 'location', FolderInput),
        prompt('limits', t('Speed limits'), 'limits', Gauge),
        prompt('shareLimits', t('Seeding limits'), 'shareLimits', Sprout),
        // qBittorrent 5.2 and newer can change a comment.
        { ...prompt('comment', t('Comment'), 'comment', MessageSquare), disabled: !canComment },
      ],
    },
    {
      name: 'Queue',
      icons: true,
      entries: [
        { ...run('queueTop', t('Move to top'), h => qbitClient.moveInQueue(h, 'top'), queue, queueFailed, ArrowUpToLine), disabled: !queued },
        { ...run('queueUp', t('Move up'), h => qbitClient.moveInQueue(h, 'up'), queue, queueFailed, ArrowUp), disabled: !queued },
        { ...run('queueDown', t('Move down'), h => qbitClient.moveInQueue(h, 'down'), queue, queueFailed, ArrowDown), disabled: !queued },
        { ...run('queueBottom', t('Move to bottom'), h => qbitClient.moveInQueue(h, 'bottom'), queue, queueFailed, ArrowDownToLine), disabled: !queued },
        // A number for the position, typed in.
        { ...prompt('queuePosition', t('Set queue position'), 'queuePosition', ListOrdered), disabled: !queued },
      ],
    },
    {
      name: 'Options',
      entries: [
        // qBittorrent only toggles these two, so each torrent that needs the change is toggled.
        option('sequential', t('Sequential download'), torrent => !!torrent.seq_dl, h => qbitClient.toggleSequentialDownload(h), t('Sequential download on'), t('Sequential download off'), t('Failed to change sequential download'), List),
        option('firstLast', t('Download first and last pieces first'), torrent => !!torrent.f_l_piece_prio, h => qbitClient.toggleFirstLastPiecePrio(h), t('First and last pieces first on'), t('First and last pieces first off'), t('Failed to change piece order'), ArrowLeftRight),
        // qBittorrent does it only with finished torrents.
        option('superSeeding', t('Super seeding'), torrent => !!torrent.super_seeding, (h, on) => qbitClient.setSuperSeeding(h, on), t('Super seeding on'), t('Super seeding off'), t('Failed to change super seeding'), Rocket, torrents.filter(torrent => torrent.progress >= 1)),
        // Turning it on can move files, so that asks first.
        torrents.length > 0 && torrents.every(torrent => torrent.auto_tmm)
          ? { ...run('auto', t('Automatic management'), h => qbitClient.setAutoManagement(h, false), t('Automatic management off'), t('Failed to change automatic management'), WandSparkles), checked: true }
          : { ...prompt('auto', t('Automatic management'), 'autoOn', WandSparkles), checked: false },
      ],
    },
    {
      name: 'Copy',
      entries: [
        copy('copyName', one ? t('Copy name') : t('Copy names'), torrents.map(torrent => torrent.name), one ? t('Name copied') : t('Names copied'), one ? t("Couldn't copy the name") : t("Couldn't copy the names"), Type),
        copy('copyHash', one ? t('Copy hash') : t('Copy hashes'), hashes, one ? t('Hash copied') : t('Hashes copied'), one ? t("Couldn't copy the hash") : t("Couldn't copy the hashes"), Fingerprint),
        copy('copyMagnet', one ? t('Copy magnet link') : t('Copy magnet links'), torrents.map(torrent => torrent.magnet_uri).filter(Boolean), one ? t('Magnet link copied') : t('Magnet links copied'), one ? t("Couldn't copy the magnet link") : t("Couldn't copy the magnet links"), Magnet),
        // qBittorrent's .torrent file of each, saved by the browser.
        { id: 'export', label: one ? t('Export .torrent') : t('Export .torrent files'), icon: FileDown, disabled: !exportable.length, onSelect: () => exportTorrents(exportable) },
      ],
    },
  ]
  return groups.map(group => ({ ...group, entries: group.entries.map(entry => (ACTION_KEYS[entry.id] ? { ...entry, keys: altKey(ACTION_KEYS[entry.id]) } : entry)) }))
}
