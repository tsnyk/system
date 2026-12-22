export type NodeKind = 'folder' | 'file'

/** A folder or file, as pages and the API see it. */
export interface FileNode {
  path: string
  name: string
  kind: NodeKind
  /** Files only */
  size: number | null
  mime: string | null
  sha256: string | null
  /** Folders only: how many folders and files are directly inside. */
  childCount: number | null
  createdAt: string
  updatedAt: string
}

/** A stored file, with the name of its bytes on disk. Never sent to clients. */
export interface StoredFile extends FileNode {
  kind: 'file'
  blob: string
  size: number
  mime: string
  sha256: string
}

/** What happens when an upload has the name of a file that exists. */
export type Conflict = 'replace' | 'rename' | 'fail'

export class FilesError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409 | 413,
    message: string,
  ) {
    super(message)
    this.name = 'FilesError'
  }
}
