/** What an Immich API key can be allowed to do, by subject (Immich v4). */
const BY_SUBJECT = {
  activity: 'create read update delete statistics',
  apiKey: 'create read update delete rotate',
  asset:
    'read update delete statistics share view download upload copy derive edit.get edit.create edit.delete',
  assetFile: 'read delete download',
  album: 'create read update delete statistics share download',
  albumAsset: 'create delete',
  albumUser: 'create update delete',
  auth: 'changePassword',
  authDevice: 'delete',
  archive: 'read',
  backup: 'list download upload delete',
  clusterGroup: 'read leave admin',
  clusterGroupRequest: 'create read delete',
  adminConfig: 'read update',
  userConfig: 'read',
  duplicate: 'read delete',
  face: 'create read update delete',
  folder: 'read',
  job: 'create read',
  library: 'create read update delete statistics',
  timeline: 'read download',
  maintenance: '',
  map: 'read search',
  memory: 'create read update delete statistics',
  memoryAsset: 'create delete',
  notification: 'create read update delete',
  partner: 'create read update delete',
  passkey: 'read update delete',
  person: 'create read update delete statistics merge reassign',
  pinCode: 'create update delete',
  plugin: 'create read update delete',
  server: 'about apkLinks storage statistics versionCheck',
  serverLicense: 'read update delete',
  session: 'create read update delete lock',
  sharedLink: 'create read update delete',
  stack: 'create read update delete',
  sync: 'stream',
  syncCheckpoint: 'read update delete',
  systemConfig: 'read update',
  systemMetadata: 'read update',
  tag: 'create read update delete asset',
  user: 'read update',
  userLicense: 'create read update delete',
  userOnboarding: 'read update delete',
  userPreference: 'read update',
  userProfileImage: 'create read update delete',
  queue: 'read update',
  queueJob: 'create read update delete',
  workflow: 'create read update delete logs',
  adminUser: 'create read update delete',
  adminSession: 'read',
  adminAuth: 'unlinkAll',
} as const

export const PERMISSIONS: { subject: string; permissions: string[] }[] = Object.entries(
  BY_SUBJECT,
).map(([subject, actions]) => ({
  subject,
  permissions: actions.split(' ').map((action) => (action ? `${subject}.${action}` : subject)),
}))

/** "assetFile" as "Asset file". */
export const subjectName = (subject: string) => {
  const words = subject.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
  return words.charAt(0).toUpperCase() + words.slice(1)
}
