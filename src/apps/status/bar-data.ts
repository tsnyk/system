import { formatLatency, formatMinutes, formatShare, STATUS } from './labels'
import type { Beat, DayHistory, PublicDay } from './types'

// Not in components/bars.tsx: that file is client code, and the server makes bars too.

/** One bar. Every state has a shape of its own, so colour is never the only sign. */
export interface Bar {
  key: string
  /** what it is, such as the day */
  when: string
  /** what happened then */
  what: string
  shape: 'up' | 'down' | 'pending' | 'maintenance' | 'none' | { down: number }
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function dayBar({ day: date, uptime, downMinutes }: DayHistory): Bar {
  const failed = downMinutes > 0 || (uptime !== null && uptime < 1)
  return {
    key: date,
    when: day.format(new Date(`${date}T00:00:00Z`)),
    what:
      uptime === null
        ? 'no data'
        : failed
          ? `${formatShare(uptime)} up, down for ${formatMinutes(downMinutes)}`
          : 'up all day',
    shape: uptime === null ? 'none' : failed ? { down: 1 - uptime } : 'up',
  }
}

const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`

export function hourBar({ hour, uptime, downMinutes, latencyMs }: PublicDay['hours'][number]): Bar {
  const failed = uptime !== null && uptime < 1
  return {
    key: String(hour),
    when: `${clock(hour)}–${clock(hour + 1)} UTC`,
    // Short, because all of it has to fit in one line on a phone.
    what:
      uptime === null
        ? 'no data'
        : failed
          ? `down for ${downMinutes < 1 ? 'less than a minute' : formatMinutes(downMinutes)}`
          : `up${latencyMs === null ? '' : `, ${formatLatency(latencyMs)}`}`,
    shape: uptime === null ? 'none' : failed ? { down: 1 - uptime } : 'up',
  }
}

/** `when` is written by the caller: the server does not know the visitor's time zone. */
export const beatBar = (beat: Beat, when: string): Bar => ({
  key: beat.at,
  when,
  what: [
    STATUS[beat.status].label,
    beat.latencyMs !== null && beat.status !== 'down' ? formatLatency(beat.latencyMs) : null,
  ]
    .filter(Boolean)
    .join(', '),
  shape: beat.status,
})
