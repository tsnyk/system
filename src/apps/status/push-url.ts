import { getEnv } from '@/lib/env'

/** Server only. The address a push monitor waits for. */
export const pushUrl = (token: string) => `${getEnv().PUBLIC_SERVER_URL}/api/push/${token}`
