// While an edge is dragged, its resize cursor shows everywhere, also where the pointer runs past
// the edge at its limit or over buttons, until the drag ends. Returns what ends it.
export function holdCursor(cursor: string): () => void {
  const root = document.documentElement
  root.style.setProperty('--drag-cursor', cursor)
  root.dataset.dragCursor = ''
  return () => {
    delete root.dataset.dragCursor
    root.style.removeProperty('--drag-cursor')
  }
}

// After a drag or a finger's tap the browser may still send a click to whatever now lies there: a
// card where a panel closed, or a button of the details a tap just opened. That one click is dropped.
// Safari can send it late, while it waits for a double tap; a new press ends the wait, so its own
// click counts.
export function swallowClick() {
  const stop = () => {
    window.clearTimeout(timer)
    window.removeEventListener('click', drop, { capture: true })
    window.removeEventListener('pointerdown', stop, { capture: true })
  }
  const drop = (event: MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
    stop()
  }
  const timer = window.setTimeout(stop, 700)
  window.addEventListener('click', drop, { capture: true })
  window.addEventListener('pointerdown', stop, { capture: true })
}
