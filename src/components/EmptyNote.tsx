import type { ReactNode } from 'react'

// Says why a page is empty, with the button that fills it right below.
export function EmptyNote({ text, hint, children }: { text: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center text-sm">
      <p className="text-muted-foreground">{text}</p>
      {children}
      {hint}
    </div>
  )
}
