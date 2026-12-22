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
  tags?: { id: string; name: string; value: string }[]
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
}

export interface UploadResult {
  id: string
  status: 'created' | 'duplicate'
}
