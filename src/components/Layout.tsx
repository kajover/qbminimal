import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { HeaderSlot } from '@/components/HeaderSlot'
import { ConnectionBanner } from '@/components/ConnectionBanner'
import { DropOverlay } from '@/components/DropOverlay'
import { TabSpeeds } from '@/components/TabSpeeds'
import { GlobalSpeeds } from '@/components/GlobalSpeeds'
import { EXTRA_PAGES, MAIN_PAGES, MENU_PAGES, type PageId } from '@/components/navigation'
import { usePageKeys } from '@/components/pageKeys'
import { StatusDots } from '@/components/StatusDots'
import { ProgressRing } from '@/components/ProgressRing'
import { onIncoming } from '@/lib/incoming'
import { installLabel, useInstallState } from '@/lib/updateInstall'
import { usePageNotes } from '@/hooks/useStatusNotes'
import { useSession } from '@/hooks/useSession'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useDisplayOption } from '@/lib/displayOptions'
import { checkForUpdatesIfDue } from '@/lib/updateNotice'
import { sendPendingCounts } from '@/lib/updates'
import { readStored, writeStored } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { PAGE_SCROLL_ID, pageScroller, WIDE } from '@/lib/pageScroll'
import { pageKeys, withKeys } from '@/lib/shortcutKeys'
import { t } from '@/i18n'

interface LayoutProps {
  // The tab that's lit, and the page on screen, which can follow it a few frames later.
  page: PageId
  shownPage?: PageId
  onNavigate: (page: PageId) => void
  children: ReactNode
}

// While an update installs, its progress shows in one place on every page: on the menu button, or
// with the menu bar on, beside Settings in the sidebar or tab bar. The label is for screen readers; the ring says it to the eye.
function useInstallNote() {
  const { percent, step } = useInstallState()
  return percent === null ? null : { percent: step === 'downloading' ? percent : null, label: installLabel(step ?? 'preparing', percent) }
}

function InstallRing({ className }: { className?: string }) {
  const note = useInstallNote()
  if (!note) return null
  return (
    <span className={cn('shrink-0', className)} title={note.label}>
      <ProgressRing percent={note.percent} className="size-4" />
      <span className="sr-only">{note.label}</span>
    </span>
  )
}

// The open page's icon has thicker lines. Not filled: most of these icons would lose what's drawn
// inside them, and some have nothing to fill, so they'd no longer look like one set.
const iconStroke = (current: boolean) => (current ? 2.75 : 2)

// The open page's name is bold. Every name keeps the room of its plain and bold forms, held by
// invisible copies that screen readers skip, so nothing moves when another page opens. Both,
// because bold is the narrower one in some Arabic and Thai fonts.
function PageLabel({ label, current, className }: { label: string; current: boolean; className?: string }) {
  return (
    <span data-label={label} className={cn('grid min-w-0 text-start grid-cols-[minmax(0,1fr)] before:invisible before:col-start-1 before:row-start-1 before:truncate before:content-[attr(data-label)] after:invisible after:col-start-1 after:row-start-1 after:truncate after:font-bold after:content-[attr(data-label)]', className)}>
      <span className={cn('col-start-1 row-start-1 truncate', current && 'font-bold')}>{label}</span>
    </span>
  )
}

function PageItem({ id, label, icon: Icon, page, onNavigate }: (typeof MAIN_PAGES)[number] & { page: PageId; onNavigate: (page: PageId) => void }) {
  const notes = usePageNotes()
  return (
    <DropdownMenuItem aria-current={page === id ? 'page' : undefined} className={cn(page === id && 'bg-accent text-accent-foreground')} onSelect={() => onNavigate(id)}>
      <Icon strokeWidth={iconStroke(page === id)} className={cn(page === id && 'text-accent-foreground')} />
      <PageLabel label={label} current={page === id} />
      {(id === 'torrents' || id === 'statistics') && <StatusDots notes={notes[id]} />}
    </DropdownMenuItem>
  )
}

// The menu button: the pages and the way out. A little room between the items keeps the open
// page's background apart from the one hovered next to it. Settings can add a sidebar or tab bar beside it.
// The menu icon, drawn on whole pixels: three 2px lines 6px apart in a 20px box, so the middle one
// covers exactly the two pixels around the buttons' middle and stays sharp. Lucide's, drawn on its
// 24-unit grid at this size, put its lines between pixels.
function MenuLines() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M3 4h14M3 10h14M3 16h14" />
    </svg>
  )
}

