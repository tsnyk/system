'use client'

import { languageName } from '@/apps/cms/lib/locales'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export interface LanguageSwitcherProps {
  /** Every language of the post, the source language first. */
  locales: string[]
  value: string
  onChange: (locale: string) => void
  /** Languages with unsaved edits. */
  dirty: Record<string, boolean>
  /** A new post has no translations until its first save. */
  sourceOnly?: boolean
}

export function LanguageSwitcher({
  locales,
  value,
  onChange,
  dirty,
  sourceOnly = false,
}: LanguageSwitcherProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <ToggleGroup
        aria-label="Language"
        variant="outline"
        className="flex-wrap"
        value={[value]}
        onValueChange={(next) => {
          // Pressing the current language again would leave none selected.
          const locale = next[0]
          if (typeof locale === 'string') onChange(locale)
        }}
      >
        {locales.map((locale, index) => (
          <ToggleGroupItem
            key={locale}
            value={locale}
            disabled={sourceOnly && index > 0}
            aria-label={`${languageName(locale)}${dirty[locale] ? ' (unsaved changes)' : ''}`}
            title={languageName(locale)}
          >
            {locale.toUpperCase()}
            {dirty[locale] && <span className="size-1.5 animate-pop rounded-full bg-warning" />}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-sm text-muted-foreground">
        {sourceOnly ? 'Save the draft to add other languages.' : languageName(value)}
      </p>
    </div>
  )
}
