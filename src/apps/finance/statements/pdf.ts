import { getDocumentProxy } from 'unpdf'
import { LIMITS, StatementError } from './errors'
import { normalizeText } from './text'

/** A run of text; coordinates in points from the top left corner of the page as it is viewed. */
export interface TextRun {
  text: string
  x0: number
  x1: number
  /** baseline */
  y: number
  size: number
}

const LOCKED_TEXT = {
  1: 'This PDF is protected. Enter its password (banks often use your birth date or phone number).',
  2: 'That password does not open this PDF. Check it and try again.',
}

function openError(error: unknown): StatementError {
  const e = error as { name?: string; code?: number }
  if (e?.name === 'PasswordException')
    return new StatementError('password', LOCKED_TEXT[e.code === 2 ? 2 : 1])
  return new StatementError('unreadable', 'This PDF is damaged and could not be opened.')
}

/** Text of every page. Nothing is rendered, and no script or font of the file is run. */
export async function readPdf(bytes: Uint8Array, password?: string): Promise<TextRun[][]> {
  const started = Date.now()
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    password: password || undefined,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  }).catch((error: unknown) => {
    throw openError(error)
  })
  try {
    if (pdf.numPages > LIMITS.pages)
      throw new StatementError(
        'too-large',
        `This PDF has more than ${LIMITS.pages} pages. Export a shorter period.`,
      )
    const pages: TextRun[][] = []
    let pieces = 0
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const [a, b, c, d, e, f] = page.getViewport({ scale: 1 }).transform as number[]
      const { items } = await page.getTextContent()
      pieces += items.length
      if (pieces > LIMITS.pieces || Date.now() - started > LIMITS.pdfMs)
        throw new StatementError(
          'too-large',
          'This PDF is too complex to read. Export a shorter period or a CSV file.',
        )
      const runs: TextRun[] = []
      for (const item of items) {
        if (!('str' in item) || !item.str.trim()) continue
        const [ta, tb, , , te, tf] = item.transform as number[]
        const dx = a! * ta! + c! * tb!
        const dy = b! * ta! + d! * tb!
        // slanted or vertical text is a watermark or a margin note
        if (Math.abs(dy) > 0.1 * Math.abs(dx)) continue
        const x0 = a! * te! + c! * tf! + e!
        runs.push({
          text: normalizeText(item.str.slice(0, LIMITS.textLength)),
          x0,
          x1: x0 + item.width,
          y: b! * te! + d! * tf! + f!,
          size: Math.min(item.height || Math.abs(dx) || 8, 40),
        })
      }
      pages.push(runs.filter((run) => run.text))
      page.cleanup()
    }
    return pages
  } catch (error) {
    if (error instanceof StatementError) throw error
    throw openError(error)
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined)
  }
}
