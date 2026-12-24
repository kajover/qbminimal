import * as React from "react"
import { CircleAlert, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { t } from "@/i18n"

// Text fields get a × that empties them, the same in every browser.
const CLEARABLE = new Set(["text", "search", "url", "email", "tel"])
// Fields left without a frame around them: numbers keep their arrows, and the rest aren't typed in.
const UNWRAPPED = new Set(["number", "checkbox", "radio", "file", "hidden", "range", "color"])

// Sets a field's value the way typing does, so React's onChange sees it.
function setFieldValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value)
  field.dispatchEvent(new Event("input", { bubbles: true }))
}

// A small note under a field the browser finds incomplete, in place of the browser's own bubble,
// which can't be styled and differs in each browser. It looks like the hover labels, with an edge
// where it lies over something of the same color.
function InvalidNote({ message }: { message: string }) {
  const note = React.useRef<HTMLSpanElement>(null)
  // Below the last field of a list that scrolls, it would start out of sight.
  React.useEffect(() => note.current?.scrollIntoView?.({ block: "nearest" }), [])
  return (
    <span ref={note} role="alert" className="absolute start-0 top-full z-20 mt-1.5 flex items-center gap-1 rounded-md bg-foreground px-2 py-1 text-xs text-background ring-2 ring-background">
      <CircleAlert className="size-3 shrink-0" aria-hidden />
      {message}
    </span>
  )
}

// Room for the note below a field that has its line to itself, so it covers nothing. Beside a button
// the note lies over what's below instead, as the row would grow with it.
const NOTE_ROOM = "mb-10"
function hasOwnLine(field: HTMLElement) {
  const box = field.parentElement
  const row = box?.parentElement
  if (!row) return false
  // The button wrapped onto a line below.
  const next = box.nextElementSibling
  if (next && next.getBoundingClientRect().top > box.getBoundingClientRect().bottom) return true
  const { display, flexDirection } = getComputedStyle(row)
  return !display.includes("flex") || flexDirection.startsWith("column")
}

// Passes the field on to a ref given by the caller, of either kind.
function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) (ref as React.RefObject<T | null>).current = node
}

function useFieldExtras<T extends HTMLInputElement | HTMLTextAreaElement>(props: {
  value?: React.ComponentProps<"input">["value"]
  defaultValue?: React.ComponentProps<"input">["defaultValue"]
  onChange?: React.ChangeEventHandler<T>
  // The field has no frame to show the note in, so the browser shows its own.
  ownNote?: boolean
  onInvalid?: React.FormEventHandler<T>
  onBlur?: React.FocusEventHandler<T>
  required?: boolean
  type?: string
  ref?: React.Ref<T>
}) {
  const field = React.useRef<T | null>(null)
  const [typed, setTyped] = React.useState(() => String(props.defaultValue ?? "") !== "")
  const [note, setNote] = React.useState<{ message: string; room: boolean; value: typeof props.value } | null>(null)
  // Gone once the field is filled in some other way, such as by picking a folder.
  const shown = note && note.value === props.value ? note : null
  const filled = props.value !== undefined && props.value !== null ? String(props.value) !== "" : typed
  const { ref } = props
  const setRef = (node: T | null) => {
    field.current = node
    assignRef(ref, node)
  }
  // Spaces alone are no entry either, which the browser doesn't mind. A password may be anything.
  const refuseSpaces = (target: T) => {
    if (props.type !== "password") target.setCustomValidity(props.required && target.value && !target.value.trim() ? t("Fill in this field") : "")
  }
  React.useLayoutEffect(() => { if (field.current) refuseSpaces(field.current) })
  return {
    filled,
    invalid: shown?.message,
    room: shown?.room && NOTE_ROOM,
    fieldProps: {
      ref: setRef,
      onChange: (e: React.ChangeEvent<T>) => {
        setTyped(e.target.value !== "")
        setNote(null)
        refuseSpaces(e.target)
        props.onChange?.(e)
      },
      onInvalid: (e: React.FormEvent<T>) => {
        const target = e.currentTarget
        // Every wrong field is told, one after the other. Only the first takes the focus and says why.
        const first = [...target.form?.elements ?? []].find(field => "validity" in field && !(field as HTMLInputElement).validity.valid)
        if (!props.ownNote || (first && first !== target)) e.preventDefault()
        if (first && first !== target) return
        setNote({ message: target.validity.valueMissing ? t("Fill in this field") : target.validationMessage, room: hasOwnLine(target), value: props.value })
        target.focus()
        props.onInvalid?.(e)
      },
      onBlur: (e: React.FocusEvent<T>) => {
        // With its own room it stays until something is typed: leaving, a press on a button below would
        // move that button away from under the pointer.
        if (!note?.room) setNote(null)
        props.onBlur?.(e)
      },
    },
    clear: () => {
      if (!field.current) return
      setFieldValue(field.current, "")
      field.current.focus()
    },
  }
}

