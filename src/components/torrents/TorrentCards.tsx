import { createElement, memo, useLayoutEffect, useRef, useState } from 'react'
import { CardName } from './CardName'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Clock, HardDrive, Users } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { formatBytes } from '@/lib/format'
import { getStateIcon } from '@/lib/stateIcons'
import { DOWN_SPEED_COLOR, formatEta, getStateIconStyle, getStateLabel, getStatePill, UP_SPEED_COLOR, peerPair as pair } from '@/lib/torrentState'
import { cn } from '@/lib/utils'
import type { RowProps } from '@/hooks/useRowPress'
import type { Torrent } from '@/types'
import { t } from '@/i18n'

interface TorrentCardsProps {
  torrents: Torrent[]
  selected: ReadonlySet<string>
  // Checkboxes show while selecting, and always where there's a mouse.
  showCheckboxes: boolean
  onToggle: (hash: string, range: boolean) => void
  openHash: string | null
  rowProps: (torrent: Torrent) => RowProps
  wrapList: (list: ReactElement) => ReactNode
}

// A number with an icon in place of its name, which the tooltip and screen readers give. Each
// fact sits in a slot as wide as its placeholder, a typical largest value: the value follows its
// icon closely, and the slot's fixed width keeps the gaps between facts even and stops a changing
// value from moving what follows.
// `end` puts a value at its slot's end: the last fact's, so it ends where the name and the % do.
function Fact({ icon: Icon, label, placeholder, className, end, children }: { icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; label: string; placeholder: string; className?: string; end?: boolean; children: ReactNode }) {
  const row = (content: ReactNode, hidden?: boolean) => (
    <span className={cn('col-start-1 row-start-1 flex items-center gap-0.5', end && 'justify-end', hidden && 'invisible')} aria-hidden>
      {Icon && <Icon className="size-3 shrink-0" aria-hidden />}
      <span>{content}</span>
    </span>
  )
  return (
    <span className={cn('grid shrink-0', className)} title={label}>
      {row(placeholder, true)}
      {row(children)}
      <span className="sr-only">{label}</span>
    </span>
  )
}

// A speed in the list's colors, in a slot that fits "999.9 KB/s", so a changing speed never moves
// the facts after it; only the rare longer one widens it. An idle speed keeps its arrow and reads
// a faded dash, like the table's.
function Speed({ icon, bytes, color, label }: { icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; bytes: number; color: string; label: string }) {
  return <Fact icon={icon} label={label} placeholder="999.9 KB/s" className={bytes > 0 ? color : 'text-muted-foreground/60'}>{bytes > 0 ? `${formatBytes(bytes)}/s` : '-'}</Fact>
}

// The events a card hands on to the list's row handlers.
const EVENTS = ['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onClick', 'onContextMenu', 'onFocus', 'onKeyDown'] as const
type CardHandlers = Pick<RowProps, typeof EVENTS[number]> & { onToggle: (range: boolean) => void }

