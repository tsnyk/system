import { BrandIcon } from './brand-icon'

/** Icon, name and the text below it, as set on the CMS Customization page. */
export function CmsBrand({
  name,
  tagline,
  iconUrl,
}: {
  name: string
  tagline: string
  iconUrl?: string | null
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BrandIcon src={iconUrl} className="size-10" />
      <div className="grid min-w-0 text-sm leading-tight">
        <p className="truncate font-semibold">{name}</p>
        {tagline.trim() && <p className="truncate text-xs text-muted-foreground">{tagline}</p>}
      </div>
    </div>
  )
}
