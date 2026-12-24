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

// Whether a word of the text starts with this one: "end" in "End time", not in "Spend".
const startsWord = (text: string, word: string) => (' ' + text).split(word).slice(0, -1).some(before => !/[\p{L}\p{N}]$/u.test(before))

// The settings with every word in their name, help, group or section. Those with all of them in the
// name come first, and among these the ones where they start a word.
export function findSettings(settings: readonly FoundSetting[], query: string): FoundSetting[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const rank = (setting: FoundSetting) => {
    const label = plain(setting.label)
    if (words.every(word => startsWord(label, word))) return 0
    if (words.every(word => label.includes(word))) return 1
    const all = plain([setting.label, setting.help, setting.group, setting.sectionTitle].join(' '))
    return words.every(word => all.includes(word)) ? 2 : 3
  }
  const ranked = settings.map(setting => ({ setting, rank: rank(setting) }))
  return [0, 1, 2].flatMap(wanted => ranked.filter(found => found.rank === wanted).map(found => found.setting))
}
