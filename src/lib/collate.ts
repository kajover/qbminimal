// Text comparisons for sorting, each with one collator made once. localeCompare with options
// builds a new collator on every call: sorting 10,000 torrents by name took 240ms that way.
// The browser's language decides the order, as localeCompare did.

// Letters case and accents aside, numbers by value ("file 2" before "file 10").
export const compareText = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
// Numbers by value, letters exactly.
export const compareNumbered = new Intl.Collator(undefined, { numeric: true }).compare

// Names for a list to pick from, in the language's order: A, b, C, not the capitals first.
export const sortNames = (names: Iterable<string>) => [...names].sort((a, b) => a.localeCompare(b))

// Text to search in or for: in lower case, and with letters such as ü as one character. Names made on
// a Mac can have them as two (u and its dots), which typing ü wouldn't find.
export const foldCase = (text: string) => text.normalize('NFC').toLowerCase()
