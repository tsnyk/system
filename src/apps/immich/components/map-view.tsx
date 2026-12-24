'use client'

import 'maplibre-gl/dist/maplibre-gl.css'

import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibre,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl'
import { useTheme } from 'next-themes'
import { useEffect, useRef, useState } from 'react'

import { ArchiveIcon, HeartIcon, MapPinIcon, UsersIcon, XIcon } from '@/components/icons'
import { ErrorState } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Toggle } from '@/components/ui/toggle'

import { formatCount } from '../format'
import { dataUrl, thumbnailSrc } from '../href'
import type { MapMarker } from '../server/map'
import type { SearchPage } from '../types'
import { assetToTile, type GridAsset } from './timeline/photo-grid'
import { PhotoSet } from './timeline/photo-set'
import { postJson, useData } from './use-data'

// The library's own address for its worker does not survive bundling. This is a copy of the file, kept in
// step with the package by tests/unit/immich/map.test.ts.
setWorkerUrl('/maplibre/worker.js')

const SOURCE = 'photos'
/** Enough to look through; the server takes no more at once. */
const MAX_SHOWN = 250

export interface MapViewProps {
  lightStyle: string
  darkStyle: string
  partners: boolean
  /** Where to start, from the address; otherwise every photo is in view. */
  start: { lat: number; lon: number } | null
}

type Chosen = { ids: string[]; total: number }

/** All photos with a place. Photos close to each other are one circle; a click shows them below. */
export default function MapView({ lightStyle, darkStyle, partners, start }: MapViewProps) {
  const [filters, setFilters] = useState({
    favorites: false,
    archived: false,
    partners: false,
    from: '',
    to: '',
  })
  const flag = (on: boolean) => (on ? '1' : undefined)
  const markers = useData<MapMarker[]>(
    dataUrl('markers', {
      favorites: flag(filters.favorites),
      archived: flag(filters.archived),
      partners: flag(filters.partners),
      from: filters.from,
      to: filters.to,
    }),
  )
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const change = (next: Partial<typeof filters>) => {
    setChosen(null)
    setFilters((now) => ({ ...now, ...next }))
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle
          variant="outline"
          pressed={filters.favorites}
          onPressedChange={(favorites) => change({ favorites })}
        >
          <HeartIcon /> Favorites
        </Toggle>
        <Toggle
          variant="outline"
          pressed={filters.archived}
          onPressedChange={(archived) => change({ archived })}
        >
          <ArchiveIcon /> With archive
        </Toggle>
        {partners && (
          <Toggle
            variant="outline"
            pressed={filters.partners}
            onPressedChange={(on) => change({ partners: on })}
          >
            <UsersIcon /> With partners
          </Toggle>
        )}
        <label className="flex min-w-0 items-center gap-2 text-sm">
          From
          <Input
            type="date"
            className="w-auto"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => change({ from: event.target.value })}
          />
        </label>
        <label className="flex min-w-0 items-center gap-2 text-sm">
          To
          <Input
            type="date"
            className="w-auto"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => change({ to: event.target.value })}
          />
        </label>
        <span role="status" className="ml-auto text-sm text-muted-foreground">
          {markers.data
            ? formatCount(markers.data.length, 'photo') + ' with a place'
            : markers.loading && <Spinner />}
        </span>
      </div>
      {markers.error && (
        <ErrorState
          title="The places could not be loaded"
          description={markers.error}
          action={<Button onClick={markers.reload}>Try again</Button>}
        />
      )}
      <MapCanvas
        lightStyle={lightStyle}
        darkStyle={darkStyle}
        start={start}
        markers={markers.data}
        small={chosen !== null}
        onChoose={setChosen}
      />
      {chosen && <ChosenPhotos chosen={chosen} onClose={() => setChosen(null)} />}
    </>
  )
}

