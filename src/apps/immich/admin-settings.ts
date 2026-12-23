import { z } from 'zod'

/**
 * The settings of Immich that can be changed here, for the page and for the check on the server.
 * Left out on purpose: what Immich's own pages alone use (its CSS, passkeys), paths of hardware for
 * video, and tuning of the models. They stay untouched when something here is saved.
 */

export type SettingValue = string | number | boolean | null | string[]

export type Setting = { path: string; label: string; help?: string } & (
  | { type: 'switch' }
  | { type: 'number'; min: number; max?: number; step?: number }
  | { type: 'text'; required?: boolean; long?: boolean }
  | { type: 'url' }
  /** Never sent to the browser; an empty box keeps the old one. */
  | { type: 'secret' }
  | { type: 'cron' }
  | { type: 'time' }
  | { type: 'lines' }
  | { type: 'choice'; options: { value: string; label: string }[] }
)

export interface SettingGroup {
  id: string
  title: string
  description: string
  fields: Setting[]
}

/** Stands for a password that is set. Not a value anyone would type, and never saved. */
export const SECRET_SET = '\u0000set'

const options = (...values: string[]) => values.map((value) => ({ value, label: value }))
const FORMATS = options('jpeg', 'webp', 'jxl')

const jobs = (names: [string, string][]): Setting[] =>
  names.map(([name, label]) => ({
    path: `job.${name}.concurrency`,
    label,
    type: 'number',
    min: 1,
    max: 64,
  }))

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'server',
    title: 'Server',
    description: 'Addresses, users and updates.',
    fields: [
      {
        path: 'server.externalDomain',
        label: 'Public address',
        help: 'Shared links start with it, for example https://photos.example.com.',
        type: 'url',
      },
      {
        path: 'server.loginPageMessage',
        label: 'Message on Immich’s sign-in page',
        type: 'text',
        long: true,
      },
      {
        path: 'server.publicUsers',
        label: 'Users see each other',
        help: 'Off: only administrators see all names, for example when sharing.',
        type: 'switch',
      },
      { path: 'newVersionCheck.enabled', label: 'Look for new versions', type: 'switch' },
      {
        path: 'user.deleteDelay',
        label: 'Days until a deleted user is gone',
        type: 'number',
        min: 1,
        max: 3650,
      },
    ],
  },
  {
    id: 'trash',
    title: 'Trash',
    description: 'How long deleted photos stay.',
    fields: [
      {
        path: 'trash.enabled',
        label: 'Use the trash',
        help: 'Off: deleted photos are gone from the disk at once.',
        type: 'switch',
      },
      {
        path: 'trash.days',
        label: 'Days in the trash',
        help: '0 keeps them until you empty it.',
        type: 'number',
        min: 0,
        max: 36500,
      },
    ],
  },
  {
    id: 'images',
    title: 'Pictures',
    description: 'The smaller copies Immich makes. New ones apply to new photos.',
    fields: [
      {
        path: 'image.thumbnail.format',
        label: 'Format of small ones',
        type: 'choice',
        options: FORMATS,
      },
      {
        path: 'image.thumbnail.size',
        label: 'Size of small ones (px)',
        type: 'number',
        min: 100,
        max: 1000,
      },
      {
        path: 'image.thumbnail.quality',
        label: 'Quality of small ones',
        type: 'number',
        min: 1,
        max: 100,
      },
      {
        path: 'image.preview.format',
        label: 'Format of large ones',
        type: 'choice',
        options: FORMATS,
      },
      {
        path: 'image.preview.size',
        label: 'Size of large ones (px)',
        type: 'number',
        min: 720,
        max: 8192,
      },
      {
        path: 'image.preview.quality',
        label: 'Quality of large ones',
        type: 'number',
        min: 1,
        max: 100,
      },
      {
        path: 'image.fullsize.enabled',
        label: 'Also in full size',
        help: 'For photos browsers cannot show, such as RAW and HEIC. Takes more room.',
        type: 'switch',
      },
      {
        path: 'image.colorspace',
        label: 'Colours',
        type: 'choice',
        options: [
          { value: 'p3', label: 'Display P3 (more colours)' },
          { value: 'srgb', label: 'sRGB' },
        ],
      },
      {
        path: 'image.extractEmbedded',
        label: 'Use the picture inside RAW files',
        help: 'Looks as on the camera, but may be smaller.',
        type: 'switch',
      },
    ],
  },
  {
    id: 'videos',
    title: 'Videos',
    description: 'When and how videos are converted so every browser plays them.',
    fields: [
      {
        path: 'ffmpeg.transcode',
        label: 'Convert',
        type: 'choice',
        options: [
          { value: 'required', label: 'Only what browsers cannot play' },
          { value: 'optimal', label: 'Also what is larger than the size below' },
          { value: 'bitrate', label: 'Also what is over the highest bitrate' },
          { value: 'all', label: 'All videos' },
          { value: 'disabled', label: 'Nothing' },
        ],
      },
      {
        path: 'ffmpeg.targetResolution',
        label: 'Size',
        type: 'choice',
        options: [
          { value: 'original', label: 'As it is' },
          { value: '480', label: '480p' },
          { value: '720', label: '720p' },
          { value: '1080', label: '1080p' },
          { value: '1440', label: '1440p' },
          { value: '2160', label: '4K' },
        ],
      },
      {
        path: 'ffmpeg.targetVideoCodec',
        label: 'Video format',
        type: 'choice',
        options: [
          { value: 'h264', label: 'H.264 (plays everywhere)' },
          { value: 'hevc', label: 'HEVC' },
          { value: 'vp9', label: 'VP9' },
          { value: 'av1', label: 'AV1' },
        ],
      },
      {
        path: 'ffmpeg.crf',
        label: 'Quality (CRF)',
        help: 'Lower is better and larger. 23 suits H.264.',
        type: 'number',
        min: 0,
        max: 51,
      },
      {
        path: 'ffmpeg.preset',
        label: 'Speed',
        help: 'Slower makes smaller files.',
        type: 'choice',
        options: options(
          'ultrafast',
          'superfast',
          'veryfast',
          'faster',
          'fast',
          'medium',
          'slow',
          'slower',
          'veryslow',
        ),
      },
      {
        path: 'ffmpeg.maxBitrate',
        label: 'Highest bitrate',
        help: 'In kbit/s, 0 for no limit.',
        type: 'text',
        required: true,
      },
      {
        path: 'ffmpeg.threads',
        label: 'Threads',
        help: '0 uses all.',
        type: 'number',
        min: 0,
        max: 256,
      },
      {
        path: 'ffmpeg.accel',
        label: 'Help from the graphics chip',
        help: 'The container needs access to it.',
        type: 'choice',
        options: [
          { value: 'disabled', label: 'None' },
          { value: 'nvenc', label: 'NVIDIA (NVENC)' },
          { value: 'qsv', label: 'Intel (Quick Sync)' },
          { value: 'vaapi', label: 'VAAPI' },
          { value: 'rkmpp', label: 'Rockchip (RKMPP)' },
        ],
      },
    ],
  },
  {
    id: 'learning',
    title: 'Machine learning',
    description: 'Search by meaning, faces, duplicates and text in photos.',
    fields: [
      { path: 'machineLearning.enabled', label: 'Use machine learning', type: 'switch' },
      {
        path: 'machineLearning.urls',
        label: 'Its servers',
        help: 'One address per line.',
        type: 'lines',
      },
      { path: 'machineLearning.clip.enabled', label: 'Search by meaning', type: 'switch' },
      {
        path: 'machineLearning.clip.modelName',
        label: 'Model for the search',
        help: 'After a change, run Smart search for all photos again on the Jobs page.',
        type: 'text',
        required: true,
      },
      {
        path: 'machineLearning.duplicateDetection.enabled',
        label: 'Find duplicates',
        type: 'switch',
      },
      {
        path: 'machineLearning.duplicateDetection.maxDistance',
        label: 'How different duplicates may be',
        type: 'number',
        min: 0.001,
        max: 0.1,
        step: 0.001,
      },
      { path: 'machineLearning.facialRecognition.enabled', label: 'Find faces', type: 'switch' },
      {
        path: 'machineLearning.facialRecognition.minScore',
        label: 'How sure to be that it is a face',
        type: 'number',
        min: 0.1,
        max: 1,
        step: 0.05,
      },
      {
        path: 'machineLearning.facialRecognition.maxDistance',
        label: 'How different faces of one person may be',
        type: 'number',
        min: 0.1,
        max: 2,
        step: 0.05,
      },
      {
        path: 'machineLearning.facialRecognition.minFaces',
        label: 'Faces needed for a person',
        type: 'number',
        min: 1,
        max: 1000,
      },
      { path: 'machineLearning.ocr.enabled', label: 'Read text in photos', type: 'switch' },
    ],
  },
  {
    id: 'map',
    title: 'Map',
    description: 'The map and the names of places.',
    fields: [
      { path: 'map.enabled', label: 'Show the map', type: 'switch' },
      {
        path: 'map.lightStyle',
        label: 'Light style',
        help: 'Address of a map style.',
        type: 'url',
      },
      { path: 'map.darkStyle', label: 'Dark style', type: 'url' },
      {
        path: 'reverseGeocoding.enabled',
        label: 'Find the city and country of photos',
        type: 'switch',
      },
      {
        path: 'metadata.faces.import',
        label: 'Take over faces written in the files',
        type: 'switch',
      },
    ],
  },
  {
    id: 'storage',
    title: 'Folders on the disk',
    description: 'Where Immich puts the originals.',
    fields: [
      {
        path: 'storageTemplate.enabled',
        label: 'Sort into folders by the pattern',
        help: 'Existing files are moved by the job “Move to the folder pattern”.',
        type: 'switch',
      },
      {
        path: 'storageTemplate.template',
        label: 'Pattern',
        help: 'Such as {{y}}/{{y}}-{{MM}}-{{dd}}/{{filename}}. Immich refuses a wrong one.',
        type: 'text',
        required: true,
      },
      {
        path: 'storageTemplate.hashVerificationEnabled',
        label: 'Check files after moving them',
        type: 'switch',
      },
    ],
  },
  {
    id: 'nightly',
    title: 'Every night',
    description: 'Tidying up and new memories.',
    fields: [
      { path: 'nightlyTasks.startTime', label: 'Start at', type: 'time' },
      { path: 'nightlyTasks.generateMemories', label: 'Make memories', type: 'switch' },
      { path: 'nightlyTasks.missingThumbnails', label: 'Make missing previews', type: 'switch' },
      { path: 'nightlyTasks.clusterNewFaces', label: 'Group new faces', type: 'switch' },
      { path: 'nightlyTasks.databaseCleanup', label: 'Clean up the database', type: 'switch' },
      {
        path: 'nightlyTasks.syncQuotaUsage',
        label: 'Count the space of each user',
        type: 'switch',
      },
      {
        path: 'nightlyTasks.removeStaleUploads',
        label: 'Remove unfinished uploads',
        type: 'switch',
      },
    ],
  },
  {
    id: 'backup',
    title: 'Backups and scans',
    description: 'Copies of the database, and external libraries. Photos are not in the backup.',
    fields: [
      { path: 'backup.database.enabled', label: 'Back up the database', type: 'switch' },
      {
        path: 'backup.database.cronExpression',
        label: 'When',
        help: 'As a cron line: 0 02 * * * is every night at 2.',
        type: 'cron',
      },
      {
        path: 'backup.database.keepLastAmount',
        label: 'Backups to keep',
        type: 'number',
        min: 1,
        max: 1000,
      },
      { path: 'library.scan.enabled', label: 'Scan external libraries', type: 'switch' },
      { path: 'library.scan.cronExpression', label: 'When to scan', type: 'cron' },
      {
        path: 'library.watch.enabled',
        label: 'Notice new files at once',
        help: 'Does not work on most network drives.',
        type: 'switch',
      },
    ],
  },
  {
    id: 'email',
    title: 'Email',
    description: 'Immich writes to its users through this mail server.',
    fields: [
      { path: 'notifications.smtp.enabled', label: 'Send email', type: 'switch' },
      { path: 'notifications.smtp.transport.host', label: 'Mail server', type: 'text' },
      {
        path: 'notifications.smtp.transport.port',
        label: 'Port',
        type: 'number',
        min: 1,
        max: 65535,
      },
      {
        path: 'notifications.smtp.transport.secure',
        label: 'Encrypted from the start (TLS)',
        help: 'For port 465. On port 587 it is off.',
        type: 'switch',
      },
      { path: 'notifications.smtp.transport.username', label: 'User name', type: 'text' },
      { path: 'notifications.smtp.transport.password', label: 'Password', type: 'secret' },
      {
        path: 'notifications.smtp.from',
        label: 'Sender',
        help: 'Such as Immich <photos@example.com>.',
        type: 'text',
      },
      { path: 'notifications.smtp.replyTo', label: 'Answers go to', type: 'text' },
    ],
  },
  {
    id: 'login',
    title: 'Signing in to Immich',
    description: 'For Immich’s own pages and apps, not for this system.',
    fields: [
      {
        path: 'passwordLogin.enabled',
        label: 'Sign in with a password',
        help: 'Turn this off only when OAuth works, or nobody can sign in any more.',
        type: 'switch',
      },
      { path: 'oauth.enabled', label: 'Sign in with OAuth', type: 'switch' },
      { path: 'oauth.issuerUrl', label: 'Issuer address', type: 'url' },
      { path: 'oauth.clientId', label: 'Client ID', type: 'text' },
      { path: 'oauth.clientSecret', label: 'Client secret', type: 'secret' },
      { path: 'oauth.scope', label: 'Scope', type: 'text' },
      { path: 'oauth.buttonText', label: 'Text on the button', type: 'text' },
      { path: 'oauth.autoRegister', label: 'Make an account for new people', type: 'switch' },
      { path: 'oauth.autoLaunch', label: 'Go there without asking', type: 'switch' },
    ],
  },
  {
    id: 'jobs',
    title: 'Jobs at once',
    description: 'More is faster, but needs more memory and processor.',
    fields: jobs([
      ['thumbnailGeneration', 'Previews'],
      ['metadataExtraction', 'Metadata'],
      ['videoConversion', 'Videos'],
      ['smartSearch', 'Smart search'],
      ['faceDetection', 'Finding faces'],
      ['ocr', 'Reading text'],
      ['library', 'External libraries'],
      ['sidecar', 'Sidecar files'],
      ['backgroundTask', 'Background work'],
    ]),
  },
]

