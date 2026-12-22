/** Parsers for files of /proc. */

/** /proc/stat → busy and total ticks, for the machine and per core. */
export function parseStat(text) {
  const cores = []
  let all = null
  for (const line of text.split('\n')) {
    if (!line.startsWith('cpu')) continue
    const [name, ...ticks] = line.trim().split(/\s+/)
    // user nice system idle iowait irq softirq steal; guest time is already part of user.
    const values = ticks.slice(0, 8).map(Number)
    const total = values.reduce((sum, value) => sum + value, 0)
    const sample = { total, busy: total - values[3] - (values[4] ?? 0) }
    if (name === 'cpu') all = sample
    else cores.push(sample)
  }
  return { all, cores }
}

/** Percentage of time between two samples of parseStat, or null. */
export function usageBetween(before, after) {
  if (!before || !after) return null
  const total = after.total - before.total
  if (total <= 0) return null
  return percent((after.busy - before.busy) / total)
}

/** Fraction → 0–100 with one decimal. */
export function percent(fraction) {
  return Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10
}

export function parseMeminfo(text) {
  const kib = new Map()
  for (const [, name, value] of text.matchAll(/^(\S+):\s+(\d+) kB$/gm)) kib.set(name, Number(value))
  const bytes = (name) => (kib.get(name) ?? 0) * 1024
  const total = bytes('MemTotal')
  const available = bytes(kib.has('MemAvailable') ? 'MemAvailable' : 'MemFree')
  return {
    total,
    used: total - available,
    available,
    cached: bytes('Cached') + bytes('Buffers') + bytes('SReclaimable'),
    swapTotal: bytes('SwapTotal'),
    swapUsed: bytes('SwapTotal') - bytes('SwapFree'),
  }
}

/** /proc/diskstats → counters per device; sectors are always 512 bytes. */
export function parseDiskstats(text) {
  const disks = new Map()
  for (const line of text.trim().split('\n')) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 13) continue
    disks.set(fields[2], {
      read: Number(fields[5]) * 512,
      written: Number(fields[9]) * 512,
      busyMs: Number(fields[12]),
    })
  }
  return disks
}

/**
 * /proc/self/mountinfo → the local file systems below `root`, once each, with their path on the
 * host. Bind mounts and Btrfs subvolumes share a device: the shortest path wins.
 */
const LOCAL_TYPES =
  /^(ext[234]|xfs|btrfs|zfs|f2fs|bcachefs|jfs|reiserfs|vfat|exfat|ntfs3?|fuseblk|hfsplus)$/

export function parseMounts(text, root) {
  const byDevice = new Map()
  for (const line of text.trim().split('\n')) {
    const [left, right] = line.split(' - ')
    if (!right) continue
    const path = unescape(left.split(' ')[4])
    if (path !== root && !path.startsWith(`${root}/`)) continue
    const [type, source] = right.split(' ')
    if (!LOCAL_TYPES.test(type)) continue
    const device = unescape(source)
    const mount = path.slice(root.length) || '/'
    const known = byDevice.get(device)
    if (!known || mount.length < known.mount.length) byDevice.set(device, { device, mount, type })
  }
  return [...byDevice.values()].sort((a, b) => a.mount.localeCompare(b.mount))
}

/** Spaces and the like are written as octal, e.g. `\040`. */
function unescape(text) {
  return text.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)))
}
