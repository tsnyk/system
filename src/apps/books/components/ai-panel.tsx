'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { listAiModelsAction } from '@/apps/cms/admin/actions/ai'
import type { GeminiModel } from '@/apps/cms/admin/services/ai/gemini'
import { SparklesIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

import { saveBooksAiSettingsAction } from '../actions'
import type { AiCounts, BooksAiSettings, TagScope } from '../ai/settings'
import { requestTags } from '../request'

const books = (count: number) => `${count} ${count === 1 ? 'book' : 'books'}`

export function AiPanel({
  settings,
  counts,
  hasKeys,
}: {
  settings: BooksAiSettings
  counts: AiCounts
  hasKeys: boolean
}) {
  return (
    <>
      <RunCard counts={counts} hasKeys={hasKeys} />
      <SettingsCard settings={settings} hasKeys={hasKeys} />
    </>
  )
}

interface Run {
  total: number
  looked: number
  changed: number
  /** null while it is going on */
  end: string | null
  failed?: boolean
}

function RunCard({ counts, hasKeys }: { counts: AiCounts; hasKeys: boolean }) {
  const router = useRouter()
  const [run, setRun] = useState<Run | null>(null)
  const controller = useRef<AbortController | null>(null)
  const running = run !== null && run.end === null
  useEffect(() => () => controller.current?.abort(), [])

  const start = async (scope: TagScope, total: number) => {
    const current = new AbortController()
    controller.current = current
    const state: Run = { total, looked: 0, changed: 0, end: null }
    setRun({ ...state })
    try {
      let after = 0
      for (;;) {
        const { looked, last, changed } = await requestTags({ scope, after }, current.signal)
        if (last === null) break
        after = last
        state.looked += looked
        state.changed += changed
        setRun({ ...state })
      }
      state.end = `Done. ${books(state.changed)} got new tags.`
    } catch (error) {
      state.failed = !current.signal.aborted
      state.end = state.failed ? (error as Error).message : 'Stopped.'
    }
    setRun({ ...state })
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tag your books</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm">
          {counts.untagged === 0
            ? `All ${books(counts.total)} have been looked at.`
            : `${counts.untagged} of ${books(counts.total)} not looked at yet.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button variant="outline" onClick={() => controller.current?.abort()}>
              <Spinner /> Stop
            </Button>
          ) : (
            <>
              <Button
                disabled={!hasKeys || counts.untagged === 0}
                onClick={() => void start('new', counts.untagged)}
              >
                <SparklesIcon /> Tag new books
              </Button>
              <Button
                variant="outline"
                disabled={!hasKeys || counts.total === 0}
                onClick={() => void start('all', counts.total)}
              >
                Tag all again
              </Button>
            </>
          )}
        </div>
        {!hasKeys && (
          <p className="text-sm text-muted-foreground">Add a Gemini API key below first.</p>
        )}
        {run && (
          <div className="grid gap-2">
            <Progress
              aria-label="Books looked at"
              value={Math.min(100, (run.looked / Math.max(1, run.total)) * 100)}
            />
            <p
              role={run.failed ? 'alert' : 'status'}
              className={run.failed ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
            >
              {run.end ?? `${run.looked} of ${books(run.total)}`}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SettingsCard({ settings, hasKeys }: { settings: BooksAiSettings; hasKeys: boolean }) {
  const [values, setValues] = useState(settings)
  const [models, setModels] = useState<GeminiModel[]>([])

  useEffect(() => {
    if (!hasKeys) return
    let live = true
    listAiModelsAction()
      .then((result) => {
        if (live && result.ok) setModels(result.data)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [hasKeys])

  const change = async (patch: Partial<BooksAiSettings>) => {
    const next = { ...values, ...patch }
    setValues(next)
    const result = await saveBooksAiSettingsAction(next).catch(() => null)
    if (result?.ok) return
    setValues(values)
    toast.error(result?.error ?? 'Could not reach the server. Try again.')
  }

  const names = new Map(models.map(({ id, displayName }) => [id, displayName]))
  const choices = [...new Set([values.model, ...names.keys()])].map((id) => ({
    value: id,
    label: names.get(id) ?? id,
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        <Field orientation="horizontal">
          <FieldLabel htmlFor="ai-auto">Tag new books after adding them</FieldLabel>
          <Switch
            id="ai-auto"
            checked={values.autoTag}
            onCheckedChange={(autoTag) => void change({ autoTag })}
          />
        </Field>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="ai-new">Create tags that do not exist yet</FieldLabel>
          <Switch
            id="ai-new"
            checked={values.allowNewTags}
            onCheckedChange={(allowNewTags) => void change({ allowNewTags })}
          />
        </Field>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="ai-titles">Clean up looked-up titles</FieldLabel>
          <Switch
            id="ai-titles"
            checked={values.cleanTitles}
            onCheckedChange={(cleanTitles) => void change({ cleanTitles })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="ai-model">Model</FieldLabel>
          <Select
            items={choices}
            value={values.model}
            onValueChange={(model) => model && void change({ model })}
          >
            <SelectTrigger id="ai-model" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {choices.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </CardContent>
    </Card>
  )
}