function PagesMenu({ page, onNavigate }: { page: PageId; onNavigate: (page: PageId) => void }) {
  const { signOut } = useSession()
  // Closing gives focus back to the button, which browsers then ring as if reached by keyboard.
  // That's kept for the keyboard and left out after a click or tap.
  const byPointer = useRef(false)
  // A dot in the colour of the first thing out of the ordinary, as the statistics show it.
  const notes = usePageNotes().all
  // With the menu bar on, Settings in the sidebar or tab bar shows the install instead.
  const menuBar = useDisplayOption('menuBar')
  const installNote = useInstallNote()
  const install = menuBar ? null : installNote
  const labels = [...(install ? [install.label] : []), ...notes.map(note => note.label)]
  return (
    <DropdownMenu>
      {/* On the same middle as every other button in the header, as is the title beside it. */}
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative size-8" aria-label={labels.length ? `${t('Menu')}: ${labels.join(', ')}` : t('Menu')} title={t('Menu')} onPointerDown={() => { byPointer.current = true }} onKeyDown={() => { byPointer.current = false }}>
          <MenuLines />
          {/* An install in progress shows in place of the dot: it says more, and it soon ends. */}
          {install ? (
            <span aria-hidden className="absolute -end-0.5 -top-0.5 rounded-full bg-background p-px"><ProgressRing percent={install.percent} className="size-3.5" /></span>
          ) : notes[0] && <span aria-hidden className={cn('absolute end-0.5 top-0.5 size-2.5 rounded-full ring-2 ring-background', notes[0].dot)} />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="flex w-52 flex-col gap-0.5" onPointerDown={() => { byPointer.current = true }} onKeyDown={() => { byPointer.current = false }} onCloseAutoFocus={(e) => { if (byPointer.current) e.preventDefault() }}>
        {MAIN_PAGES.map(item => <PageItem key={item.id} {...item} page={page} onNavigate={onNavigate} />)}
        <DropdownMenuSeparator />
        {EXTRA_PAGES.map(item => <PageItem key={item.id} {...item} page={page} onNavigate={onNavigate} />)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut />
          {t('Logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Pages that fill the frame's height, so only their lists scroll, not the page. Add only stops
// there (FIT_PAGE), so an opened file list scrolls inside the form.
const FILLS_FRAME = new Set<string>(['torrents', 'search', 'statistics', 'rss', 'add'])

// The phone tab bar's own height, as --nav-bar-height (index.css adds its gap above the home
// indicator to make --bottom-nav-height), and the header's, as --header-height. The page scrolls
// under both, with that much room at each end. Only the bars' own sizes are measured: Safari's
// window height changes with zooming and its toolbar, so it can't place them.
function useBarSizes() {
  const header = useRef<HTMLElement>(null)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = document.documentElement.style
    const observer = new ResizeObserver(() => {
      if (nav.current?.offsetHeight) root.setProperty('--nav-bar-height', `${nav.current.offsetHeight}px`)
      if (header.current) root.setProperty('--header-height', `${header.current.offsetHeight}px`)
    })
    if (nav.current) observer.observe(nav.current)
    if (header.current) observer.observe(header.current)
    return () => {
      observer.disconnect()
      root.removeProperty('--nav-bar-height')
      root.removeProperty('--header-height')
    }
  }, [])
  return { header, nav }
}

// The frame scrolls the area below the header, which the keys only reach while focus is in it.
// So with focus on nothing, or on the header or sidebar, the arrows, Page Up and Down, Home, End
// and Space scroll it all the same. Space on a button still presses it.
function usePageScrollKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const area = document.getElementById(PAGE_SCROLL_ID)
      const target = event.target as HTMLElement
      if (!area || pageScroller() !== area || area.contains(target) || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="tablist"], [role="radiogroup"], [role="slider"], [role="listbox"]')) return
      const onNothing = target === document.body
      const page = area.clientHeight * 0.875
      const by: Record<string, number> = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page }
      if (onNothing && event.key === ' ') by[' '] = event.shiftKey ? -page : page
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        area.scrollTo({ top: event.key === 'Home' ? 0 : area.scrollHeight, behavior: 'smooth' })
      } else if (event.key in by) {
        event.preventDefault()
        area.scrollBy({ top: by[event.key], behavior: event.key.startsWith('Arrow') ? 'instant' : 'smooth' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

const SIDEBAR_KEY = 'qbminimal.sidebar'
const SIDEBAR_WIDTH_KEY = 'qbminimal.sidebarWidth'
// Dragged narrower than SIDEBAR_COLLAPSE, the sidebar hides; between that and SIDEBAR_MIN it stays at SIDEBAR_MIN.
const SIDEBAR_MIN = 120
const SIDEBAR_MAX = 320
const SIDEBAR_COLLAPSE = 72

const storedWidth = () => {
  const width = Number(readStored(SIDEBAR_WIDTH_KEY))
  return width >= SIDEBAR_MIN && width <= SIDEBAR_MAX ? width : null
}

// Wide screens only. The sidebar is 9.5rem wide, or as wide as its labels if they need more, until it's dragged by its edge, which also
// holds the button that hides and shows it. --sidebar-width lets panels fixed to the window line up
// with the main column.
function useSidebar() {
  const [shown, setShown] = useState(() => readStored(SIDEBAR_KEY) !== 'hidden')
  const [width, setWidth] = useState<number | null>(storedWidth)
  const [measured, setMeasured] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => setMeasured(entry.contentRect.width))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const show = (on: boolean) => {
    writeStored(SIDEBAR_KEY, on ? null : 'hidden')
    setShown(on)
  }

  const startDrag = (event: ReactPointerEvent) => {
    if (event.button !== 0 || (event.target as Element).closest('button') || !box.current) return
    event.preventDefault()
    const rect = box.current.getBoundingClientRect()
    const rtl = getComputedStyle(box.current).direction === 'rtl'
    let latest = { shown, width }
    const move = (e: PointerEvent) => {
      const dragged = rtl ? rect.right - e.clientX : e.clientX - rect.left
      latest = dragged < SIDEBAR_COLLAPSE
        ? { shown: false, width: latest.width }
        : { shown: true, width: Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, dragged))) }
      setShown(latest.shown)
      if (latest.shown) setWidth(latest.width)
    }
    // Whichever of pointerup and pointercancel comes first ends the drag; the other is removed too,
    // or a later one would save this drag's state again.
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      document.body.style.removeProperty('cursor')
      document.body.style.removeProperty('user-select')
      writeStored(SIDEBAR_KEY, latest.shown ? null : 'hidden')
      writeStored(SIDEBAR_WIDTH_KEY, latest.width ? String(latest.width) : null)
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  // A double click on the edge goes back to fitting the labels.
  const resetWidth = () => {
    writeStored(SIDEBAR_WIDTH_KEY, null)
    setWidth(null)
  }

  return { shown, width, measured, box, show, startDrag, resetWidth }
}

// The statistics open over the page from the speeds in the header, loaded when first asked for.
const StatisticsDialog = lazy(() => import('@/components/torrents/TorrentStats').then(m => ({ default: m.StatisticsDialog })))

export function Layout({ page, shownPage = page, onNavigate, children }: LayoutProps) {
  const { signOut } = useSession()
  const { shown: sidebarShown, width: sidebarWidth, measured: sidebarMeasured, box: sidebarBox, show: showSidebar, startDrag, resetWidth } = useSidebar()
  const { header: headerRef, nav: navRef } = useBarSizes()
  const menuBar = useDisplayOption('menuBar')
  // Signed in now, so look for updates in the background, unless that was done lately.
  useEffect(() => {
    if (__DEMO__) return
    checkForUpdatesIfDue()
    sendPendingCounts()
    // A page can stay open for days, so it looks again whether a check is due.
    const timer = setInterval(() => checkForUpdatesIfDue(), 60 * 60 * 1000)
    return () => clearInterval(timer)
  }, [])
  const wide = useMediaQuery(WIDE)
  const [statsOpen, setStatsOpen] = useState(false)
  // A dropped file opens the Add page, which the dialog would cover.
  useEffect(() => onIncoming(() => setStatsOpen(false)), [])
  usePageKeys(onNavigate)
  usePageScrollKeys()
  // Where each page's title row goes; on phones without the selection bar.
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  // The same object until something changes, or every page's title row is measured on each refresh.
  const headerSlot = useMemo(() => (slot ? { element: slot, whole: wide } : null), [slot, wide])

  const notes = usePageNotes()
  const navButton = ({ id, label, icon: Icon }: (typeof MAIN_PAGES)[number]) => (
    <Button key={id} variant={page === id ? 'secondary' : 'ghost'} className="justify-start gap-2 overflow-hidden" title={withKeys(label, pageKeys(MENU_PAGES.findIndex(item => item.id === id) + 1))} aria-current={page === id ? 'page' : undefined} onClick={() => onNavigate(id)}>
      {/* 14px labels like the tab bar's, with 16px icons beside them, as on the other buttons. */}
      <Icon strokeWidth={iconStroke(page === id)} className="size-4" />
      <PageLabel label={label} current={page === id} />
      {(id === 'torrents' || id === 'statistics') && <StatusDots notes={notes[id]} />}
      {id === 'settings' && <InstallRing className="ms-auto" />}
    </Button>
  )

  return (
    // Below the wide layout (WIDE in pageScroll.ts) the window scrolls the page, under a glass header and a floating
    // glass tab bar, with room at the end so it can always come clear of the tab bar. Only a scrolling
    // window lets iPhone Safari show the page on behind its address bar; a fixed frame stops at it
    // and leaves a blank strip. Nothing may make the page wider than the screen: iPhone Safari would
    // then widen the whole layout, open it zoomed in, and push the tab bar out of sight.
    // In the frame (the wide layout) the window holds still: the header spans it on top and only
    // the area below scrolls.
    <div style={{ '--sidebar-width': `${sidebarMeasured}px` } as CSSProperties} className="min-h-dvh bg-background narrow:overflow-x-clip frame:flex frame:h-dvh frame:min-h-0 frame:flex-col frame:overflow-hidden">
      {/* Fixed where the window scrolls: iPhone Safari stops drawing a sticky header while the page
          is pulled past its end, leaving an empty strip. The page leaves its height free at the
          top instead. Not a transform, which would hold the selection bar fixed inside it. */}
      <header ref={headerRef} className="glass-bar sticky top-0 z-40 border-b pt-[env(safe-area-inset-top)] window-scroll:fixed window-scroll:inset-x-0 frame:shrink-0">
        {/* The same side room as the content below, so the menu button lines up with the list's
            start and the last button with its end: on phones the cards and table reach 0.5rem
            past the page's 1rem margin. */}
        <div className="flex h-12 items-center justify-between gap-2 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]">
          <div className="flex shrink-0 items-center gap-2">
            <PagesMenu page={page} onNavigate={onNavigate} />
            {/* Left out for room; screen readers still hear it. */}
            <h1 className="sr-only">{t('qBittorrent')}</h1>
          </div>
          {/* The title sits as far from the menu icon at every width. */}
          <div ref={setSlot} className="flex min-w-0 flex-1 items-center" />
          <GlobalSpeeds onOpen={() => setStatsOpen(true)} />
        </div>
        <ConnectionBanner />
      </header>

      <div className="frame:min-h-0 frame:flex-1">
        <div className="flex frame:h-full">
          {/* Above the torrent details panel (z-30), so the edge handle is never covered. */}
          <div ref={sidebarBox} className={cn('relative z-35 hidden h-full shrink-0', menuBar && 'wide:flex')}>
            {/* The header's room at the start, so the pages line up under the menu button. */}
            {sidebarShown && (
              <aside style={sidebarWidth ? { width: sidebarWidth } : undefined} className="flex w-max min-w-38 flex-col overflow-x-hidden overflow-y-auto pt-2 pe-2 pb-4 ps-4">
                <nav aria-label={t('Pages')} className="flex flex-col gap-1">{MAIN_PAGES.map(navButton)}</nav>
                <div className="mt-2 flex flex-col gap-1 border-t pt-2">
                  {EXTRA_PAGES.map(navButton)}
                </div>
                {/* At the bottom and quieter, apart from the pages. The sidebar's bottom room, the page's,
                    puts its bottom edge level with the end of the lists on Torrents and Search. */}
                <Button variant="ghost" className="mt-auto w-full justify-start gap-2 overflow-hidden text-muted-foreground" onClick={() => void signOut()}>
                  <LogOut className="size-4" />
                  <span className="truncate">{t('Logout')}</span>
                </Button>
              </aside>
            )}
            {/* The sidebar's edge: drag it to resize, or past a point to hide; the button in its middle hides and shows it.
                With the sidebar hidden it takes no room, so the content starts where the menu button does.
                Its background is solid in both themes, so the edge line doesn't show through it. */}
            <div className={cn('group relative w-px bg-border', !sidebarShown && '-me-px')}>
              <div aria-hidden className="absolute inset-y-0 -inset-x-1.5 z-10 cursor-col-resize touch-none" onPointerDown={startDrag} onDoubleClick={resetWidth} />
              <Button
                variant="outline"
                size="icon"
                className="absolute top-1/2 left-1/2 z-20 h-8 w-3 min-w-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background p-0 text-muted-foreground shadow-none hover:bg-accent hover:text-foreground dark:bg-background dark:hover:bg-accent"
                aria-label={sidebarShown ? t('Hide sidebar') : t('Show sidebar')}
                aria-expanded={sidebarShown}
                title={sidebarShown ? t('Hide sidebar') : t('Show sidebar')}
                onClick={() => showSidebar(!sidebarShown)}
              >
                {sidebarShown ? <ChevronLeft className="size-2.5 rtl:rotate-180" /> : <ChevronRight className="size-2.5 rtl:rotate-180" />}
              </Button>
            </div>
          </div>
          <main id={PAGE_SCROLL_ID} className={cn('min-w-0 flex-1 frame:h-full frame:overflow-x-hidden frame:overflow-y-auto pt-4 window-scroll:pt-[calc(var(--header-height,calc(3rem+1px+env(safe-area-inset-top)))+1rem)] pb-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] narrow:pb-[calc(var(--bottom-nav-height,5rem)+1rem)]')}>
            {/* The torrent list and search results take the whole width; the other pages are easier to read narrower. */}
            {/* Sized for the page on screen, which can trail the tapped tab by a few frames. Some fill
                the frame's height, so only their lists scroll. */}
            <div className={cn(shownPage !== 'torrents' && shownPage !== 'search' && 'mx-auto w-full max-w-4xl', FILLS_FRAME.has(shownPage) && 'frame:h-full')}>
              <HeaderSlot value={headerSlot}>{children}</HeaderSlot>
            </div>
          </main>
        </div>
      </div>

      <DropOverlay />
      <TabSpeeds />
      {statsOpen && <Suspense fallback={null}><StatisticsDialog open onOpenChange={setStatsOpen} /></Suspense>}

      {/* Phones: a floating glass capsule, clear of the screen's edges and the home indicator. */}
      <nav
        ref={navRef}
        aria-label={t('Pages')}
        style={{ '--bar-bottom': 'var(--bottom-edge)' } as CSSProperties}
        // Centred and no wider than a phone's on tablets, where the full width is far to reach across.
        className={cn('glass bottom-bar inset-x-[max(0.75rem,env(safe-area-inset-left))] z-30 mx-auto max-w-lg rounded-full wide:hidden', !menuBar && 'hidden')}
      >
        <div className="flex justify-around px-1 py-1.5">
          {/* The side padding only counts where the names barely fit; elsewhere they share the spare room. */}
          {MAIN_PAGES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => onNavigate(id)} className={cn('flex min-w-0 flex-auto flex-col items-center rounded-full px-0.5 py-1 [:root[data-tab-labels=off]_&]:py-2', page === id ? 'bg-foreground/10 text-foreground' : 'text-muted-foreground')}>
              {/* 18px icons over 12px names; with the names hidden in Settings, 20px icons on their own. */}
              <span className="relative">
                <Icon strokeWidth={iconStroke(page === id)} className="size-4.5 [:root[data-tab-labels=off]_&]:size-5" />
                {id === 'torrents' && notes.torrents[0] && <span aria-hidden className={cn('absolute -end-1 -top-0.5 size-2 rounded-full ring-2 ring-background', notes.torrents[0].dot)} />}
                {id === 'settings' && <InstallRing className="absolute -end-1.5 -top-1 rounded-full bg-background p-px [&_svg]:size-3" />}
              </span>
              {/* Hidden in Settings, the names stay for screen readers. */}
              <PageLabel label={label} current={page === id} className="max-w-full text-center text-xs [:root[data-tab-labels=off]_&]:sr-only" />
              {id === 'torrents' && notes.torrents[0] && <span className="sr-only">{notes.torrents[0].label}</span>}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
