import fs from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import git from 'isomorphic-git'
import http from 'isomorphic-git/http/node'

import type { AdminContext } from '@/admin/context'
import { UserFacingError } from '@/admin/result'
import { decryptSecret } from '@/lib/secret-box'

import { exportContent, MANAGED_PATHS } from './export'
import { getRemoteWithSecret } from './remotes'

export interface BackupResult {
  status: 'success' | 'unchanged'
  commit: string | null
  message: string
}

/** Working copies live outside the media volume; they are re-cloned on every run. */
function workRoot() {
  return process.env.GIT_BACKUP_DIR || path.join(os.tmpdir(), 'cms-git-backup')
}

const running = new Set<number>()

type Remote = Awaited<ReturnType<typeof getRemoteWithSecret>>

function authFor(remote: Remote) {
  const token = remote.tokenEncrypted ? decryptSecret(remote.tokenEncrypted) : ''
  if (!token && !remote.username) return undefined
  // GitHub/GitLab/Gitea accept any username with a token as the password.
  return () => ({ username: remote.username || 'git', password: token })
}

function httpStatus(error: unknown): number | null {
  const data = (error as { data?: { statusCode?: number } })?.data
  return typeof data?.statusCode === 'number' ? data.statusCode : null
}

/** Turn isomorphic-git errors into something the admin can act on, without leaking credentials. */
export function describeGitError(error: unknown): string {
  const status = httpStatus(error)
  if (status === 401 || status === 403)
    return 'Authentication failed: check the username and token.'
  if (status === 404) return 'Repository not found (or the token cannot see it).'
  const code = (error as { code?: string })?.code
  if (code === 'PushRejectedError')
    return 'Push rejected by the remote (branch protection or non-fast-forward).'
  if (code === 'ENOTFOUND' || code === 'ECONNREFUSED') return 'Could not reach the remote host.'
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/https?:\/\/[^@\s]+@/g, 'https://***@').slice(0, 300)
}

export async function testGitRemote(ctx: AdminContext, id: number): Promise<string> {
  const remote = await getRemoteWithSecret(ctx, id)
  try {
    const refs = await git.listServerRefs({
      http,
      url: remote.url,
      onAuth: authFor(remote),
      forPush: true,
      prefix: `refs/heads/${remote.branch}`,
    })
    return refs.some((ref) => ref.ref === `refs/heads/${remote.branch}`)
      ? `Connected. Branch "${remote.branch}" exists.`
      : `Connected. Branch "${remote.branch}" will be created on first backup.`
  } catch (error) {
    throw new UserFacingError(describeGitError(error))
  }
}

/** True if `branch` exists on the remote. Auth and network errors propagate. */
async function remoteHasBranch(remote: Remote, onAuth: ReturnType<typeof authFor>) {
  const ref = `refs/heads/${remote.branch}`
  const refs = await git.listServerRefs({ http, url: remote.url, onAuth, prefix: ref })
  return refs.some((item) => item.ref === ref)
}

/**
 * A working copy on `branch`: the remote's latest commit if the branch exists,
 * otherwise a fresh repository whose first commit creates it. Fetching the one
 * branch (rather than cloning) does not depend on the remote's default HEAD.
 */
async function prepareRepo(dir: string, remote: Remote, onAuth: ReturnType<typeof authFor>) {
  const exists = await remoteHasBranch(remote, onAuth)
  await git.init({ fs, dir, defaultBranch: remote.branch })
  await git.addRemote({ fs, dir, remote: 'origin', url: remote.url })
  if (!exists) return
  const { fetchHead } = await git.fetch({
    fs,
    http,
    dir,
    remote: 'origin',
    ref: remote.branch,
    singleBranch: true,
    depth: 1,
    tags: false,
    onAuth,
  })
  if (!fetchHead) throw new Error(`Could not fetch branch ${remote.branch}`)
  await git.writeRef({ fs, dir, ref: `refs/heads/${remote.branch}`, value: fetchHead, force: true })
  await git.checkout({ fs, dir, ref: remote.branch, force: true })
}

async function runBackup(ctx: AdminContext, remote: Remote): Promise<BackupResult> {
  const onAuth = authFor(remote)
  const dir = path.join(workRoot(), String(remote.id))
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  try {
    await prepareRepo(dir, remote, onAuth)

    for (const managed of MANAGED_PATHS)
      await rm(path.join(dir, managed), { recursive: true, force: true })
    const counts = await exportContent(ctx, dir, {
      includePosts: remote.includePosts ?? true,
      includePages: remote.includePages ?? true,
      includeTaxonomies: remote.includeTaxonomies ?? true,
      includeMedia: remote.includeMedia ?? false,
      includeSettings: remote.includeSettings ?? true,
    })

    const matrix = await git.statusMatrix({ fs, dir })
    let changed = 0
    for (const [filepath, head, workdir, stage] of matrix) {
      if (workdir === 0) {
        await git.remove({ fs, dir, filepath })
        changed++
      } else if (head !== workdir || workdir !== stage) {
        await git.add({ fs, dir, filepath })
        if (head !== workdir) changed++
      }
    }
    if (changed === 0) return { status: 'unchanged', commit: null, message: 'Already up to date.' }

    const summary = Object.entries(counts)
      .map(([key, count]) => `${count} ${key}`)
      .join(', ')
    const author = {
      name: remote.authorName || ctx.user.name || 'Personal CMS',
      email: remote.authorEmail || ctx.user.email || 'cms@localhost',
    }
    const commit = await git.commit({
      fs,
      dir,
      message: `Backup ${new Date().toISOString()}\n\n${summary}`,
      author,
    })
    await git.push({ fs, http, dir, remote: 'origin', ref: remote.branch, onAuth })
    return { status: 'success', commit, message: `Pushed ${changed} changed file(s): ${summary}.` }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Exports content and pushes it to one remote, recording the outcome on the remote. */
export async function backupToRemote(ctx: AdminContext, id: number): Promise<BackupResult> {
  if (running.has(id)) throw new UserFacingError('A backup to this remote is already running.')
  running.add(id)
  try {
    const remote = await getRemoteWithSecret(ctx, id)
    let result: BackupResult
    try {
      result = await runBackup(ctx, remote)
    } catch (error) {
      const message = describeGitError(error)
      ctx.payload.logger.error({ msg: 'Git backup failed', remote: remote.id, err: message })
      await record(ctx, id, { lastStatus: 'error', lastMessage: message })
      throw new UserFacingError(message)
    }
    await record(ctx, id, {
      lastStatus: result.status,
      lastMessage: result.message,
      ...(result.commit ? { lastCommit: result.commit } : {}),
    })
    return result
  } finally {
    running.delete(id)
  }
}

async function record(ctx: AdminContext, id: number, data: Record<string, unknown>) {
  await ctx.payload.update({
    collection: 'git-remotes',
    id,
    data: { ...data, lastBackupAt: new Date().toISOString() },
    user: ctx.user,
    overrideAccess: false,
  })
}
