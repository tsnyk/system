/**
 * The parts of the Immich API (v4, /api/spec.json) that these pages use. Immich returns more
 * fields; only these are relied on.
 */

export type AssetVisibility = 'archive' | 'timeline' | 'hidden' | 'locked'
export type AssetType = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'OTHER'

export interface TimeBucket {
  /** Start of the month, such as "2024-01-01". */
  timeBucket: string
  count: number
}

/** One month of the timeline, column by column: index i of every array is one asset. */
export interface TimeBucketAssets {
  id: string[]
  ratio: number[]
  isFavorite: boolean[]
  isImage: boolean[]
  isTrashed: boolean[]
  visibility: AssetVisibility[]
  thumbhash: (string | null)[]
  fileCreatedAt: string[]
  localOffsetHours: number[]
  duration: (number | null)[]
  livePhotoVideoId: (string | null)[]
  ownerId?: string[]
  /** [id of the stack, number of photos in it as text], when stacks were asked for. */
  stack?: ([string, string] | null)[]
}

export interface Exif {
  make?: string | null
  model?: string | null
  lensModel?: string | null
  exifImageWidth?: number | null
  exifImageHeight?: number | null
  fileSizeInByte?: number | null
  dateTimeOriginal?: string | null
  timeZone?: string | null
  fNumber?: number | null
  focalLength?: number | null
  iso?: number | null
  exposureTime?: string | null
  latitude?: number | null
  longitude?: number | null
  city?: string | null
  state?: string | null
  country?: string | null
  description?: string | null
  rating?: number | null
}

export interface Person {
  id: string
  name: string | null
  birthDate: string | null
  isHidden: boolean
  isFavorite?: boolean
  thumbnailPath?: string | null
  updatedAt?: string
  color?: string | null
}

export interface Asset {
  id: string
  type: AssetType
  originalFileName: string
  originalMimeType?: string
  localDateTime: string
  fileCreatedAt: string
  createdAt: string
  /** Milliseconds, for videos and GIFs. */
  duration: number | null
  width: number | null
  height: number | null
  thumbhash: string | null
  isFavorite: boolean
  isArchived: boolean
  isTrashed: boolean
  visibility: AssetVisibility
  livePhotoVideoId?: string | null
  exifInfo?: Exif
  people?: Person[]
  tags?: Tag[]
  ownerId?: string
  owner?: ImmichUser
  originalPath?: string
  isEdited?: boolean
  isOffline?: boolean
  stack?: { id: string; primaryAssetId: string; assetCount: number } | null
}

export interface Tag {
  id: string
  parentId?: string | null
  name: string
  /** The whole path, such as "travel/japan". */
  value: string
  color?: string | null
}

/** A face on a photo, in the pixels of an imageWidth × imageHeight picture. */
export interface Face {
  id: string
  imageWidth: number
  imageHeight: number
  boundingBoxX1: number
  boundingBoxX2: number
  boundingBoxY1: number
  boundingBoxY2: number
  sourceType?: string
  person: Person | null
}

/** A piece of text found in a photo; corners as parts (0 to 1) of its width and height. */
export interface OcrText {
  id: string
  text: string
  x1: number
  y1: number
  x2: number
  y2: number
  x3: number
  y3: number
  x4: number
  y4: number
}

export type AssetEdit =
  | { action: 'crop'; parameters: { x: number; y: number; width: number; height: number } }
  | { action: 'rotate'; parameters: { angle: number } }
  | { action: 'mirror'; parameters: { axis: 'horizontal' | 'vertical' } }

export interface Stack {
  id: string
  primaryAssetId: string
  assets: Asset[]
}

export interface Place {
  name: string
  latitude: number
  longitude: number
  admin1name?: string
  admin2name?: string
}

export interface Activity {
  id: string
  createdAt: string
  user: ImmichUser
  assetId: string | null
  type: 'comment' | 'like'
  comment?: string | null
}

export interface ServerFeatures {
  /** The settings come from a file and cannot be changed. */
  configFile?: boolean
  smartSearch: boolean
  facialRecognition: boolean
  duplicateDetection: boolean
  map: boolean
  trash: boolean
  ocr: boolean
  reverseGeocoding: boolean
  email: boolean
  passwordLogin: boolean
}

export interface Preferences {
  albums: { defaultAssetOrder: 'asc' | 'desc' }
  folders: { enabled: boolean; sidebarWeb: boolean }
  memories: { enabled: boolean; duration: number; sidebarWeb: boolean }
  people: {
    enabled: boolean
    sidebarWeb: boolean
    minimumFaces?: number
    updateStrategy: 'self' | 'everyone'
  }
  ratings: { enabled: boolean }
  sharedLinks: { enabled: boolean; sidebarWeb: boolean }
  tags: { enabled: boolean; sidebarWeb: boolean }
  emailNotifications: { enabled: boolean; albumInvite: boolean; albumUpdate: boolean }
  download: { archiveSize: number; includeEmbeddedVideos: boolean }
}

/** What the browser needs to know about the server and the account behind the key. */
export interface ServerInfo {
  user: ImmichUser | null
  features: ServerFeatures | null
  ratings: boolean
  trashDays: number | null
}

export interface AlbumUser {
  user: { id: string; name: string | null; email: string }
  role: 'editor' | 'viewer' | 'owner'
}

export interface Album {
  id: string
  albumName: string
  description: string | null
  albumThumbnailAssetId: string | null
  assetCount: number
  shared: boolean
  albumUsers: AlbumUser[]
  createdAt: string
  updatedAt: string
  startDate?: string
  endDate?: string
  isPinned?: boolean
  isActivityEnabled?: boolean
  order?: 'asc' | 'desc'
  hasSharedLink?: boolean
}

export interface People {
  total: number
  hidden: number
  people: Person[]
  hasNextPage?: boolean
}

export interface PersonStatistics {
  assets: number
}

export interface SearchPage {
  assets: {
    count: number
    items: Asset[]
    nextPage?: string | null
    nextCursor?: string | null
  }
}

export interface ExploreField {
  fieldName: string
  items: { value: string; data: Asset }[]
}

export interface AssetStats {
  images: number
  videos: number
  total: number
}

export interface ServerStorage {
  diskSize: string
  diskUse: string
  diskAvailable: string
  diskSizeRaw: number
  diskUseRaw: number
  diskAvailableRaw: number
  diskUsagePercentage: number
}

export interface ServerStats {
  photos: number
  videos: number
  usage: number
  usagePhotos: number
  usageVideos: number
  usageByUser: {
    userId: string
    userName: string
    photos: number
    videos: number
    usage: number
    quotaSizeInBytes: number | null
  }[]
}

export interface ServerVersion {
  major: number
  minor: number
  patch: number
}

export interface ImmichUser {
  id: string
  name: string | null
  email: string
  isAdmin?: boolean
  avatarColor?: string | null
  /** Empty or null without a picture. */
  profileImagePath?: string | null
  profileChangedAt?: string
  quotaSizeInBytes?: number | null
  quotaUsageInBytes?: number | null
}

export interface UploadResult {
  id: string
  status: 'created' | 'duplicate'
}

export interface ApiKey {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  permissions: string[]
}

export interface ImmichSession {
  id: string
  createdAt: string
  updatedAt: string
  current: boolean
  deviceType: string | null
  deviceOS: string | null
  appVersion: string | null
}
