'use client'

// Travel — brutalist continent bars and the real interactive globe, driven by
// a manual year slider plus a Play/Stop timer (nextPlayState). Play starts on
// its own once the map scrolls into view and loops through every year,
// pausing off screen and resuming on return; Stop or the slider takes control
// until Play re-arms the same in-view loop. Under reduced motion (and without
// JS) nothing auto-plays — the slider is the control, and Play is a single
// manual pass that stops at the last year, as always.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import {
  buildContinentBars,
  countriesUpTo,
  nextPlayState,
  yearBounds,
  type Country,
  type FlightRoute,
} from '@/lib/content/travel'
import { prefersReducedMotion } from '@/components/travel/globe-timing'
import { BinaryRule } from './BinaryRule'
import { CountUp } from './CountUp'
import { useInView } from './useInView'
import { useVisible } from './useVisible'

function GlobePlaceholder() {
  return (
    <div className="travel-map-cap" style={{ padding: 'var(--s-7) 0', textAlign: 'center' }}>
      Loading globe…
    </div>
  )
}

const TravelMap = dynamic(
  () => import('@/components/travel/TravelMap').then((mod) => mod.TravelMap),
  { ssr: false, loading: GlobePlaceholder }
)

// Mount the globe chunk while the frame is still this far below the fold, so
// it and its geography have loaded by the time the draw-in starts.
const GLOBE_PRELOAD_MARGIN = '0px 0px 600px 0px'

interface TravelProps {
  totalCountries: number
  totalContinents: number
  countries: Country[]
  flightRoutes: FlightRoute[]
  totalFlights: number
}

const PLAY_INTERVAL_MS = 260

export function Travel({
  totalCountries,
  totalContinents,
  countries,
  flightRoutes,
  totalFlights,
}: TravelProps) {
  const [showFlights, setShowFlights] = useState(true)
  const [min, max] = yearBounds(countries)
  const [year, setYear] = useState(max)
  // Whether playback is wanted. Armed from the start when motion is allowed
  // (the auto-loop); the slider and Stop clear it, Play sets it.
  const [loops] = useState(() => !prefersReducedMotion())
  const [wantsPlay, setWantsPlay] = useState(loops)
  const { ref: listRef, inView: listInView } = useInView<HTMLUListElement>()
  const { ref: mapRef, inView: mapInView } = useInView<HTMLDivElement>()
  const { ref: mapNearRef, inView: mapNear } = useInView<HTMLDivElement>(GLOBE_PRELOAD_MARGIN)
  const { ref: mapVisRef, visible: mapVisible } = useVisible<HTMLDivElement>()
  // Both hooks watch the same wrap element: one for the preload margin, one
  // for exact on-screen visibility that drives the auto-loop.
  const setMapWrapRefs = useCallback(
    (el: HTMLDivElement | null) => {
      mapNearRef.current = el
      mapVisRef.current = el
    },
    [mapNearRef, mapVisRef]
  )

  // The loop only runs while the map is on screen; a reduced-motion visitor's
  // manual Play has no loop to pause.
  const playing = wantsPlay && (!loops || mapVisible)

  const bars = buildContinentBars(countries, year)
  const visible = countriesUpTo(countries, year)
  const continentsVisible = new Set(visible.map((c) => c.continent)).size
  const newThisYear = countries.filter((c) => c.firstVisited === year)

  useEffect(() => {
    if (!playing) return
    const id = setTimeout(() => {
      if (year < max) setYear(year + 1)
      else if (loops) setYear(min)
      else setWantsPlay(false)
    }, PLAY_INTERVAL_MS)
    return () => clearTimeout(id)
  }, [playing, loops, year, min, max])

  return (
    <section id="travel" className="travel section">
      <BinaryRule seed={33} />
      <div className="travel-head">
        <span className="ds-eyebrow">Travel</span>
        <h2 className="travel-title">
          {visible.length}
          {year === max ? '+' : ''} countries.
          <br />
          {continentsVisible} continents.
        </h2>
        <p className="travel-blurb">
          Less box-checking, more discomfort on purpose. Travel built my tolerance for ambiguity
          and for solving problems other people&apos;s ways.
        </p>
      </div>

      <div className="travel-grid">
        <ul ref={listRef} className={`continent-list${listInView ? ' is-in' : ''}`}>
          {bars.map((c, i) => (
            <li key={c.name} className="continent-row">
              <span className="continent-name">{c.name}</span>
              <span className="continent-bar">
                <span
                  className="continent-fill"
                  style={{ '--p': c.pct / 100, '--i': i } as CSSProperties}
                />
              </span>
              <span className="continent-count">
                <CountUp value={c.count} active={listInView} />
              </span>
            </li>
          ))}
        </ul>

        <div className="scrub">
          <span className="ds-eyebrow">Scrub the years</span>
          {/* Silenced while the loop is playing — otherwise it would announce
              41 years in a few seconds. */}
          <div className="scrub-year" aria-live={playing ? 'off' : 'polite'}>
            {year}
          </div>
          <div className="scrub-manual">
            <input
              type="range"
              min={min}
              max={max}
              step={1}
              value={year}
              onChange={(e) => {
                setWantsPlay(false)
                setYear(Number(e.target.value))
              }}
              aria-label="Show countries first visited up to this year"
            />
            <button
              type="button"
              className="travel-map-toggle"
              aria-pressed={playing}
              onClick={() => {
                const next = nextPlayState({ year, playing }, min, max)
                setYear(next.year)
                setWantsPlay(next.playing)
              }}
            >
              <span aria-hidden="true">{playing ? '■' : '▶'}</span> {playing ? 'Stop' : 'Play'}
            </button>
          </div>
          <span className="scrub-stat">
            <b>{visible.length}</b> countries · <b>{continentsVisible}</b> continents · by {year}
          </span>
          <div className="scrub-new">
            {newThisYear.length > 0 ? (
              newThisYear.map((c) => (
                <span key={c.id} className="scrub-chip">
                  {c.name}
                </span>
              ))
            ) : (
              <span className="scrub-chip is-muted">none that year</span>
            )}
          </div>
        </div>
      </div>

      <div className="travel-map-wrap" ref={setMapWrapRefs}>
        <div className="travel-map-head">
          <span className="ds-eyebrow">The map · drag or use arrow keys</span>
          <button
            type="button"
            className={`travel-map-toggle ${showFlights ? 'is-active' : ''}`}
            onClick={() => setShowFlights((s) => !s)}
          >
            Flight history
          </button>
        </div>
        <div className="travel-map-frame" ref={mapRef}>
          {/* Still mounted a screen early, so the globe and its geography
              have loaded before the map draws in and the loop can start. */}
          {mapNear ? (
            <TravelMap
              countries={countries}
              flightRoutes={flightRoutes}
              showFlights={showFlights}
              selectedYear={year}
              drawIn={mapInView}
            />
          ) : (
            <GlobePlaceholder />
          )}
        </div>
        <p className="travel-map-cap">
          {/* All-time total, independent of the year above — the stage
              tracks `year`, this caption describes the whole dataset. */}
          All-time: {totalCountries} countries across {totalContinents} continents
          {showFlights ? ` · ${totalFlights} flights` : ''}
        </p>
      </div>
    </section>
  )
}
