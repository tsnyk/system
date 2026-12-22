import { basename, join } from 'node:path'
import { readlinkSync } from 'node:fs'

import { list, readNumber, readText } from './host.mjs'

const CHIPS = {
  k10temp: 'Processor',
  coretemp: 'Processor',
  zenpower: 'Processor',
  cpu_thermal: 'Processor',
  acpitz: 'Mainboard',
  amdgpu: 'Graphics',
  nouveau: 'Graphics',
  nvme: 'NVMe drive',
  drivetemp: 'Disk',
}
/** Best first: the sensors that speak for the processor. */
const CPU_CHIPS = ['k10temp', 'zenpower', 'coretemp', 'cpu_thermal', 'acpitz']

/** Temperatures and fans of every chip below /sys/class/hwmon. */
export function readSensors(sys) {
  const temperatures = []
  const fans = []
  for (const chip of list(join(sys, 'class/hwmon')).sort(byNumber)) {
    const dir = join(sys, 'class/hwmon', chip)
    const sensor = readText(join(dir, 'name')) || chip
    for (const file of list(dir).sort(byNumber)) {
      const [, kind, number] = /^(temp|fan)(\d+)_input$/.exec(file) ?? []
      if (!kind) continue
      const value = readNumber(join(dir, file))
      if (value === null) continue
      const label = readText(join(dir, `${kind}${number}_label`))
      if (kind === 'fan') {
        fans.push({ sensor, label: label || `Fan ${number}`, rpm: value })
        continue
      }
      // Exactly 0 is what unconnected sensors report.
      if (value === 0 || !plausible(value)) continue
      const critical = readNumber(join(dir, `temp${number}_crit`))
      temperatures.push({
        sensor,
        label: label || CHIPS[sensor] || `Sensor ${number}`,
        celsius: value / 1000,
        critical: critical > 0 && plausible(critical) ? critical / 1000 : null,
      })
    }
  }
  return { temperatures, fans }
}

const plausible = (milli) => milli > -60_000 && milli < 200_000
const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true })

export function cpuTemperature(temperatures) {
  for (const chip of CPU_CHIPS) {
    const found = temperatures.find(({ sensor }) => sensor === chip)
    if (found) return found.celsius
  }
  return null
}

const VENDORS = { '0x1002': 'AMD', '0x10de': 'NVIDIA', '0x8086': 'Intel' }

/** The graphics cards; their names do not change, so this runs once. */
export function findGpus(sys, idsFile, proc = '/proc') {
  const gpus = []
  for (const card of list(join(sys, 'class/drm')).filter((name) => /^card\d+$/.test(name))) {
    const dir = join(sys, 'class/drm', card, 'device')
    const vendor = readText(join(dir, 'vendor'))
    if (!vendor) continue
    const device = readText(join(dir, 'device')) ?? ''
    gpus.push({ dir, name: gpuName(dir, vendor, device, idsFile, proc) })
  }
  return gpus
}

function gpuName(dir, vendor, device, idsFile, proc) {
  const maker = VENDORS[vendor]
  if (vendor === '0x10de') {
    // The driver of NVIDIA knows the name; usage and memory need its own tools.
    const information = readText(join(proc, 'driver/nvidia/gpus', pciSlot(dir), 'information'))
    const model = /^Model:\s*(.+)$/m.exec(information ?? '')?.[1]
    if (model) return model.startsWith('NVIDIA') ? model : `NVIDIA ${model}`
  }
  const model = pciName(readText(idsFile) ?? '', vendor.slice(2), device.slice(2))
  return [maker, model].filter(Boolean).join(' ') || `Graphics card ${vendor}:${device}`
}

function pciSlot(dir) {
  try {
    return basename(readlinkSync(dir))
  } catch {
    return ''
  }
}

/** Looks a device up in pci.ids; prefers the product name in brackets. */
export function pciName(ids, vendor, device) {
  const start = `\n${ids}`.indexOf(`\n${vendor}  `)
  if (start < 0) return null
  const lines = ids.slice(start).split('\n', 5000)
  for (const line of lines.slice(1)) {
    if (/^[0-9a-f]/.test(line)) return null
    if (!line.startsWith(`\t${device}  `)) continue
    const name = line.slice(device.length + 3).trim()
    return /\[(.+)\]/.exec(name)?.[1] ?? name
  }
  return null
}

export function readGpu({ dir, name }) {
  const chip = list(join(dir, 'hwmon'))[0]
  const hwmon = chip ? join(dir, 'hwmon', chip) : null
  const milli = hwmon ? readNumber(join(hwmon, 'temp1_input')) : null
  const micro = hwmon
    ? (readNumber(join(hwmon, 'power1_average')) ?? readNumber(join(hwmon, 'power1_input')))
    : null
  return {
    name,
    usage: readNumber(join(dir, 'gpu_busy_percent')),
    memoryUsed: readNumber(join(dir, 'mem_info_vram_used')),
    memoryTotal: readNumber(join(dir, 'mem_info_vram_total')),
    celsius: milli ? milli / 1000 : null,
    watts: micro ? micro / 1e6 : null,
  }
}