// One card. It draws again only when its own torrent, selection, open state or focus changes, so a
// click redraws the two or three cards it affects, not the whole page of them. Its handlers stay
// the same and pass each event on to the list's current ones.
const TorrentCard = memo(function TorrentCard({ torrent, isSelected, isOpen, showCheckboxes, tabIndex, handlers }: {
  torrent: Torrent
  isSelected: boolean
  isOpen: boolean
  showCheckboxes: boolean
  tabIndex: number | undefined
  handlers: CardHandlers
}) {
  const { onToggle, ...events } = handlers
  return (
    <li
      {...events}
      data-hash={torrent.hash}
      tabIndex={tabIndex}
      aria-selected={isSelected}
      aria-current={isOpen ? 'true' : undefined}
      className={cn(
        'flex cursor-pointer touch-manipulation items-start gap-2 rounded-xl border bg-card px-2.5 py-2.5 outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring [-webkit-touch-callout:none]',
        // Selected or open, a card only gets a stronger border all round, the same everywhere. It's
        // drawn inside the card (inset), so it never reaches past it, as beside the docked details.
        (isSelected || isOpen) && 'border-primary ring-1 ring-inset ring-primary',
      )}
    >
      <div className="@container min-w-0 flex-1">
        {/* The tick box, the table's status icon in its color, then the status in the table's pill,
            lower, as in qui's dense rows. The icon is only a picture: the pill says the same in words.
            The tick box sits in this line rather than in a column of its own, so the lines below
            keep their width when it appears on a touch screen: nothing moves when selecting starts,
            and the facts don't run out of room and wrap. */}
        <div className="flex items-center gap-1.5 text-xs whitespace-nowrap">
          {showCheckboxes && (
            <Checkbox
              className="me-0.5"
              aria-label={t('Select {name}', { name: torrent.name })}
              checked={isSelected}
              onClick={(e) => { e.preventDefault(); onToggle(e.shiftKey) }}
            />
          )}
          {createElement(getStateIcon(torrent.state, torrent.completion_on), { 'aria-hidden': true, className: cn('size-4 shrink-0', getStateIconStyle(torrent.state, torrent.completion_on)) })}
          <span data-pill className={cn(getStatePill(torrent.state, torrent.completion_on), 'px-1.5 py-0')} title={torrent.error || undefined}>
            {getStateLabel(torrent.state, torrent.completion_on)}
          </span>
        </div>
        {/* One line of facts, each with an icon. Hovering or a screen reader gives the words. */}
        {/* One line, packed from the start with one even gap: 12px where there's room, down to 2px.
            Every fact sits in a slot sized for a typical largest value (about 20rem for the five),
            so nothing moves when values change and every card's row is as long. Too narrow even
            for 2px gaps (small phones, larger text), it wraps rather than run past the card.
            What's left over goes between the facts, so the last one ends at the card's edge. */}
        {/* The name, the facts and the progress bar all reach across the card, so the space at its
            right edge is the same as at its left. */}
        <div>
        {/* One line, cut where the facts and the % end; hovering or the details give the whole name. */}
        <CardName torrent={torrent} />
        <div className="mt-0.5 flex items-center justify-between gap-x-[clamp(0.125rem,calc((100cqw-20rem)/4),0.75rem)] gap-y-0.5 text-xs whitespace-nowrap @max-[20.5rem]:flex-wrap @max-[20.5rem]:justify-start [:root[data-text-size]_&]:flex-wrap [:root[data-text-size]_&]:justify-start text-muted-foreground tabular-nums">
          <Fact icon={HardDrive} label={t('Size')} placeholder="999.9 MB">{formatBytes(torrent.size)}</Fact>
          <Speed icon={ArrowDown} bytes={torrent.dlspeed} color={DOWN_SPEED_COLOR} label={t('Down speed')} />
          <Speed icon={ArrowUp} bytes={torrent.upspeed} color={UP_SPEED_COLOR} label={t('Up speed')} />
          {torrent.progress < 1 ? (
            <Fact icon={Clock} label={t('ETA {eta}', { eta: formatEta(torrent.eta) })} placeholder="99.99">{formatEta(torrent.eta)}</Fact>
          ) : (
            <Fact icon={ArrowUpDown} label={t('Ratio {value}', { value: torrent.ratio.toFixed(2) })} placeholder="99.99">{torrent.ratio.toFixed(2)}</Fact>
          )}
          {/* Connected seeds and peers; the title adds how many are in the swarm. Its slot fits two-
              and one-digit counts, so the row, and the bar below it, has the same length on most cards. */}
          <Fact icon={Users} label={t('Seeds {seeds} · Peers {peers}', { seeds: pair(torrent.num_seeds, torrent.num_complete), peers: pair(torrent.num_leechs, torrent.num_incomplete) })} placeholder="99/9" end>
            {Math.max(torrent.num_seeds, 0)}/{Math.max(torrent.num_leechs, 0)}
          </Fact>
        </div>
        {/* As in the table: the bar, and the percentage at its end, in whole percents rounded down
            so only a finished torrent reads 100%. Right-aligned, so the % ends where the facts do.
            The percentage's box is trimmed to its digits (padded back to a line), so the bar sits on
            the digits' middle whatever the font's line spacing. */}
        <div className="mt-1 flex items-center gap-2">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary transition-[width]" style={{ width: `${torrent.progress * 100}%` }} />
          </div>
          <span className="w-9 shrink-0 py-[calc((1lh-1cap)/2)] text-end text-xs text-muted-foreground tabular-nums [text-box:trim-both_cap_alphabetic]">{Math.floor(torrent.progress * 100)}%</span>
        </div>
        </div>
      </div>
    </li>
  )
})

// The phone layout: one card per torrent. A tap opens its details, and holding a card starts
// selecting, after which taps add or remove cards. Wide screens get a grid. On phones the cards
// reach 8px from the screen's edges, which gives a card's line of facts room at 12px.
// The cards' torrents by hash, once per list: pointer moves look them up, and a find over
// 10,000 torrents on each would show.
const hashMaps = new WeakMap<readonly Torrent[], Map<string, Torrent>>()
function byHash(torrents: readonly Torrent[]): Map<string, Torrent> {
  let map = hashMaps.get(torrents)
  if (!map) {
    map = new Map(torrents.map(torrent => [torrent.hash, torrent]))
    hashMaps.set(torrents, map)
  }
  return map
}

export function TorrentCards({ torrents, selected, showCheckboxes, onToggle, openHash, rowProps, wrapList }: TorrentCardsProps) {
  // The newest handlers and torrents, for the cards' unchanging handlers to call.
  const latest = useRef({ rowProps, onToggle, torrents })
  useLayoutEffect(() => { latest.current = { rowProps, onToggle, torrents } })
  // One set of handlers per torrent for as long as the list is shown.
  const [cache] = useState(() => new Map<string, CardHandlers>())
  const handlersFor = (hash: string): CardHandlers => {
    let handlers = cache.get(hash)
    if (!handlers) {
      const forward = (name: typeof EVENTS[number]) => (event: never) => {
        const torrent = byHash(latest.current.torrents).get(hash)
        const handler = torrent && latest.current.rowProps(torrent)[name] as ((event: never) => void) | undefined
        handler?.(event)
      }
      handlers = Object.fromEntries(EVENTS.map(name => [name, forward(name)])) as unknown as CardHandlers
      handlers.onToggle = (range) => latest.current.onToggle(hash, range)
      cache.set(hash, handlers)
    }
    return handlers
  }
  return wrapList(
    // One column that may shrink, so a card with its checkbox stays within a phone's width.
    // As many cards as fit side by side, sharing the whole width, so the space beside them is the
    // same left and right. At least 21.875rem each, which the row of facts needs, so a tablet shows two
    // of them, as a desktop does: upright (744px), and sideways (1024px) beside the filters. Narrower screens show one, as wide as the screen.
    <ul data-list-edge className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21.875rem),1fr))] items-start gap-2 max-sm:-mx-2">
      {torrents.map(torrent => (
        <TorrentCard
          key={torrent.hash}
          torrent={torrent}
          isSelected={selected.has(torrent.hash)}
          isOpen={openHash === torrent.hash}
          showCheckboxes={showCheckboxes}
          tabIndex={rowProps(torrent).tabIndex}
          handlers={handlersFor(torrent.hash)}
        />
      ))}
    </ul>,
  )
}
