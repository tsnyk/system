'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { CheckIcon, PencilIcon, RotateCcwIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { saveDiskTextAction, saveStoredTextAction } from '../actions'

const frame = 'overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10'
const text = 'font-mono text-xs leading-5'

/**
 * A text file's preview that turns into an editor. "Edit" switches to a plain text area with line
 * numbers; Tab indents, Ctrl/⌘+S saves. Saving names the version it started from, so a file that
 * changed meanwhile is not overwritten. Leaving with unsaved changes asks first.
 */
export function TextEditor({
  source,
  path,
  initial,
  version: startVersion,
  editable,
}: {
  source: 'stored' | 'disk'
  path: string
  initial: string
  version: string
  editable: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(initial)
  const [value, setValue] = useState(initial)
  const [version, setVersion] = useState(startVersion)
  const [pending, startTransition] = useTransition()
  const area = useRef<HTMLTextAreaElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const dirty = value !== saved

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const save = () => {
    if (!dirty || pending) return
    const content = value
    startTransition(async () => {
      const action = source === 'disk' ? saveDiskTextAction : saveStoredTextAction
      const result = await action({ path, content, version })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setVersion(result.data.version)
      setSaved(content)
      toast.success('Saved')
      router.refresh()
    })
  }

  const lines = (editing ? value : saved).split('\n').length

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      save()
      return
    }
    if (event.key === 'Tab' && !event.shiftKey && !event.altKey) {
      // Indents instead of leaving the editor. Esc then Tab still moves focus on.
      event.preventDefault()
      const el = event.currentTarget
      const { selectionStart: start, selectionEnd: end } = el
      const next = `${value.slice(0, start)}  ${value.slice(end)}`
      setValue(next)
      requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2))
    }
    if (event.key === 'Escape') event.currentTarget.blur()
  }

  if (!editing) {
    return (
      <div className={frame}>
        <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
          <span className="type-caption text-muted-foreground">
            {lines.toLocaleString('en')} {lines === 1 ? 'line' : 'lines'}
          </span>
          {editable && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditing(true)
                requestAnimationFrame(() => area.current?.focus())
              }}
            >
              <PencilIcon /> Edit
            </Button>
          )}
        </div>
        <pre
          className={cn(text, 'max-h-[75dvh] overflow-auto p-5 break-words whitespace-pre-wrap')}
        >
          {saved}
        </pre>
      </div>
    )
  }

  return (
    <div className={cn(frame, 'animate-pop')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <span className="type-caption text-muted-foreground" aria-live="polite">
          {pending ? 'Saving…' : dirty ? 'Unsaved changes' : 'All changes saved'}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (dirty && !window.confirm('Throw away your changes?')) return
              setValue(saved)
              setEditing(false)
            }}
          >
            {dirty ? (
              <>
                <RotateCcwIcon /> Discard
              </>
            ) : (
              'Done'
            )}
          </Button>
          <Button size="sm" disabled={!dirty || pending} onClick={save}>
            <CheckIcon /> Save
          </Button>
        </div>
      </div>
      <div className="relative flex h-[70dvh] min-h-64">
        <div
          ref={gutter}
          aria-hidden="true"
          className={cn(
            text,
            'w-12 shrink-0 overflow-hidden border-r bg-muted/40 py-4 pr-3 text-right text-muted-foreground select-none',
          )}
        >
          {Array.from({ length: lines }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <textarea
          ref={area}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          onScroll={(event) => {
            if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
          aria-label="File contents"
          className={cn(
            text,
            'min-w-0 flex-1 resize-none overflow-auto bg-transparent px-4 py-4 whitespace-pre outline-none',
            'focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset',
          )}
        />
      </div>
    </div>
  )
}
