'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { PencilIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { renameReceiverAction } from '../actions'
import { receiverHref } from '../href'
import { attempt } from './attempt'
import { EditDialog } from './edit-dialog'

export function RenameReceiver({ id, name }: { id: string; name: string | null }) {
  const router = useRouter()
  const [draft, setDraft] = useState(name ?? '')
  return (
    <EditDialog
      title="Rename receiver"
      onOpen={() => setDraft(name ?? '')}
      onSave={async () => {
        const result = await attempt(renameReceiverAction(id, draft))
        if (!result.ok) return result.error
        const next = draft.trim().normalize('NFC').toLowerCase()
        router.replace(receiverHref(`to:${next}`))
        return null
      }}
      trigger={(open) => (
        <Button variant="outline" onClick={open}>
          <PencilIcon /> Rename
        </Button>
      )}
    >
      <div className="grid gap-2">
        <Label htmlFor="receiver-name">Name</Label>
        <Input
          id="receiver-name"
          value={draft}
          aria-describedby="receiver-hint"
          onChange={(event) => setDraft(event.target.value)}
        />
        <p id="receiver-hint" className="text-xs text-muted-foreground">
          The name of another receiver puts both together. New slips follow.
        </p>
      </div>
    </EditDialog>
  )
}
