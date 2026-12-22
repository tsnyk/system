import { realpathSync } from 'node:fs'
import { statfs } from 'node:fs/promises'
import { join } from 'node:path'

import { cached } from './cache.mjs'
import { HOST_ROOT, hostPath, list, readNumber, readText, run } from './host.mjs'
import { parseMounts, percent } from './proc.mjs'
import { parseSmart, smartProblem } from './smart.mjs'

const MINUTE = 60_000
const BLOCKS = hostPath('sys/block')

async function readFilesystem({ device, mount, type }) {
  try {
    const { bsize, blocks, bfree, bavail } = await statfs(join(HOST_ROOT, mount))
    const used = (blocks - bfree) * bsize
    const available = bavail * bsize
    if (!blocks) return null
    // Like `df`: space reserved for root counts neither as used nor as available.
    const usage = percent(used / (used + available))
    return { device, mount, type, total: blocks * bsize, used, available, usage }
  } catch {
    return null
  }
}

function findDrives() {
  return list(BLOCKS)
    .filter((name) => /^(sd|hd|vd|nvme|mmcblk)/.test(name))
    .filter((name) => (readNumber(join(BLOCKS, name, 'size')) ?? 0) > 0)
    .map((name) => {
      const rotates = readNumber(join(BLOCKS, name, 'queue/rotational'))
      return {
        name,
        model: readText(join(BLOCKS, name, 'device/model')) || null,
        kind: name.startsWith('nvme')
          ? 'nvme'
          : rotates === null
            ? 'unknown'
            : rotates
              ? 'hdd'
              : 'ssd',
        size: readNumber(join(BLOCKS, name, 'size')) * 512,
      }
    })
}

/** smartctl guesses the type from the path, which is a different one here, so it is told. */
function smartType(name) {
  if (name.startsWith('nvme')) return 'nvme'
  const isAta = readText(join(BLOCKS, name, 'device/vendor')) === 'ATA'
  const isUsb = realpathSync(join(BLOCKS, name)).includes('/usb')
  return isAta || isUsb ? 'sat' : 'scsi'
}

/** Without CAP_SYS_RAWIO (bit 17) the ATA commands fail, and smartctl takes that for a sleeping disk. */
function mayAskAta() {
  const rights = /^CapEff:\s*(\w+)$/m.exec(readText('/proc/self/status') ?? '')?.[1]
  return Boolean((BigInt(`0x${rights ?? 0}`) >> 17n) & 1n)
}

/** Never wakes a sleeping disk: smartctl then ends with code 3. */
async function checkDrive(name) {
  const type = smartType(name)
  if (type === 'sat' && !mayAskAta())
    return { smart: null, error: 'no permission to ask the drive' }
  const path = hostPath(`dev/${name}`)
  const args = ['-n', 'standby,3', '-d', type, '-j', '-i', '-H', '-A', path]
  const { stdout, code, failed } = await run('smartctl', args, { timeout: 30_000 })
  if (failed) return { smart: null, error: 'the drive did not answer' }
  let json
  try {
    json = JSON.parse(stdout)
  } catch {
    return { smart: null, error: 'smartctl gave no usable answer' }
  }
  const smart = code === 3 ? null : parseSmart(json, new Date().toISOString())
  return {
    smart,
    error: smart ? null : smartProblem(json, code),
    model: json.model_name ?? json.scsi_model_name,
    serial: json.serial_number,
    firmware: json.firmware_version,
  }
}

/** Last good result per drive, so that a disk that fell asleep keeps its numbers. */
const lastGood = new Map()

async function checkAll() {
  const results = new Map()
  // One after the other: the disks may share a slow controller.
  for (const { name } of findDrives()) {
    const result = await checkDrive(name)
    if (result.smart) lastGood.set(name, result)
    results.set(name, result.smart ? result : (lastGood.get(name) ?? result))
  }
  return results
}

const readSmart = cached(checkAll, { ttl: 30 * MINUTE })

export async function readDisks() {
  const mounts = parseMounts(readText('/proc/self/mountinfo') ?? '', HOST_ROOT)
  const [filesystems, smart] = await Promise.all([
    Promise.all(mounts.map(readFilesystem)),
    readSmart(),
  ])
  return {
    at: new Date().toISOString(),
    filesystems: filesystems.filter(Boolean),
    drives: findDrives().map(({ name, model, kind, size }) => {
      const result = smart?.get(name)
      return {
        device: `/dev/${name}`,
        model: result?.model ?? model,
        serial: result?.serial ?? null,
        firmware: result?.firmware ?? null,
        kind,
        size,
        smart: result?.smart ?? null,
        smartError: result ? result.error : 'being checked, look again in a moment',
      }
    }),
  }
}
