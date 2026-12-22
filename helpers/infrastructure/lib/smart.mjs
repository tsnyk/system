/** Turns the JSON of `smartctl -j -i -H -A` into the `smart` part of a drive. */

/** ATA attributes that count damage: any value above 0 is worth a look. */
const DAMAGE = {
  5: ['reallocated sector', 'reallocated sectors'],
  10: ['failed attempt to start spinning', 'failed attempts to start spinning'],
  187: ['uncorrectable error', 'uncorrectable errors'],
  197: ['sector waiting to be reallocated', 'sectors waiting to be reallocated'],
  198: ['unreadable sector', 'unreadable sectors'],
  199: ['transfer error (check the cable)', 'transfer errors (check the cable)'],
}
/** A few of these over the years are normal, and the count never goes down again. */
const CABLE_ERRORS = 199
/** ATA attributes of SSDs whose value counts down from 100 to 0. */
const WEAR = [231, 233, 177, 202, 173]

export function parseSmart(json, checkedAt) {
  const nvme = json.nvme_smart_health_information_log
  const table = json.ata_smart_attributes?.table ?? []
  const passed = json.smart_status?.passed ?? null
  if (passed === null && !nvme && !table.length) return null

  const attributes = nvme ? nvmeAttributes(nvme) : table.map(ataAttribute)
  return {
    checkedAt,
    passed,
    warnings: [
      ...(passed === false ? ['The drive expects to fail soon'] : []),
      ...(nvme ? nvmeWarnings(nvme) : ataWarnings(attributes)),
      ...(json.scsi_grown_defect_list > 0
        ? [count(json.scsi_grown_defect_list, ['grown defect', 'grown defects'])]
        : []),
    ],
    celsius: json.temperature?.current || null,
    powerOnHours: json.power_on_time?.hours ?? null,
    powerCycles: json.power_cycle_count ?? null,
    wearPercent: nvme ? (nvme.percentage_used ?? null) : ataWear(json, table),
    attributes,
  }
}

function ataAttribute({ id, name, value, worst, thresh, raw, when_failed }) {
  return {
    id,
    name: name.replaceAll('_', ' '),
    value: value ?? null,
    worst: worst ?? null,
    threshold: thresh ?? null,
    raw: String(raw?.string ?? raw?.value ?? ''),
    failing: when_failed === 'now',
  }
}

function ataWarnings(attributes) {
  return attributes.flatMap(({ id, name, raw, failing }) => {
    const damage = DAMAGE[id] ? Number.parseInt(raw, 10) : 0
    if (damage >= (id === CABLE_ERRORS ? 10 : 1)) return [count(damage, DAMAGE[id])]
    return failing ? [`${name} is below its limit`] : []
  })
}

function ataWear(json, table) {
  // 0 rpm is how drives without spinning parts report themselves.
  if (json.rotation_rate !== 0) return null
  for (const id of WEAR) {
    const value = table.find((attribute) => attribute.id === id)?.value
    if (value >= 0 && value <= 100) return 100 - value
  }
  return null
}

function nvmeAttributes(log) {
  return Object.entries(log)
    .filter(([, value]) => typeof value === 'number')
    .map(([name, value]) => ({
      id: null,
      name: name.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()),
      value: null,
      worst: null,
      threshold: null,
      raw: String(value),
      failing: name === 'critical_warning' && value > 0,
    }))
}

function nvmeWarnings(log) {
  const warnings = []
  if (log.critical_warning > 0) warnings.push('The drive reports a critical problem')
  if (log.media_errors > 0) warnings.push(count(log.media_errors, ['media error', 'media errors']))
  if (log.available_spare < log.available_spare_threshold) warnings.push('Few spare blocks left')
  if (log.percentage_used >= 100) warnings.push('Rated life used up')
  return warnings
}

const count = (number, [one, many]) => `${number} ${number === 1 ? one : many}`

/** Why there is no SMART data, in words for the owner. */
export function smartProblem(json, code) {
  if (code === 3) return 'asleep'
  const text = (json?.smartctl?.messages ?? []).map(({ string }) => string).join(' ')
  if (/permission denied|not permitted/i.test(text)) return 'no permission to ask the drive'
  if (/no such (file|device)/i.test(text)) return 'drive not found'
  return 'not supported'
}
