/** Which files are photos and videos, and getting them out of dropped folders. */

const RAW_AND_MORE =
  'heic heif avif jxl dng cr2 cr3 nef arw raf orf rw2 pef srw 3fr fff iiq mrw raw rwl srf x3f psd svg mkv mts m2ts mov mp4 m4v 3gp avi flv insp insv mpg mpeg webm wmv vob jpg jpeg jpe png gif webp bmp tif tiff jp2'.split(
    ' ',
  )
const EXTENSIONS = new Set(RAW_AND_MORE)

export const ACCEPT = ['image/*', 'video/*', ...RAW_AND_MORE.map((name) => `.${name}`)].join(',')

/** Browsers do not know the type of every camera file, so the ending counts too. */
export function isMedia(file: Pick<File, 'name' | 'type'>): boolean {
  if (file.name.startsWith('.')) return false
  return (
    /^(image|video)\//.test(file.type) ||
    EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() ?? '')
  )
}

/** Every file that was dropped, also those in folders. Call it at once: the list empties itself. */
export async function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.() ?? null)
  if (!entries.some((entry) => entry?.isDirectory)) return [...data.files]
  const lists = await Promise.all(entries.map((entry) => (entry ? filesIn(entry) : [])))
  return lists.flat()
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) =>
      (entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([]),
      ),
    )
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const files: File[] = []
  // A folder is read a hundred at a time, until nothing more comes.
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((resolve) =>
      reader.readEntries(resolve, () => resolve([])),
    )
    if (some.length === 0) return files
    for (const item of some) files.push(...(await filesIn(item)))
  }
}
