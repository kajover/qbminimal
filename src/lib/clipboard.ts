// navigator.clipboard needs HTTPS or localhost, so plain-HTTP setups fall back to the older copy command.
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the older method.
  }
  const focused = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  // An open dialog takes the focus back from anything outside it, and nothing would be copied.
  const place = focused?.closest('[role="dialog"]') ?? document.body
  place.appendChild(area)
  area.focus({ preventScroll: true })
  area.select()
  // The text goes in the copy itself too, should something else have the focus after all.
  const fill = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
  }
  document.addEventListener('copy', fill, true)
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.removeEventListener('copy', fill, true)
    area.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}
