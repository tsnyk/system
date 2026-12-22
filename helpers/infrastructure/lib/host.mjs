import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Where the root of the host is mounted, read-only. */
export const HOST_ROOT = process.env.HOST_ROOT || '/host/root'
export const hostPath = (path) => join(HOST_ROOT, path)

/** Content of a small file without surrounding spaces, or null. */
export function readText(path) {
  try {
    return readFileSync(path, 'utf8').trim()
  } catch {
    return null
  }
}

/** Number in a file of /sys, or null. */
export function readNumber(path) {
  const text = readText(path)
  if (!text) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

export function list(path) {
  try {
    return readdirSync(path)
  } catch {
    return []
  }
}

/** Runs a program without a shell. Never throws; `failed` tells that it could not run or was cut off. */
export function run(command, args, { timeout = 15_000, env = {} } = {}) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        timeout,
        killSignal: 'SIGKILL',
        maxBuffer: 4 * 1024 * 1024,
        env: { PATH: process.env.PATH, LC_ALL: 'C.UTF-8', TZ: 'UTC', ...env },
      },
      (error, stdout, stderr) => {
        const code = error ? error.code : 0
        resolve({ stdout, stderr, code, failed: typeof code !== 'number' })
      },
    )
  })
}
