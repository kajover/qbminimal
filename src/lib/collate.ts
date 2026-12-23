// Text comparisons for sorting, each with one collator made once. localeCompare with options
// builds a new collator on every call: sorting 10,000 torrents by name took 240ms that way.
// The browser's language decides the order, as localeCompare did.

// Letters case and accents aside, numbers by value ("file 2" before "file 10").
export const compareText = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
// Numbers by value, letters exactly.
export const compareNumbered = new Intl.Collator(undefined, { numeric: true }).compare

// Each text's place in compareText's order; texts it takes for the same share one. A torrent list is
// sorted again with every refresh while its names stay, so "ranks", from the last time, is used
// again unless a text is new. Comparing numbers is about six times as fast.
export function rankTexts(texts: string[], ranks: ReadonlyMap<string, number>): ReadonlyMap<string, number> {
  if (texts.every(text => ranks.has(text))) return ranks
  const next = new Map<string, number>()
  let before: string | null = null
  let rank = 0
  for (const text of [...new Set(texts)].sort(compareText)) {
    if (before !== null && compareText(before, text) !== 0) rank++
    next.set(text, rank)
    before = text
  }
  return next
}

// Names for a list to pick from, in the language's order: A, b, C, not the capitals first, and
// Season 2 before Season 10, as in the torrents' columns.
export const sortNames = (names: Iterable<string>) => [...names].sort(compareNumbered)

// Text to search in or for: in lower case, and with letters such as ü as one character. Names made on
// a Mac can have them as two (u and its dots), which typing ü wouldn't find.
export const foldCase = (text: string) => text.normalize('NFC').toLowerCase()
