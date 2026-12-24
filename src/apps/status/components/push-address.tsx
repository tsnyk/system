import { CopyButton } from '@/components/copy-button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

/** The address that a push monitor waits for, and how to call it. */
export function PushAddress({ url, intervalSec }: { url: string; intervalSec: number }) {
  const example = `curl -fsS -m 10 "${url}" > /dev/null`
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Address to call</h2>
        </CardTitle>
        <CardDescription>
          Call it at least every {intervalSec} seconds, for example at the end of a backup. Whoever
          knows it can report this monitor as up, so keep it secret.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Copyable label="Address" value={url} />
        <Copyable label="In a script or cron job" value={example} />
      </CardContent>
    </Card>
  )
}

function Copyable({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1.5">
      <p className="type-caption text-muted-foreground">{label}</p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={value}
          aria-label={label}
          className="min-w-0 flex-1 font-mono text-xs"
        />
        <CopyButton value={value} label={`Copy: ${label}`} />
      </div>
    </div>
  )
}