function MapCanvas({
  lightStyle,
  darkStyle,
  start,
  markers,
  small,
  onChoose,
}: {
  lightStyle: string
  darkStyle: string
  start: MapViewProps['start']
  markers: MapMarker[] | null
  small: boolean
  onChoose: (chosen: Chosen) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre | null>(null)
  const dark = useTheme().resolvedTheme === 'dark'
  const [failed, setFailed] = useState(false)
  const [tilesMissing, setTilesMissing] = useState(false)
  const choose = useRef(onChoose)
  useEffect(() => {
    choose.current = onChoose
  })
  // What the map is made with; later changes are applied to it below.
  const first = useRef({ dark, start, style: dark ? darkStyle : lightStyle })
  const latest = useRef<MapMarker[]>([])
  const placed = useRef(start !== null)

  useEffect(() => {
    if (!container.current) return
    const { start, style } = first.current
    let instance: MapLibre
    try {
      instance = new MapLibre({
        container: container.current,
        style,
        center: start ? [start.lon, start.lat] : [0, 25],
        zoom: start ? 13 : 1,
        maxZoom: 19,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: false,
        // The tile server learns which part of the map is looked at, but not from which page.
        transformRequest: (url) => ({ url, referrerPolicy: 'no-referrer' }),
      })
    } catch {
      queueMicrotask(() => setFailed(true))
      return
    }
    map.current = instance
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    instance.addControl(new AttributionControl({ compact: true }))
    instance.on('error', () => {
      if (!instance.isStyleLoaded()) setTilesMissing(true)
    })
    // Also after another style was set, which removes every source.
    instance.on('style.load', () => {
      setTilesMissing(false)
      addPhotos(instance, latest.current)
    })
    const drawn = new Map<string, Marker>()
    const draw = () => drawMarkers(instance, drawn, (value) => choose.current(value))
    instance.on('render', () => {
      if (instance.getSource(SOURCE) && instance.isSourceLoaded(SOURCE)) draw()
    })
    return () => {
      map.current = null
      for (const marker of drawn.values()) marker.remove()
      instance.remove()
    }
  }, [])

  useEffect(() => {
    if (first.current.dark === dark) return
    first.current.dark = dark
    map.current?.setStyle(dark ? darkStyle : lightStyle, { diff: false })
  }, [dark, darkStyle, lightStyle])

  useEffect(() => {
    if (!markers) return
    latest.current = markers
    const source = map.current?.getSource<GeoJSONSource>(SOURCE)
    if (source) source.setData(toGeoJson(markers))
    if (placed.current || markers.length === 0) return
    placed.current = true
    const bounds = new LngLatBounds()
    for (const { lon, lat } of markers) bounds.extend([lon, lat])
    map.current?.fitBounds(bounds, { padding: 64, maxZoom: 12, animate: false })
  }, [markers])

  if (failed) {
    return (
      <ErrorState
        title="The map cannot be drawn"
        description="This browser has no WebGL, or it is turned off."
      />
    )
  }
  return (
    <div className="relative">
      <div
        ref={container}
        role="region"
        aria-label="Map of your photos"
        className={
          (small
            ? 'h-[45dvh]'
            : 'h-[calc(100dvh-11rem-var(--bar-top,5rem)-var(--bar-bottom,0rem))]') +
          ' min-h-80 overflow-hidden rounded-[18px] bg-muted ring-1 ring-foreground/8 [&_.maplibregl-ctrl-group_button]:size-10'
        }
      />
      {tilesMissing && (
        <p
          role="alert"
          className="glass absolute inset-x-3 bottom-3 rounded-xl px-4 py-3 text-center text-sm"
        >
          The map itself could not be loaded from its server. Your photos are not affected.
        </p>
      )}
      {markers?.length === 0 && (
        <p className="glass pointer-events-none absolute inset-0 m-auto flex h-fit w-fit max-w-[90%] items-center gap-2 rounded-xl px-4 py-3 text-sm">
          <MapPinIcon className="size-4" /> No photos with a place here.
        </p>
      )}
    </div>
  )
}

const toGeoJson = (markers: MapMarker[]): Parameters<GeoJSONSource['setData']>[0] => ({
  type: 'FeatureCollection',
  features: markers.map(({ id, lat, lon }) => ({
    type: 'Feature',
    properties: { id },
    geometry: { type: 'Point', coordinates: [lon, lat] },
  })),
})

function addPhotos(map: MapLibre, markers: MapMarker[]) {
  if (map.getSource(SOURCE)) return
  map.addSource(SOURCE, {
    type: 'geojson',
    data: toGeoJson(markers),
    cluster: true,
    clusterRadius: 60,
    // Above the largest zoom, so photos from the same spot always stay together.
    clusterMaxZoom: 20,
    maxzoom: 21,
    clusterProperties: {
      cover: [
        ['coalesce', ['accumulated'], ['get', 'cover']],
        ['get', 'id'],
      ],
    },
  })
  // Draws nothing, but without a layer the map would not work out the groups.
  map.addLayer({
    id: SOURCE,
    type: 'circle',
    source: SOURCE,
    paint: { 'circle-radius': 1, 'circle-opacity': 0 },
  })
}

/** Keeps one element per photo or group in view. */
function drawMarkers(
  map: MapLibre,
  drawn: Map<string, Marker>,
  onChoose: (chosen: Chosen) => void,
) {
  const seen = new Set<string>()
  for (const { geometry, properties } of map.querySourceFeatures(SOURCE)) {
    if (geometry.type !== 'Point') continue
    const count = Number(properties.point_count ?? 1)
    const cover = String(properties.cover ?? properties.id)
    const key = `${properties.cluster_id ?? 'one'}:${cover}:${count}`
    if (seen.has(key)) continue
    seen.add(key)
    if (drawn.has(key)) continue
    const element = markerElement(cover, count, async () => {
      if (!properties.cluster) return onChoose({ ids: [cover], total: 1 })
      const leaves = await map
        .getSource<GeoJSONSource>(SOURCE)
        ?.getClusterLeaves(properties.cluster_id, MAX_SHOWN, 0)
        .catch(() => null)
      if (leaves) {
        onChoose({ ids: leaves.map((leaf) => String(leaf.properties?.id)), total: count })
      }
    })
    const [lon, lat] = geometry.coordinates
    drawn.set(key, new Marker({ element }).setLngLat([lon, lat]).addTo(map))
  }
  for (const [key, marker] of drawn) {
    if (seen.has(key)) continue
    marker.remove()
    drawn.delete(key)
  }
}

export function markerElement(cover: string, count: number, onClick: () => void): HTMLElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', count === 1 ? 'Show 1 photo' : `Show ${count} photos`)
  button.className =
    'size-12 cursor-pointer rounded-full border-2 border-white bg-muted shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-ring'
  const image = document.createElement('img')
  image.src = thumbnailSrc(cover)
  image.alt = ''
  image.loading = 'lazy'
  image.draggable = false
  image.className = 'size-full rounded-full object-cover'
  button.append(image)
  if (count > 1) {
    const badge = document.createElement('span')
    badge.textContent = count > 999 ? '999+' : String(count)
    badge.className =
      'absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums'
    button.append(badge)
  }
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    onClick()
  })
  return button
}

function ChosenPhotos({ chosen, onClose }: { chosen: Chosen; onClose: () => void }) {
  const [state, setState] = useState<{
    chosen: Chosen
    items: GridAsset[]
    error: string | null
  } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    postJson<SearchPage>(dataUrl('photos'), { ids: chosen.ids }, controller.signal)
      .then((page) => setState({ chosen, items: page.assets.items.map(assetToTile), error: null }))
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState({ chosen, items: [], error: error.message })
      })
    heading.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return () => controller.abort()
  }, [chosen])
  const ready = state?.chosen === chosen ? state : null
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 ref={heading} className="type-section">
          {formatCount(chosen.total, 'photo')} here
          {chosen.total > chosen.ids.length && (
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              (the first {chosen.ids.length}; zoom in for the others)
            </span>
          )}
        </h2>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      {!ready ? (
        <Spinner className="mx-auto my-8 size-6" />
      ) : ready.error ? (
        <p role="alert" className="text-destructive">
          {ready.error}
        </p>
      ) : (
        <PhotoSet
          key={chosen.ids.join()}
          items={ready.items}
          empty={<p className="text-muted-foreground">Nothing is left here.</p>}
        />
      )}
    </section>
  )
}
