// The color of an action, shown while the mouse is over it (.tone in index.css): red deletes or
// bans, blue downloads, green starts, yellow stops, like the statuses they lead to.
export type Tone = 'red' | 'blue' | 'green' | 'yellow'

export const TONES: Record<Tone, string> = {
  red: 'tone tone-red',
  blue: 'tone tone-blue',
  green: 'tone tone-green',
  yellow: 'tone tone-yellow',
}
