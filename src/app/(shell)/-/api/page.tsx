import type { Metadata } from 'next'

import { APPS } from '@/apps/registry'
import { requireSession } from '@/auth/session'
import { CopyButton } from '@/components/copy-button'
import { DetailLayout, PageContainer, PageHeader } from '@/components/shell/page'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getEnv } from '@/lib/env'
import { ApiKeys } from '@/system/components/api-keys'
import { listApiKeys } from '@/system/api-key-list'

export const metadata: Metadata = { title: 'API' }

export default async function ApiPage() {
  await requireSession()
  const base = getEnv().PUBLIC_SERVER_URL
  const apis = APPS.flatMap(({ name, api }) => (api ? [{ name, url: `${base}${api}` }] : []))
  const example = `curl -H "Authorization: Bearer YOUR_KEY" ${apis[0].url}/posts`

  return (
    <PageContainer>
      <PageHeader title="API" />
      <DetailLayout
        aside={
          <Card>
            <CardHeader>
              <CardTitle>Addresses</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="-my-3 divide-y">
                {apis.map(({ name, url }) => (
                  <li key={url} className="flex items-center gap-3 py-3">
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span className="font-medium">{name}</span>
                      <code className="text-xs wrap-anywhere text-muted-foreground">{url}</code>
                    </span>
                    <CopyButton value={url} label={`Copy the ${name} address`} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        }
      >
        <ApiKeys groups={listApiKeys()} />
        <Card>
          <CardHeader>
            <CardTitle>Example</CardTitle>
          </CardHeader>
          <CardContent className="flex items-start gap-3">
            <code className="min-w-0 flex-1 rounded-xl bg-muted p-3 font-mono text-xs leading-5 wrap-anywhere">
              {example}
            </code>
            <CopyButton value={example} label="Copy the example" />
          </CardContent>
        </Card>
      </DetailLayout>
    </PageContainer>
  )
}
