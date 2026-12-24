'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { DatabaseIcon, DownloadIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'

import { deleteBackupAction, runTaskAction } from '../../actions/admin'
import type { Backup } from '../../server/admin'
import { formatBytes } from '../../format'
import { IMMICH_PATH } from '../../href'
import { Confirm } from '../confirm'
import { Row, Rows } from '../panel'
import { useAct } from '../use-act'

/** A large database takes a while; Immich does not say when it is done. */
const REFRESH_AFTER = [5_000, 20_000, 60_000]

export function MakeBackup() {
  const [pending, act] = useAct()
  const router = useRouter()
  return (
    <Button
      disabled={pending}
      onClick={() =>
        act(
          () => runTaskAction('backup-database'),
          'Backup started. It appears here when it is done.',
          () => REFRESH_AFTER.forEach((ms) => setTimeout(() => router.refresh(), ms)),
        )
      }
    >
      <DatabaseIcon /> Back up now
    </Button>
  )
}

export function BackupList({ backups }: { backups: Backup[] }) {
  const [asking, setAsking] = useState<string | null>(null)
  const [pending, act] = useAct()
  return (
    <>
      <Rows>
        {backups.map(({ filename, filesize }) => (
          <Row
            key={filename}
            title={<span className="font-mono text-sm break-all">{filename}</span>}
            meta={formatBytes(filesize)}
            actions={
              <>
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<a href={`${IMMICH_PATH}/media/backup/${filename}`} download />}
                >
                  <DownloadIcon /> Download
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${filename}`}
                  disabled={pending}
                  onClick={() => setAsking(filename)}
                >
                  <Trash2Icon />
                </Button>
              </>
            }
          />
        ))}
      </Rows>
      <Confirm
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title="Delete this backup?"
        description={`${asking} is removed from the disk of Immich. The database itself is not touched.`}
        action="Delete backup"
        onConfirm={() => asking && act(() => deleteBackupAction(asking), 'Backup deleted')}
      />
    </>
  )
}
