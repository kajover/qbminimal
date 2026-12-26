import { useLayoutEffect, useState } from 'react'

const DURATION = 220

// How far the panel is from being off the screen on its end side, without the slide it's in.
function wayOut(panel: HTMLElement) {
  const box = panel.getBoundingClientRect()
  const moved = parseFloat(getComputedStyle(panel).translate) || 0
  return getComputedStyle(panel).direction === 'rtl' ? -(box.right - moved) : window.innerWidth - (box.left - moved)
}

// Slides a panel in from the screen's end edge and out past it, the same on every screen. `present`
// says whether to draw it, which it still is while it slides out. Not an animation class: its clock
// runs while the browser is busy with the rest of the page, and an iPhone then showed nothing of it.
// So it slides in once the page is drawn, and what closing it costs waits until it's out.
// A panel that's open from the start is just there.
export function useSlide(open: boolean) {
  const [panel, setPanel] = useState<HTMLElement | null>(null)
  const [state, setState] = useState({ open, present: open, slides: false })
  if (state.open !== open) setState({ open, present: true, slides: true })

  useLayoutEffect(() => {
    if (!panel || !state.slides) return
    const gone = () => setState(current => (current.open ? current : { ...current, present: false }))
    const slides = window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    const put = (translate: string) => panel.style.setProperty('translate', translate)
    const slideTo = (translate: string) => {
      panel.style.setProperty('transition', `translate ${DURATION}ms cubic-bezier(0.4, 0, 0.2, 1)`)
      put(translate)
    }
    const rest = () => {
      panel.style.removeProperty('transition')
      panel.style.removeProperty('translate')
    }
    if (!slides) {
      rest()
      if (!state.open) gone()
      return
    }
    if (!state.open) {
      slideTo(`${wayOut(panel)}px`)
      const timer = setTimeout(gone, DURATION)
      return () => clearTimeout(timer)
    }
    // Opened again on its way out, it turns round where it is.
    if (panel.style.getPropertyValue('translate')) {
      slideTo('0px')
      const timer = setTimeout(rest, DURATION)
      return () => clearTimeout(timer)
    }
    let timer: ReturnType<typeof setTimeout>
    put('200vw')
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        put(`${wayOut(panel)}px`)
        // Read, so the slide starts from there.
        void panel.offsetWidth
        slideTo('0px')
        timer = setTimeout(rest, DURATION)
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [panel, state.open, state.slides])

  return { present: state.present, panel: setPanel }
}
