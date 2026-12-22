/**
 * Browser side of uploads: what was picked or dropped, turned into one request per file, so
 * each request stays below the global 100 MB limit.
 */

/** One file to send, with its path below the folder it goes into ("Trip/day 1/a.jpg"). */
export interface PickedFile {
  file: File
  relativePath: string
}

/** A picked or dropped folder: its name, files and empty folders inside it (relative paths). */
export interface PickedFolder {
  name: string
  files: PickedFile[]
  emptyFolders: string[]
}

/**
 * Files from `<input webkitdirectory>`, grouped by the folder that was picked. Their
 * `webkitRelativePath` starts with that folder's name.
 */
export function groupByTopFolder(files: Iterable<File>): {
  loose: File[]
  folders: PickedFolder[]
} {
  const folders = new Map<string, PickedFolder>()
  const loose: File[] = []
  for (const file of files) {
    const relative = file.webkitRelativePath || ''
    const slash = relative.indexOf('/')
    if (slash <= 0) {
      loose.push(file)
      continue
    }
    const name = relative.slice(0, slash)
    let folder = folders.get(name)
    if (!folder) {
      folder = { name, files: [], emptyFolders: [] }
      folders.set(name, folder)
    }
    folder.files.push({ file, relativePath: relative.slice(slash + 1) })
  }
  return { loose, folders: [...folders.values()] }
}

// Just the parts of the File and Directory Entries API that drag and drop gives us.
interface Entry {
  isFile: boolean
  isDirectory: boolean
  name: string
}
interface FileEntry extends Entry {
  file(success: (file: File) => void, failure?: (error: unknown) => void): void
}
interface DirectoryEntry extends Entry {
  createReader(): {
    readEntries(success: (entries: Entry[]) => void, failure?: (error: unknown) => void): void
  }
}

const readFile = (entry: FileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject))

/** All entries of a folder: readEntries gives at most ~100 per call, so it is called until empty. */
async function readAll(entry: DirectoryEntry): Promise<Entry[]> {
  const reader = entry.createReader()
  const all: Entry[] = []
  for (;;) {
    const batch = await new Promise<Entry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    )
    if (batch.length === 0) return all
    all.push(...batch)
  }
}

async function walk(entry: DirectoryEntry, prefix: string, into: PickedFolder): Promise<void> {
  const children = await readAll(entry)
  if (children.length === 0 && prefix) into.emptyFolders.push(prefix)
  for (const child of children) {
    const path = prefix ? `${prefix}/${child.name}` : child.name
    if (child.isFile) {
      into.files.push({ file: await readFile(child as FileEntry), relativePath: path })
    } else if (child.isDirectory) {
      await walk(child as DirectoryEntry, path, into)
    }
  }
}

/**
 * What was dropped: loose files, and whole folders with everything inside them. The entries must
 * be taken from the DataTransfer synchronously, in the drop handler; this function does that
 * first and reads them afterwards.
 */
export async function readDrop(
  transfer: DataTransfer,
): Promise<{ loose: File[]; folders: PickedFolder[] }> {
  const entries: (Entry | null)[] = []
  const fallback: File[] = []
  for (const item of Array.from(transfer.items)) {
    if (item.kind !== 'file') continue
    const entry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }
    ).webkitGetAsEntry?.()
    if (entry) entries.push(entry)
    else {
      const file = item.getAsFile()
      if (file) fallback.push(file)
    }
  }
  if (entries.length === 0 && fallback.length === 0) fallback.push(...Array.from(transfer.files))

  const loose = [...fallback]
  const folders: PickedFolder[] = []
  for (const entry of entries) {
    if (!entry) continue
    if (entry.isFile) loose.push(await readFile(entry as FileEntry))
    else if (entry.isDirectory) {
      const folder: PickedFolder = { name: entry.name, files: [], emptyFolders: [] }
      await walk(entry as DirectoryEntry, '', folder)
      folders.push(folder)
    }
  }
  return { loose, folders }
}

/** Sends one file with progress. Resolves with the server's answer; rejects only if offline. */
export function sendFile(
  {
    folder,
    name,
    file,
    conflict = 'rename',
  }: { folder: string; name: string; file: File; conflict?: string },
  onProgress: (sent: number) => void,
  signal?: AbortSignal,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const query = new URLSearchParams({ folder, name, conflict })
    xhr.open('PUT', `/-/files/upload?${query}`)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => onProgress(event.loaded)
    xhr.onload = () => {
      let body: { ok?: boolean; error?: string } = {}
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        // Not JSON: a proxy in between answered, for example with "413 Request Entity Too Large".
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve({ ok: true })
      else if (xhr.status === 413)
        resolve({ ok: false, error: body.error ?? 'This file is too large.' })
      else resolve({ ok: false, error: body.error ?? `The upload failed (${xhr.status}).` })
    }
    xhr.onerror = () => reject(new Error('Could not reach the server.'))
    xhr.onabort = () => resolve({ ok: false, error: 'Cancelled.' })
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(file)
  })
}

/** Runs `work` on every item, at most `limit` at a time. */
export async function eachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await work(items[next++])
  })
  await Promise.all(runners)
}
