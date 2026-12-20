'use server'

import { revalidatePath } from 'next/cache'

import { adminAction, type ActionResult } from '@/admin/result'
import { idSchema } from '@/admin/schemas'
import { backupToRemote, testGitRemote, type BackupResult } from '@/admin/services/git/backup'
import { deleteGitRemote, saveGitRemote, type GitRemoteSummary } from '@/admin/services/git/remotes'

export async function saveGitRemoteAction(
  id: number | null,
  values: unknown,
): Promise<ActionResult<GitRemoteSummary>> {
  return adminAction(async (ctx) => {
    const remote = await saveGitRemote(ctx, id === null ? null : idSchema.parse(id), values)
    revalidatePath('/admin/git')
    return remote
  })
}

export async function deleteGitRemoteAction(id: number): Promise<ActionResult> {
  return adminAction(async (ctx) => {
    await deleteGitRemote(ctx, idSchema.parse(id))
    revalidatePath('/admin/git')
    return undefined
  })
}

export async function testGitRemoteAction(id: number): Promise<ActionResult<string>> {
  return adminAction((ctx) => testGitRemote(ctx, idSchema.parse(id)))
}

export async function backupGitRemoteAction(id: number): Promise<ActionResult<BackupResult>> {
  return adminAction(async (ctx) => {
    const result = await backupToRemote(ctx, idSchema.parse(id))
    revalidatePath('/admin/git')
    return result
  })
}
