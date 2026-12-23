// Finding a setting by its words, over every section of the Settings page.

export interface FoundSetting {
  // Marks the setting on the page, as data-setting.
  id: string
  label: string
  help?: string
  section: string
  sectionTitle: string
  group: string
}

// Without accents and capitals, so "lange" finds "Länge".
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// The settings with every word in their name, help, group or section, those with all of them in
// the name first.
export function findSettings(settings: readonly FoundSetting[], query: string): FoundSetting[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const holds = (text: string) => { const p = plain(text); return words.every(word => p.includes(word)) }
  const found = settings.filter(s => holds([s.label, s.help, s.group, s.sectionTitle].join(' ')))
  return [...found.filter(s => holds(s.label)), ...found.filter(s => !holds(s.label))]
}
