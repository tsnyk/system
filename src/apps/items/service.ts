import { ItemsRepo } from './db/items'
import { getItemsPool } from './db/pool'
import { sweepImages } from './images'

export type { ItemsRepo }

export const itemsRepo = new ItemsRepo(getItemsPool, sweepImages)
