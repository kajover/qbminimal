import type { ComponentProps } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

// Round, so a search is told from a form's fields at a glance. Otherwise like the outlined buttons
// beside it, under the mouse too. With the focus its border takes the primary color. Not on phones,
// where the field opens with the focus and would always have it: there only the keyboard shows it.
const SEARCH_FIELD = 'rounded-full border-border bg-background dark:border-input dark:bg-input/30 group-hover/search:not-focus:bg-accent dark:group-hover/search:not-focus:bg-input/70 wide:focus:not-aria-invalid:border-primary dark:wide:focus:not-aria-invalid:border-primary dark:aria-invalid:border-destructive dark:wide:focus:bg-background focus-visible:border-primary dark:focus-visible:not-aria-invalid:border-primary focus-visible:ring-0'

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
      icon={<Search className="size-4 wide:group-has-[input:focus]/search:text-primary" />}
      {...props}
    />
  )
}
