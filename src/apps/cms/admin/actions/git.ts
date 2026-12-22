'use server'

import { revalidatePath } from 'next/cache'

import { adminAction, type ActionResult } from '@/apps/cms/admin/result'
import { idSchema } from '@/apps/cms/admin/schemas'
import { backupToRemote, testGitRemote, type BackupResult } from '@/apps/cms/admin/services/git/backup'
import type { RestoreSummary } from '@/apps/cms/admin/services/git/import'
import { deleteGitRemote, saveGitRemote, type GitRemoteSummary } from '@/apps/cms/admin/services/git/remotes'
import {
  listBackupCommits,
  restoreFromRemote,
  type BackupCommit,
} from '@/apps/cms/admin/services/git/restore'
import { z } from 'zod'

const oidSchema = z.string().regex(/^[0-9a-f]{40}$/, 'Not a commit id')

export async function saveGitRemoteAction(
  id: number | null,
  values: unknown,
): Promise<ActionResult<GitRemoteSummary>> {
  return adminAction(async (ctx) => {
    const remote = await saveGitRemote(ctx, id === null ? null : idSchema.parse(id), values)
    revalidatePath('/-/cms/git')
    return remote
  })
}

export async function deleteGitRemoteAction(id: number): Promise<ActionResult> {
  return adminAction(async (ctx) => {
    await deleteGitRemote(ctx, idSchema.parse(id))
    revalidatePath('/-/cms/git')
    return undefined
  })
}

export async function testGitRemoteAction(id: number): Promise<ActionResult<string>> {
  return adminAction((ctx) => testGitRemote(ctx.payload, idSchema.parse(id)))
}

export async function backupGitRemoteAction(id: number): Promise<ActionResult<BackupResult>> {
  return adminAction(async (ctx) => {
    const result = await backupToRemote(ctx.payload, idSchema.parse(id), {
      actor: { name: ctx.user.name, email: ctx.user.email },
    })
    revalidatePath('/-/cms/git')
    return result
  })
}

export async function listBackupCommitsAction(id: number): Promise<ActionResult<BackupCommit[]>> {
  return adminAction((ctx) => listBackupCommits(ctx.payload, idSchema.parse(id)))
}

export async function restoreBackupAction(
  id: number,
  oid: string,
): Promise<ActionResult<RestoreSummary>> {
  return adminAction(async (ctx) => {
    const summary = await restoreFromRemote(ctx.payload, idSchema.parse(id), oidSchema.parse(oid))
    revalidatePath('/', 'layout')
    return summary
  })
}