export const groupOf = (id: string) => SETTING_GROUPS.find((group) => group.id === id)

const text = z.string().max(4000)

function valueSchema(field: Setting): z.ZodType<SettingValue> {
  const wrong = `“${field.label}” is not valid.`
  switch (field.type) {
    case 'switch':
      return z.boolean()
    case 'number': {
      let number = z.number({ error: wrong }).min(field.min, wrong)
      if (field.max !== undefined) number = number.max(field.max, wrong)
      return field.step ? number : number.int(wrong)
    }
    case 'choice':
      // Another value may already be set; it is only checked when it is changed.
      return z.enum(field.options.map(({ value }) => value) as [string, ...string[]], wrong)
    case 'url':
      return text.trim().refine((value) => value === '' || /^https?:\/\/\S+$/i.test(value), wrong)
    case 'cron':
      return text.trim().regex(/^\S+( +\S+){4,5}$/, wrong)
    case 'time':
      return z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, wrong)
    case 'lines':
      return z.array(z.string().trim().min(1).max(500)).max(50)
    case 'secret':
      return z.string().min(1).max(500)
    default:
      return field.required ? text.trim().min(1, wrong) : text
  }
}

/** Checks the changed values of a group; unknown names are refused. */
export function changesSchema(group: string) {
  const fields = groupOf(group)?.fields
  return fields
    ? z.strictObject(
        Object.fromEntries(fields.map((field) => [field.path, valueSchema(field).optional()])),
      )
    : null
}
