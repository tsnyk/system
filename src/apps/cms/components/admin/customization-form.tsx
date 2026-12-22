'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { ImagePlusIcon, RotateCcwIcon } from '@/components/icons'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { updateBrandingAction } from '@/apps/cms/admin/actions/branding'
import { brandingFormSchema, type BrandingFormValues } from '@/apps/cms/admin/schemas'
import type { BrandingData } from '@/apps/cms/admin/services/branding'
import type { MediaSummary } from '@/apps/cms/admin/services/media'
import { BrandIcon } from '@/apps/cms/components/brand-icon'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

import { MediaPickerDialog } from './media-picker-dialog'

function toValues(branding: BrandingData): BrandingFormValues {
  return {
    name: branding.name,
    tagline: branding.tagline,
    icon: branding.icon?.id ?? null,
    favicon: branding.favicon?.id ?? null,
  }
}

/** Square image picker: preview tile plus choose / reset buttons. */
function IconPicker({
  media,
  onChange,
  label,
  fallback,
}: {
  media: MediaSummary | null
  onChange: (media: MediaSummary | null) => void
  label: string
  fallback: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-3">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={media?.id ?? 'default'}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={{ type: 'spring', stiffness: 400, damping: 25 }}
          className="flex size-14 items-center justify-center rounded-xl bg-muted ring-1 ring-foreground/10"
        >
          {media?.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- same-origin Payload file route
            <img
              src={media.thumbnailUrl ?? media.url}
              alt=""
              className="size-10 rounded-lg object-cover"
            />
          ) : (
            fallback
          )}
        </motion.div>
      </AnimatePresence>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <ImagePlusIcon /> {media ? 'Replace' : 'Choose'}
        </Button>
        {media && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="animate-pop"
            onClick={() => onChange(null)}
          >
            <RotateCcwIcon /> Use default
          </Button>
        )}
      </div>
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        title={`Choose ${label}`}
        onSelect={(picked) => onChange(picked)}
      />
    </div>
  )
}

export function CustomizationForm({ initial }: { initial: BrandingData }) {
  const router = useRouter()
  const [icon, setIcon] = useState(initial.icon)
  const [favicon, setFavicon] = useState(initial.favicon)
  const form = useForm<BrandingFormValues>({
    resolver: zodResolver(brandingFormSchema),
    defaultValues: toValues(initial),
  })
  const { register, handleSubmit, control, reset, setError, formState } = form
  const { errors, isSubmitting, isDirty } = formState
  const [name, tagline] = useWatch({ control, name: ['name', 'tagline'] })

  const submit = handleSubmit(async (values) => {
    const result = await updateBrandingAction(values)
    if (!result.ok) {
      for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
        setError(path as keyof BrandingFormValues, { type: 'server', message })
      }
      if (!result.fieldErrors) toast.error(result.error)
      return
    }
    reset(toValues(result.data))
    setIcon(result.data.icon)
    setFavicon(result.data.favicon)
    toast.success('Customization saved')
    router.refresh()
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 stagger *:animate-item">
      <Card>
        <CardHeader>
          <CardTitle>Sidebar</CardTitle>
          <CardDescription>
            The icon, name and line of text at the top of the sidebar.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {/* Live preview */}
          <div className="flex items-center gap-2 rounded-xl bg-sidebar p-3 ring-1 ring-foreground/10">
            <span key={icon?.id ?? 'default'} className="flex shrink-0 animate-pop">
              <BrandIcon src={icon?.thumbnailUrl ?? icon?.url} />
            </span>
            <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
              <motion.span layout className="truncate font-semibold">
                {name?.trim() || 'Untitled'}
              </motion.span>
              <AnimatePresence initial={false}>
                {tagline?.trim() && (
                  <motion.span
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="truncate text-xs text-muted-foreground"
                  >
                    {tagline}
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </div>

          <FieldGroup>
            <Field>
              <FieldLabel>Icon</FieldLabel>
              <Controller
                control={control}
                name="icon"
                render={({ field }) => (
                  <IconPicker
                    label="icon"
                    media={icon}
                    fallback={<BrandIcon />}
                    onChange={(picked) => {
                      setIcon(picked)
                      field.onChange(picked?.id ?? null)
                    }}
                  />
                )}
              />
              <FieldDescription>A square image looks best. It is shown at 32×32.</FieldDescription>
            </Field>
            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="branding-name">Name</FieldLabel>
              <Input
                id="branding-name"
                aria-invalid={Boolean(errors.name) || undefined}
                {...register('name')}
              />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={Boolean(errors.tagline) || undefined}>
              <FieldLabel htmlFor="branding-tagline">Text below the name</FieldLabel>
              <Input id="branding-tagline" placeholder="Optional" {...register('tagline')} />
              <FieldError errors={[errors.tagline]} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Favicon</CardTitle>
          <CardDescription>The icon shown in the browser tab.</CardDescription>
        </CardHeader>
        <CardContent>
          <Controller
            control={control}
            name="favicon"
            render={({ field }) => (
              <IconPicker
                label="favicon"
                media={favicon}
                fallback={
                  // eslint-disable-next-line @next/next/no-img-element -- static default favicon
                  <img src="/favicon.svg" alt="" className="size-8" />
                }
                onChange={(picked) => {
                  setFavicon(picked)
                  field.onChange(picked?.id ?? null)
                }}
              />
            )}
          />
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={!isDirty || isSubmitting}
          onClick={() => {
            reset(toValues(initial))
            setIcon(initial.icon)
            setFavicon(initial.favicon)
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting && <Spinner />}
          Save changes
        </Button>
      </div>
    </form>
  )
}
