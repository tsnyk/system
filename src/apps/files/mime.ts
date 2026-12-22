/** Media types by file extension. Unknown files are `application/octet-stream`. */
const TYPES: Record<string, string> = {
  // Images
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
  // Audio and video
  aac: 'audio/aac',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  ogv: 'video/ogg',
  webm: 'video/webm',
  // Documents
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  epub: 'application/epub+zip',
  rtf: 'application/rtf',
  // Text
  csv: 'text/csv',
  htm: 'text/html',
  html: 'text/html',
  ics: 'text/calendar',
  log: 'text/plain',
  md: 'text/markdown',
  txt: 'text/plain',
  tsv: 'text/tab-separated-values',
  vtt: 'text/vtt',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  // Archives and fonts
  '7z': 'application/x-7z-compressed',
  gz: 'application/gzip',
  rar: 'application/vnd.rar',
  tar: 'application/x-tar',
  zip: 'application/zip',
  otf: 'font/otf',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
}

/** Shown as text in the preview, and served as `text/plain` so a browser never runs them. */
const TEXT_EXTENSIONS = new Set([
  'c',
  'cfg',
  'conf',
  'cpp',
  'cs',
  'css',
  'csv',
  'env',
  'go',
  'h',
  'htm',
  'html',
  'ics',
  'ini',
  'java',
  'js',
  'json',
  'jsx',
  'kt',
  'log',
  'lua',
  'md',
  'mjs',
  'php',
  'py',
  'rb',
  'rs',
  'sh',
  'sql',
  'svg',
  'swift',
  'toml',
  'ts',
  'tsv',
  'tsx',
  'txt',
  'vtt',
  'xml',
  'yaml',
  'yml',
])

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function mimeFor(name: string): string {
  return TYPES[extensionOf(name)] ?? 'application/octet-stream'
}

export type PreviewKind = 'image' | 'pdf' | 'text' | 'audio' | 'video' | 'none'

/** Browsers can show these images on their own; SVG can carry scripts, so it is shown as text. */
const INLINE_IMAGES = new Set([
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/x-icon',
])

export function previewKind(name: string, mime: string): PreviewKind {
  if (INLINE_IMAGES.has(mime)) return 'image'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('audio/')) return 'audio'
  if (/^video\/(mp4|webm|ogg|quicktime)$/.test(mime)) return 'video'
  if (TEXT_EXTENSIONS.has(extensionOf(name)) || mime.startsWith('text/')) return 'text'
  return 'none'
}

/**
 * How a stored file is served: the type and whether a browser may show it in place. Only types
 * that cannot run code are shown in place; text of any kind is sent as `text/plain`.
 */
export function servedAs(name: string, mime: string): { type: string; inline: boolean } {
  const kind = previewKind(name, mime)
  if (kind === 'text') return { type: 'text/plain; charset=utf-8', inline: true }
  if (kind === 'none') return { type: mime, inline: false }
  return { type: mime, inline: true }
}

/** The text preview reads at most this much. */
export const TEXT_PREVIEW_BYTES = 256 * 1024
