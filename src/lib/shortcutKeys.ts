// Keyboard shortcuts named in hover labels and menus, so each one is found where it's used.
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'
export const ALT = isMac ? '⌥' : 'Alt'

// Ctrl or ⌘ with a key, written the way each system writes it: ⌘S, Ctrl+S.
export const modKey = (key: string) => (isMac ? `${MOD}${key}` : `${MOD}+${key}`)

// Option or Alt with a key: ⌥C, Alt+C. For the actions on the selection, which a key alone could
// run by accident; Ctrl or ⌘ with C, T, L, R or M belongs to the browser.
export const altKey = (key: string) => (isMac ? `${ALT}${key}` : `${ALT}+${key}`)

// A label with its shortcut after it, as in "Start (⌥S)".
export const withKeys = (label: string, keys: string) => `${label} (${keys})`

// The keys that go to a page: G, then its place in the menu.
export const pageKeys = (place: number) => `G ${place}`

// The key pressed, as the shortcuts name it. A keyboard of another script (Russian, Greek, Arabic) types
// its own letters and digits, so there it's the Latin one on the same key.
export function pressedKey({ key, code }: { key: string; code: string }): string {
  const latin = /^(?:Key|Digit)(\w)$/.exec(code)?.[1]
  return (latin && key.length === 1 && key > '\u036f' ? latin : key).toLowerCase()
}

// Ctrl or ⌘ and Enter in a text box sends its form, where Enter alone starts a new line.
export function submitOnModEnter(event: { key: string; ctrlKey: boolean; metaKey: boolean; preventDefault: () => void; currentTarget: { form: HTMLFormElement | null } }) {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  if (event.currentTarget.form) submitForm(event.currentTarget.form)
}

// Submits a form from the keyboard, unless its button is off, as while it's already being sent.
export function submitForm(form: HTMLFormElement) {
  const off = [...form.elements].some(element => element instanceof HTMLButtonElement && element.type === 'submit' && element.disabled)
  if (!off) form.requestSubmit()
}
