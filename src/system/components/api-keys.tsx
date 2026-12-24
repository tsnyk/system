'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import type { ApiKeyScope } from '@/lib/api/keys'

import { revealApiKeyAction } from '../api-key-actions'
import type { ApiKeyGroup } from '../api-key-list'

export function ApiKeys({ groups }: { groups: ApiKeyGroup[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Keys</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="-my-3 divide-y">
          {groups.map(({ scope, label, variable, count }) => (
            <li key={scope} className="grid gap-2 py-3">
              <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">{label}</span>
                <code className="text-xs text-muted-foreground">{variable}</code>
              </span>
              {count === 0 && <span className="text-sm text-muted-foreground">Not set</span>}
              {Array.from({ length: count }, (_, index) => (
                <ApiKey
                  key={index}
                  scope={scope}
                  index={index}
                  name={count > 1 ? `${label} ${index + 1}` : label}
                />
              ))}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function ApiKey({ scope, index, name }: { scope: ApiKeyScope; index: number; name: string }) {
  const [key, setKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const show = async () => {
    setLoading(true)
    try {
      const result = await revealApiKeyAction(scope, index)
      if (result.ok) setKey(result.key)
      else toast.error(result.error)
    } catch {
      toast.error('Could not reach the server. Please try again.')
    }
    setLoading(false)
  }

  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2 text-xs wrap-anywhere">
        {key ?? '••••••••••••••••'}
      </code>
      {key && <CopyButton value={key} label={`Copy the key: ${name}`} />}
      <Button
        type="button"
        variant="outline"
        aria-label={`${key ? 'Hide' : 'Show'} the key: ${name}`}
        disabled={loading}
        onClick={key ? () => setKey(null) : show}
      >
        {loading && <Spinner />}
        {key ? 'Hide' : 'Show'}
      </Button>
    </div>
  )
}
