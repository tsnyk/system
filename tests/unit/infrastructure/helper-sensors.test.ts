import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  cpuTemperature,
  findGpus,
  pciName,
  readGpu,
  readSensors,
} from '../../../helpers/infrastructure/lib/sensors.mjs'
import { fixture } from './helper-fixtures'

let sys: string
const put = (path: string, content: string | number) => {
  mkdirSync(dirname(join(sys, path)), { recursive: true })
  writeFileSync(join(sys, path), `${content}\n`)
}

beforeEach(() => {
  sys = mkdtempSync(join(tmpdir(), 'sensors-'))
})
afterEach(() => rmSync(sys, { recursive: true }))

describe('sensors', () => {
  it('reads temperatures and fans and leaves out what is not connected', () => {
    put('class/hwmon/hwmon0/name', 'acpitz')
    put('class/hwmon/hwmon0/temp1_input', 81000)
    put('class/hwmon/hwmon4/name', 'k10temp')
    put('class/hwmon/hwmon4/temp1_input', 82250)
    put('class/hwmon/hwmon4/temp1_crit', 100000)
    put('class/hwmon/hwmon5/name', 'nct6775')
    put('class/hwmon/hwmon5/temp1_input', 0)
    put('class/hwmon/hwmon5/temp2_input', -128000)
    put('class/hwmon/hwmon5/fan1_input', 0)

    const { temperatures, fans } = readSensors(sys)
    expect(temperatures).toEqual([
      { sensor: 'acpitz', label: 'Mainboard', celsius: 81, critical: null },
      { sensor: 'k10temp', label: 'Processor', celsius: 82.25, critical: 100 },
    ])
    expect(fans).toEqual([{ sensor: 'nct6775', label: 'Fan 1', rpm: 0 }])
    expect(cpuTemperature(temperatures)).toBe(82.25)
  })
})

describe('graphics', () => {
  it('finds the product name of the right maker', () => {
    const ids = fixture('pci.ids')
    expect(pciName(ids, '1002', '98e4')).toBe('Radeon R2/R3/R4/R5 Graphics')
    expect(pciName(ids, '1002', '0201')).toBeNull()
    expect(pciName('', '1002', '98e4')).toBeNull()
  })

  it('reports 0 W and missing values as unknown', () => {
    put('class/drm/card0/device/vendor', '0x1002')
    put('class/drm/card0/device/device', '0x98e4')
    put('class/drm/card0/device/gpu_busy_percent', 0)
    put('class/drm/card0/device/hwmon/hwmon1/temp1_input', 81000)
    put('class/drm/card0/device/hwmon/hwmon1/power1_average', 0)
    put('class/drm/card0-eDP-1/status', 'connected')
    put('pci.ids', fixture('pci.ids'))

    expect(findGpus(sys, join(sys, 'pci.ids')).map(readGpu)).toEqual([
      {
        name: 'AMD Radeon R2/R3/R4/R5 Graphics',
        usage: 0,
        memoryUsed: null,
        memoryTotal: null,
        celsius: 81,
        watts: null,
      },
    ])
  })
})
