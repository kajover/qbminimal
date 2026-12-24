import { createLucideIcon, type IconNode, type LucideIcon } from 'lucide-react'

// Status icons drawn inside a circle, so every status reads as the same kind of mark. Lucide has
// circled versions of some; the rest are its own drawings, shrunk into a circle here.

type Shape = [tag: 'path', attrs: { d: string }][]

const SHAPES = {
  hourglass: [
    ['path', { d: 'M5 22h14' }], ['path', { d: 'M5 2h14' }],
    ['path', { d: 'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22' }],
    ['path', { d: 'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2' }],
  ],
  activity: [['path', { d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' }]],
  // The same line as the pulse, flat: inactive.
  flat: [['path', { d: 'M22 12H2' }]],
  rotate: [['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }], ['path', { d: 'M21 3v5h-5' }]],
  triangle: [['path', { d: 'M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z' }]],
  hardDrive: [
    ['path', { d: 'M10 16h.01' }], ['path', { d: 'M6 16h.01' }], ['path', { d: 'M21.946 12.013H2.054' }],
    ['path', { d: 'M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }],
  ],
} satisfies Record<string, Shape>

// The drawing at half size in the middle of a circle, its lines thickened to match the circle's.
function circled(name: keyof typeof SHAPES): LucideIcon {
  const inner = SHAPES[name].map(([tag, attrs], i) => [tag, { ...attrs, transform: 'translate(6 6) scale(0.5)', strokeWidth: 3.5, key: `p${i}` }])
  return createLucideIcon(`circle-${name}`, [['circle', { cx: '12', cy: '12', r: '10', key: 'c' }], ...inner] as IconNode)
}

export const CircleHourglass = circled('hourglass')
export const CircleActivity = circled('activity')
export const CircleFlat = circled('flat')
export const CircleRotate = circled('rotate')
export const CircleHardDrive = circled('hardDrive')
export const CircleTriangle = circled('triangle')

// Lucide's circled arrows with the circle dashed: stalled, ready to go but nothing moving.
const dashed = (name: string, ...paths: string[]) => createLucideIcon(name, [
  ['circle', { cx: '12', cy: '12', r: '10', strokeDasharray: '2.2 4.083', key: 'c' }], ...paths.map((d, i) => ['path', { d, key: `p${i}` }]),
] as IconNode)

export const CircleDashedUp = dashed('circle-dashed-up', 'm16 12-4-4-4 4', 'M12 16V8')
export const CircleDashedDown = dashed('circle-dashed-down', 'M12 8v8', 'm8 12 4 4 4-4')
