import { describe, expect, it } from 'vitest'

import { parseSmart, smartProblem } from '../../../helpers/infrastructure/lib/smart.mjs'
import { fixture } from './helper-fixtures'

const NOW = '2026-12-22T04:45:52.990Z'
const hdd = () => JSON.parse(fixture('smart-hdd.json'))
const attribute = (json: ReturnType<typeof hdd>, id: number) =>
  json.ata_smart_attributes.table.find((item: { id: number }) => item.id === id)

describe('SMART', () => {
  it('reads a healthy hard disk; a single cable error in years is no warning', () => {
    const smart = parseSmart(hdd(), NOW)!
    expect(smart).toMatchObject({
      checkedAt: NOW,
      passed: true,
      warnings: [],
      powerOnHours: 41215,
      powerCycles: 5343,
      wearPercent: null,
    })
    expect(smart.attributes[0]).toEqual({
      id: 5,
      name: 'Reallocated Sector Ct',
      value: 200,
      worst: 200,
      threshold: 140,
      raw: '0',
      failing: false,
    })
  })

  it('warns about damage and a failing drive', () => {
    const json = hdd()
    json.smart_status.passed = false
    attribute(json, 5).raw = { value: 8, string: '8' }
    attribute(json, 197).raw = { value: 1, string: '1' }
    attribute(json, 9).when_failed = 'now'
    expect(parseSmart(json, NOW)!.warnings).toEqual([
      'The drive expects to fail soon',
      '8 reallocated sectors',
      'Power On Hours is below its limit',
      '1 sector waiting to be reallocated',
    ])
  })

  it('reads the wear of SSDs', () => {
    const json = hdd()
    json.rotation_rate = 0
    json.ata_smart_attributes.table.push({ id: 231, name: 'SSD_Life_Left', value: 88 })
    expect(parseSmart(json, NOW)!.wearPercent).toBe(12)
  })

  it('reads NVMe drives', () => {
    const smart = parseSmart(JSON.parse(fixture('smart-nvme.json')), NOW)!
    expect(smart).toMatchObject({ celsius: 38, wearPercent: 4, warnings: ['2 media errors'] })
    expect(smart.attributes.map(({ name }: { name: string }) => name)).not.toContain(
      'Temperature sensors',
    )
  })

  it('says why there is nothing', () => {
    const message = (string: string) => ({ smartctl: { messages: [{ string }] } })
    expect(parseSmart({ smartctl: { exit_status: 0 } }, NOW)).toBeNull()
    expect(smartProblem({}, 3)).toBe('asleep')
    expect(smartProblem(message('open failed: Operation not permitted'), 2)).toMatch(/permission/)
    expect(smartProblem({}, 0)).toBe('not supported')
  })
})
