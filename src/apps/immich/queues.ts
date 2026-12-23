/** The queues of Immich with names for people. `runs`: what can be started by hand. */

export interface QueueInfo {
  title: string
  text: string
  runs?: {
    missing?: string
    all?: string
    /** What the question before `all` says is lost or done. */
    warning?: string
  }
}

const AGAIN = 'It goes through all photos again, which can take hours.'

export const QUEUES: Record<string, QueueInfo> = {
  thumbnailGeneration: {
    title: 'Previews',
    text: 'The small pictures of photos, videos and people.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  metadataExtraction: {
    title: 'Metadata',
    text: 'Date, place and camera from the files.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  library: {
    title: 'External libraries',
    text: 'Looks for new and removed files.',
    runs: { missing: 'Scan' },
  },
  sidecar: {
    title: 'Sidecar files',
    text: 'XMP files next to the photos.',
    runs: { missing: 'Find new', all: 'Read all', warning: AGAIN },
  },
  smartSearch: {
    title: 'Smart search',
    text: 'Makes photos findable by what is on them.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  duplicateDetection: {
    title: 'Duplicates',
    text: 'Finds photos that look the same.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  faceDetection: {
    title: 'Finding faces',
    text: 'Finds faces in photos.',
    runs: {
      missing: 'Missing',
      all: 'Start over',
      warning:
        'All faces and people are thrown away and searched for again. The names you gave people are lost.',
    },
  },
  facialRecognition: {
    title: 'Grouping faces',
    text: 'Puts the faces of one person together.',
    runs: {
      missing: 'Missing',
      all: 'Start over',
      warning:
        'All faces are grouped again. What you corrected by hand is lost, and people may lose their names.',
    },
  },
  ocr: {
    title: 'Text in photos',
    text: 'Reads text, so it can be searched.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  videoConversion: {
    title: 'Videos',
    text: 'Makes copies every browser can play.',
    runs: { missing: 'Missing', all: 'All', warning: AGAIN },
  },
  storageTemplateMigration: {
    title: 'Move to the folder pattern',
    text: 'Moves the originals to where the pattern in the settings says.',
    runs: { missing: 'Start' },
  },
  migration: {
    title: 'Move previews',
    text: 'Moves the made pictures to the folders of this version.',
    runs: { missing: 'Start' },
  },
  integrityCheck: { title: 'File checks', text: 'Looks for missing and damaged files.' },
  backupDatabase: { title: 'Database backup', text: 'Started on the Backups page.' },
  workflow: { title: 'Workflows', text: 'Your own rules for new photos.' },
  editor: { title: 'Edits', text: 'Pictures of photos you edited.' },
  notifications: { title: 'Notifications', text: 'Emails to users.' },
  search: { title: 'Search index', text: 'Kept up by Immich.' },
  backgroundTask: { title: 'Background work', text: 'Deleting files and tidying up.' },
}
