import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { toast } from '@/hooks/use-toast'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { t } from '@/i18n'

// A small copy button beside a value, such as a torrent's name or hash. It shows a tick for a
// moment once copied. Its icon has the text colour, like the rename and delete buttons beside it.
// `iconClassName` sizes the icon, to match the buttons beside it.
export function CopyButton({ text, label, className, iconClassName = 'size-3.5' }: { text: string; label: string; className?: string; iconClassName?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const name = t('Copy {label}', { label })
  const copy = async () => {
    if (await copyAndSay(text, label)) setCopied(true)
  }
  return (
    <Tooltip label={name}>
      <Button type="button" variant="ghost" size="icon" className={cn('size-7 shrink-0', className)} aria-label={name} onClick={copy}>
        {copied ? <Check className={iconClassName} /> : <Copy className={iconClassName} />}
      </Button>
    </Tooltip>
  )
}

// Copies text and says whether it worked, for menus that copy.
export async function copyAndSay(text: string, label: string): Promise<boolean> {
  const ok = await copyText(text)
  if (ok) toast.success(t('{label} copied', { label }))
  else toast.error(t("Couldn't copy {label}", { label }))
  return ok
}
