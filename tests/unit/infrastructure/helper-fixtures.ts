import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dirname, '../../fixtures/infrastructure')
export const fixture = (name: string) => readFileSync(join(DIR, name), 'utf8')