function ClearButton({ onClear, className }: { onClear: () => void; className?: string }) {
  return (
    // Out of the tab order, so forms don't gain a stop per field; the keyboard can select and delete.
    <button
      type="button"
      tabIndex={-1}
      className={cn("absolute end-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground", className)}
      aria-label={t("Clear")}
      title={t("Clear")}
      onClick={onClear}
    >
      <X className="size-4" />
    </button>
  )
}

const FIELD_CLASSES = "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input w-full min-w-0 rounded-md border bg-transparent transition-[color,box-shadow] outline-hidden disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive"

// Options of the fields: `className` styles the field; `wrapperClassName` sizes the frame around it,
// which holds the × and the note for a missing entry; `clearable={false}` leaves out the ×, for a
// field that brings a clear button of its own.
type FieldOptions = { wrapperClassName?: string; clearable?: boolean; icon?: React.ReactNode }

// `icon` shows at the field's start, such as a search field's magnifying glass.
function Input({ className, wrapperClassName, clearable: allowClear = true, icon, type, ref, ...props }: React.ComponentProps<"input"> & FieldOptions) {
  const kind = type ?? "text"
  const { filled, invalid, room, fieldProps, clear } = useFieldExtras<HTMLInputElement>({ ...props, type, ref, ownNote: UNWRAPPED.has(kind) })
  const withClear = allowClear && CLEARABLE.has(kind)
  const clearable = withClear && !props.disabled && !props.readOnly
  const input = (
    <input
      type={type}
      data-slot="input"
      className={cn(
        FIELD_CLASSES,
        "file:text-foreground h-9 px-3 py-1 text-sm file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium",
        className,
        // Room for the ×, kept over any padding the field sets, and no second × from the browser.
        withClear && (filled || invalid) && "pe-8",
        icon && "ps-8",
        // iPhone Safari draws its own, taller search field; this keeps the height set here.
        kind === "search" && "appearance-none [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
      )}
      {...props}
      {...fieldProps}
      aria-invalid={invalid ? true : props["aria-invalid"]}
    />
  )
  if (UNWRAPPED.has(kind)) return input
  return (
    <div className={cn("relative w-full min-w-0", wrapperClassName, room)}>
      {icon && <span aria-hidden className="pointer-events-none absolute inset-y-0 start-0 flex w-8 items-center justify-center text-muted-foreground">{icon}</span>}
      {input}
      {clearable && filled && <ClearButton onClear={clear} className="inset-y-0" />}
      {invalid && <InvalidNote message={invalid} />}
    </div>
  )
}

// A multi-line field with the same × in its top corner.
function Textarea({ className, wrapperClassName, clearable: allowClear = true, ref, ...props }: React.ComponentProps<"textarea"> & FieldOptions) {
  const { filled, invalid, room, fieldProps, clear } = useFieldExtras<HTMLTextAreaElement>({ ...props, ref })
  const clearable = allowClear && !props.disabled && !props.readOnly
  return (
    <div className={cn("relative w-full min-w-0", wrapperClassName, room)}>
      <textarea
        data-slot="textarea"
        // Styled like the one-line fields, so every caller gets the same frame.
        className={cn(FIELD_CLASSES, "block px-3 py-2 text-sm", className, allowClear && "pe-8")}
        {...props}
        {...fieldProps}
        aria-invalid={invalid ? true : props["aria-invalid"]}
      />
      {clearable && filled && <ClearButton onClear={clear} className="top-0 h-8" />}
      {invalid && <InvalidNote message={invalid} />}
    </div>
  )
}

export { Input, Textarea }
