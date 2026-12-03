import { cn } from '@/lib/utils'

// How far something has come, as a ring drawn like the status icons: a thin 1px grey circle (at 16px),
// filled clockwise from the top in the primary color. Without a percent, a quarter of it turns.
export function ProgressRing({ percent, className }: { percent: number | null; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" className={cn('-rotate-90 rtl:-scale-x-100', percent === null && 'animate-spin', className)}>
      <circle cx="12" cy="12" r="10" strokeWidth="1.5" className="stroke-muted-foreground/40" />
      <circle
        cx="12" cy="12" r="10" strokeWidth="2.5" pathLength={100} strokeDasharray={`${percent ?? 25} 100`}
        className="stroke-primary transition-[stroke-dasharray] duration-300"
      />
    </svg>
  )
}
