'use client'

import { KeyRoundIcon, PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon, XIcon } from '@/components/icons'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  deleteAiKeyAction,
  listAiModelsAction,
  saveAiKeyAction,
  saveAiSettingsAction,
} from '@/apps/cms/admin/actions/ai'
import type { GeminiModel } from '@/apps/cms/admin/services/ai/gemini'
import type { AiKeySummary } from '@/apps/cms/admin/services/ai/keys'
import type { AiSettingsValues } from '@/apps/cms/admin/services/ai/settings'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

import { ConfirmDialog } from './confirm-dialog'

const DEFAULT_MODEL = 'gemini-4-hydrogen'

function KeyDialog({
  open,
  onOpenChange,
  aiKey,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  aiKey: AiKeySummary | null
  onSaved: () => void
}) {
  const [name, setName] = useState(aiKey?.name ?? '')
  const [key, setKey] = useState('')
  const [enabled, setEnabled] = useState(aiKey?.enabled ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)


  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const result = await saveAiKeyAction(aiKey?.id ?? null, { name, key, enabled })
    setSaving(false)
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {})
      if (!result.fieldErrors) toast.error(result.error)
      return
    }
    toast.success(aiKey ? 'Key updated' : 'Key added')
    onSaved()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{aiKey ? `Edit ${aiKey.name}` : 'Add Gemini API key'}</DialogTitle>
            <DialogDescription>
              Create one in Google AI Studio. Keys are stored encrypted and never shown again.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="ai-key-name">Name</FieldLabel>
              <Input id="ai-key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Personal" />
              <FieldError errors={[errors.name ? { message: errors.name } : undefined]} />
            </Field>
            <Field data-invalid={Boolean(errors.key) || undefined}>
              <FieldLabel htmlFor="ai-key-key">API key</FieldLabel>
              <Input
                id="ai-key-key"
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={aiKey ? `Leave empty to keep ••••${aiKey.hint}` : 'AIza…'}
              />
              <FieldError errors={[errors.key ? { message: errors.key } : undefined]} />
            </Field>
            <Field orientation="horizontal">
              <Switch id="ai-key-enabled" checked={enabled} onCheckedChange={setEnabled} />
              <FieldLabel htmlFor="ai-key-enabled">Use this key</FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />} Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function KeysCard({ keys, maxKeys }: { keys: AiKeySummary[]; maxKeys: number }) {
  const router = useRouter()
  const [editing, setEditing] = useState<AiKeySummary | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState<AiKeySummary | null>(null)

  const open = (key: AiKeySummary | null) => {
    setEditing(key)
    setDialogOpen(true)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Gemini API keys</CardTitle>
        <CardDescription>
          Tried in order. When a key is rate limited or rejected, the next one is used.
        </CardDescription>
        <CardAction>
          <Button size="sm" disabled={keys.length >= maxKeys} onClick={() => open(null)}>
            <PlusIcon /> Add key
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {keys.length === 0 && <p className="animate-pop text-sm text-muted-foreground">No keys yet. Add one to start translating.</p>}
        <AnimatePresence>
          {keys.map((key, index) => (
            <motion.div
              key={key.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { delay: index * 0.035 } }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.25 }}
              className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
              <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {key.name}
                  <span className="font-mono text-xs text-muted-foreground">••••{key.hint}</span>
                  {!key.enabled && (
                    <Badge variant="secondary" size="sm" className="animate-pop">
                      Off
                    </Badge>
                  )}
                </p>
                <p
                  key={key.lastError ?? key.lastUsedAt ?? 'unused'}
                  className="animate-pop truncate text-xs text-muted-foreground"
                >
                  {key.lastError ? (
                    <span className="text-destructive">{key.lastError}</span>
                  ) : key.lastUsedAt ? (
                    <>
                      Last used <LocalTime value={key.lastUsedAt} relative />
                    </>
                  ) : (
                    'Not used yet'
                  )}
                </p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Edit key" onClick={() => open(key)}>
                <PencilIcon />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Delete key" onClick={() => setDeleting(key)}>
                <Trash2Icon />
              </Button>
            </motion.div>
          ))}
        </AnimatePresence>
      </CardContent>
      <KeyDialog
        key={`${dialogOpen}-${editing?.id ?? 'new'}`}
        open={dialogOpen} onOpenChange={setDialogOpen} aiKey={editing} onSaved={() => router.refresh()} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'key'}?`}
        description="The key is removed from the CMS. It stays valid in Google AI Studio."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const result = await deleteAiKeyAction(deleting.id)
          if (!result.ok) {
            toast.error(result.error)
            return false
          }
          toast.success('Key deleted')
          router.refresh()
        }}
      />
    </Card>
  )
}

function SettingsCard({ settings, hasKeys }: { settings: AiSettingsValues; hasKeys: boolean }) {
  const router = useRouter()
  const [model, setModel] = useState(settings.model)
  const [sourceLocale, setSourceLocale] = useState(settings.sourceLocale)
  const [locales, setLocales] = useState(settings.locales)
  const [draft, setDraft] = useState('')
  const [models, setModels] = useState<GeminiModel[] | null>(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const loadModels = async () => {
    setLoadingModels(true)
    const result = await listAiModelsAction()
    setLoadingModels(false)
    if (result.ok) setModels(result.data)
    else toast.error(result.error)
  }

  useEffect(() => {
    if (!hasKeys) return
    let live = true
    void listAiModelsAction().then((result) => {
      if (live && result.ok) setModels(result.data)
    })
    return () => {
      live = false
    }
  }, [hasKeys])

  const options = [...new Set([DEFAULT_MODEL, model, ...(models ?? []).map((m) => m.id)])]
  const label = (id: string) => models?.find((m) => m.id === id)?.displayName ?? id

  const addLocale = () => {
    const code = draft.trim()
    if (!code) return
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(code)) {
      setErrors({ locales: 'Use a language code like "de" or "pt-BR"' })
      return
    }
    setErrors({})
    if (code !== sourceLocale && !locales.includes(code)) setLocales([...locales, code])
    setDraft('')
  }

  const save = async () => {
    setSaving(true)
    const result = await saveAiSettingsAction({ model, sourceLocale, locales })
    setSaving(false)
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {})
      if (!result.fieldErrors) toast.error(result.error)
      return
    }
    setErrors({})
    setLocales(result.data.locales)
    toast.success('AI settings saved')
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Translation</CardTitle>
        <CardDescription>Which model translates, and into which languages.</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.model) || undefined}>
            <FieldLabel>Model</FieldLabel>
            <div className="flex gap-2">
              <Select items={options.map((id) => ({ value: id, label: label(id) }))} value={model} onValueChange={(v) => setModel(String(v))}>
                <SelectTrigger className="flex-1" aria-label="Model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((id) => (
                    <SelectItem key={id} value={id}>
                      {label(id)}
                      {id === DEFAULT_MODEL && <span className="text-xs text-muted-foreground">default</span>}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                aria-label="Reload models"
                disabled={!hasKeys || loadingModels}
                onClick={() => loadModels()}
              >
                {loadingModels ? <Spinner /> : <RefreshCwIcon />}
              </Button>
            </div>
            <FieldDescription>
              {hasKeys ? 'Models your key can use.' : 'Add a key to load the list of models.'}
            </FieldDescription>
            <FieldError errors={[errors.model ? { message: errors.model } : undefined]} />
          </Field>
          <Field data-invalid={Boolean(errors.sourceLocale) || undefined}>
            <FieldLabel htmlFor="ai-source">Posts are written in</FieldLabel>
            <Input id="ai-source" className="w-32" value={sourceLocale} onChange={(e) => setSourceLocale(e.target.value)} />
            <FieldError errors={[errors.sourceLocale ? { message: errors.sourceLocale } : undefined]} />
          </Field>
          <Field data-invalid={Boolean(errors.locales) || undefined}>
            <FieldLabel htmlFor="ai-locale">Translate into</FieldLabel>
            <div className="flex flex-wrap gap-1.5">
              <AnimatePresence initial={false} mode="popLayout">
                {locales.map((code) => (
                  <motion.span
                    key={code}
                    layout
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    transition={{ duration: 0.2 }}
                    className="inline-flex"
                  >
                    <Badge variant="secondary" className="gap-1">
                      {code}
                      <button type="button" aria-label={`Remove ${code}`} onClick={() => setLocales(locales.filter((l) => l !== code))}>
                        <XIcon className="size-3" />
                      </button>
                    </Badge>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
            <div className="flex gap-2">
              <Input
                id="ai-locale"
                className="w-40"
                placeholder="de, ja, pt-BR…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addLocale()
                  }
                }}
              />
              <Button variant="outline" onClick={addLocale}>
                <PlusIcon /> Add
              </Button>
            </div>
            <FieldError errors={[errors.locales ? { message: errors.locales } : undefined]} />
          </Field>
          <div>
            <Button onClick={save} disabled={saving}>
              {saving && <Spinner />} Save
            </Button>
          </div>
        </FieldGroup>
      </CardContent>
    </Card>
  )
}

export function AiSettingsPanel({
  keys,
  settings,
  maxKeys,
}: {
  keys: AiKeySummary[]
  settings: AiSettingsValues
  maxKeys: number
}) {
  return (
    <div className="flex flex-col gap-4 stagger *:animate-item">
      <KeysCard keys={keys} maxKeys={maxKeys} />
      <SettingsCard settings={settings} hasKeys={keys.some((k) => k.enabled)} />
    </div>
  )
}
