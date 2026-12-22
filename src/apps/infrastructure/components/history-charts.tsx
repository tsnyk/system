'use client'

import { format } from 'date-fns'
import { useMemo, useState } from 'react'

import type { HistoryPoint } from '../types'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

import { formatCelsius, formatMemory, formatPercent, formatRate } from '../format'
import { niceMax, perMinute } from './chart-data'
import { LineChart } from './line-chart'
import { Disclosure, TableBox } from './parts'

type Measure = Exclude<keyof HistoryPoint, 'at'>

export function HistoryCharts({
  history,
  memoryTotal,
  hasGpu,
}: {
  history: HistoryPoint[]
  memoryTotal: number
  hasGpu: boolean
}) {
  const [tableOpen, setTableOpen] = useState(false)
  const { points, celsiusMax, rateMax } = useMemo(() => {
    const of = (measure: Measure) =>
      history.map((entry) => ({ time: Date.parse(entry.at), value: entry[measure] }))
    return {
      points: {
        cpu: of('cpu'),
        gpu: of('gpu'),
        memory: of('memory'),
        celsius: of('celsius'),
        receiveRate: of('receiveRate'),
        sendRate: of('sendRate'),
      },
      celsiusMax: niceMax(
        history.map(({ celsius }) => celsius),
        100,
      ),
      // Both directions share one scale, so the two charts can be compared.
      rateMax: niceMax(
        history.flatMap(({ receiveRate, sendRate }) => [receiveRate, sendRate]),
        10_000,
      ),
    }
  }, [history])
  // A machine without GPU readings gets no empty chart.
  const showGpu = hasGpu && history.some(({ gpu }) => gpu !== null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Last hour</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="grid gap-x-8 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
          <LineChart title="CPU usage" points={points.cpu} max={100} format={formatPercent} />
          {showGpu && (
            <LineChart title="GPU usage" points={points.gpu} max={100} format={formatPercent} />
          )}
          <LineChart
            title="Memory used"
            points={points.memory}
            max={memoryTotal || 1}
            format={formatMemory}
          />
          <LineChart
            title="Temperature"
            points={points.celsius}
            max={celsiusMax}
            format={formatCelsius}
          />
          <LineChart
            title="Network, received"
            points={points.receiveRate}
            max={rateMax}
            format={formatRate}
          />
          <LineChart
            title="Network, sent"
            points={points.sendRate}
            max={rateMax}
            format={formatRate}
          />
        </div>
        <Disclosure summary="Show as a table" onOpenChange={setTableOpen}>
          {tableOpen && (
            <TableBox label="Last hour, one row per minute" className="max-h-96">
              <thead className="sticky top-0 bg-card">
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">CPU</th>
                  {showGpu && <th scope="col">GPU</th>}
                  <th scope="col">Memory</th>
                  <th scope="col">Temperature</th>
                  <th scope="col">Received</th>
                  <th scope="col">Sent</th>
                </tr>
              </thead>
              <tbody>
                {perMinute(history).map((entry) => (
                  <tr key={Math.floor(Date.parse(entry.at) / 60_000)}>
                    <th scope="row">{format(new Date(entry.at), 'HH:mm')}</th>
                    <td>{formatPercent(entry.cpu)}</td>
                    {showGpu && <td>{formatPercent(entry.gpu)}</td>}
                    <td>{formatMemory(entry.memory)}</td>
                    <td>{formatCelsius(entry.celsius)}</td>
                    <td>{formatRate(entry.receiveRate)}</td>
                    <td>{formatRate(entry.sendRate)}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          )}
        </Disclosure>
      </CardContent>
    </Card>
  )
}
