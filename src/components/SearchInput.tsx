import type { ComponentProps } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

// Round and grey, so a search is told from a form's fields at a glance. With the focus it turns to
// the page's background with a border in the primary color. The border is always there, only
// transparent at rest, so nothing moves. That border is the focus mark, for the keyboard as well.
const SEARCH_FIELD = 'rounded-full border-transparent bg-muted dark:bg-muted group-hover/search:not-focus:bg-muted-hover dark:group-hover/search:not-focus:bg-muted-hover focus:border-primary focus:bg-background dark:focus:bg-background focus-visible:border-primary focus-visible:ring-0'

// A search field: the shared field with a magnifying glass and its ×, taking the text instead of
// the change event.
// `className` sizes the wrapper; the field fills it.
export function SearchInput({ value, onValueChange, className, inputClassName, ...props }: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string
  onValueChange: (value: string) => void
  inputClassName?: string
}) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      wrapperClassName={cn('group/search', className)}
      className={cn(SEARCH_FIELD, inputClassName)}
      icon={<Search className="size-4 group-has-[input:focus]/search:text-primary" />}
      {...props}
    />
  )
}
