import { useEffect, useState } from 'react'
import { divIcon } from 'leaflet'
import type { LeafletKeyboardEvent } from 'leaflet'
import { MapContainer, Marker, ScaleControl, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet'
import { LocateFixed, MapPin, Navigation, SquareDashed } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { isDemoMode } from '../../services/api'
import type { Community } from '../../types/api'
import { number, statusColors, statuses } from '../Dashboard/format'

// Geographic context: the verified Tawila coordinate supplied by the live backend.
// This does not assign a location to any anonymous/null-coordinate demo community.
const CENTER: [number, number] = [13.51573, 24.86526]

function MapTools() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return <button className="map-reset" onClick={() => map.setView(CENTER, 10)} aria-label="Return to Tawila region"><LocateFixed size={18} /></button>
}

interface Props { communities: Community[]; selected: string; onSelect: (id: string) => void; delay: number }

export function CommunityMap({ communities, selected, onSelect, delay }: Props) {
  const [tileError, setTileError] = useState(false)
  const [tileVersion, setTileVersion] = useState(0)
  const selectedCommunity = communities.find((community) => community.id === selected) ?? communities[0]
  const mapped = communities.flatMap((community, index) => community.latitude !== null && community.longitude !== null
    ? [{ community, index, position: [community.latitude, community.longitude] as [number, number] }] : [])

  return <section className="panel map-panel" id="map" aria-labelledby="map-title">
    <div className="panel-heading"><div><span className="eyebrow"><MapPin size={14} /> COMMUNITIES AND THEIR NEEDS</span><h2 id="map-title">A place. And the people within it.</h2></div><span className="small-badge">Response +{delay}h</span></div>
    <div className="geography-layout">
      <div className="map-canvas" role="region" aria-label="Interactive Tawila map; only communities with verified coordinates are plotted">
        <MapContainer center={CENTER} zoom={10} zoomControl={false} scrollWheelZoom={false} minZoom={6} maxZoom={16}>
          <TileLayer key={tileVersion} url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            eventHandlers={{ tileerror: () => setTileError(true) }} />
          <ZoomControl position="topright" />
          <ScaleControl position="bottomleft" imperial={false} />
          <MapTools />
          {mapped.map(({ community, position, index }) => <Marker key={community.id} position={position}
            title={`${community.name}: ${statuses[community.status]}. Select for community details.`}
            icon={divIcon({
              className: `community-map-marker marker-${community.status} ${community.id === selectedCommunity?.id ? 'marker-selected' : ''}`,
              // Static markup and internal numeric index only; backend text is rendered by React below.
              html: `<span class="marker-pin"><span>${String(index + 1).padStart(2, '0')}</span></span>`,
              iconSize: [40, 52], iconAnchor: [20, 52], tooltipAnchor: [0, 0],
            })}
            eventHandlers={{ click: () => onSelect(community.id), keydown: (event: LeafletKeyboardEvent) => {
              if (event.originalEvent.key === 'Enter' || event.originalEvent.key === ' ') {
                event.originalEvent.preventDefault()
                event.originalEvent.stopPropagation()
                onSelect(community.id)
              }
            } }}>
            <Tooltip key={community.id === selectedCommunity?.id ? 'selected' : 'hover'} direction="bottom" opacity={1} permanent={community.id === selectedCommunity?.id} className="community-tooltip"><strong>{community.name}</strong><span>{statuses[community.status]} · {number(community.unmet_person_days)} unmet person-days</span></Tooltip>
          </Marker>)}
        </MapContainer>
        <div className="map-context"><span className="eyebrow">NORTH DARFUR / SUDAN</span><strong>Tawila</strong><small>{mapped.length ? 'Verified geographic context' : 'Geographic context · no community locations supplied'}</small></div>
        <div className="map-north" aria-hidden="true"><Navigation size={15} /><span>N</span></div>
        {tileError && <div className="tile-notice" role="status"><strong>Some map tiles are unavailable.</strong> The geographic layer needs an internet connection. All community results remain available beside it. <button onClick={() => { setTileError(false); setTileVersion((version) => version + 1) }}>Retry map</button></div>}
        <div className="map-legend">{(['adequate', 'warning', 'critical'] as const).map((status) => <span key={status}><i style={{ background: statusColors[status] }} />{statuses[status]}</span>)}</div>
      </div>
      <div className="community-status-panel">
        <div className="schematic-heading"><SquareDashed size={16} /><div><strong>The four-community model</strong><p>A schematic, not a geographic layout.</p></div></div>
        <div className="community-status-grid" role="group" aria-label="All community statuses">
          {communities.map((community, index) => {
            const located = community.latitude !== null && community.longitude !== null
            return <button key={community.id} onClick={() => onSelect(community.id)} className={`community-status-card ${community.id === selectedCommunity?.id ? 'selected' : ''} ${located ? 'located-site' : 'schematic-site'}`} aria-pressed={community.id === selectedCommunity?.id} aria-label={`${community.name} — ${statuses[community.status]}`}>
              <span className="community-card-head"><span className="community-order">{String(index + 1).padStart(2, '0')}</span><small>{located ? <><MapPin size={11} /> Located on map</> : <><SquareDashed size={11} /> {isDemoMode ? 'Demo community' : 'Hypothetical site'}</>}</small></span>
              <span className="community-card-name">{community.name}</span>
              <span className={`status status-${community.status}`}><i style={{ background: statusColors[community.status] }} />{statuses[community.status]}</span>
              <span className="community-card-population">{number(community.population)} people <span>{number(community.inventory_units)} modelled rations at +72h</span></span>
              {!located && <small className="coordinate-note">No coordinates · not plotted</small>}
            </button>
          })}
        </div>
        {!communities.length && <div className="empty-state">Community results will appear here.</div>}
      </div>
    </div>
    <div className="community-snapshot"><strong>Community conditions shown at +72 hours.</strong><span>After arrivals, before hourly demand. Red: unmet demand this hour. Amber: a shortage in the next 24 hours. Green: neither. Adequate at +72h does not mean no earlier shortage: cumulative unmet person-days retain all shortages over the full 168-hour horizon.</span></div>
    {mapped.length < communities.length && <p className="map-missing">Some communities have no verified coordinates and are shown only in the schematic. No routes or population movements are inferred.</p>}
    {selectedCommunity ? <div className="community-details">
      <div className="community-detail-title"><span className="eyebrow">SELECTED COMMUNITY</span><h3>{selectedCommunity.name}</h3><span className={`status status-${selectedCommunity.status}`}>{statuses[selectedCommunity.status]}</span><small>{isDemoMode ? 'Illustrative community · demo data' : 'Modelled community conditions'}</small></div>
      <dl className="detail-grid">
        <div><dt>Population</dt><dd>{number(selectedCommunity.population)}</dd></div>
        <div><dt>Inventory at +72h</dt><dd>{number(selectedCommunity.inventory_units)} <small>rations</small></dd></div>
        <div><dt>7-day demand</dt><dd>{selectedCommunity.projected_demand_units == null ? 'Not supplied' : number(selectedCommunity.projected_demand_units)} <small>{selectedCommunity.projected_demand_units == null ? '' : 'rations'}</small></dd></div>
        <div><dt>First shortage</dt><dd>{selectedCommunity.time_to_shortage_hours == null ? 'None in horizon' : `+${number(selectedCommunity.time_to_shortage_hours)}h`} <small>from start</small></dd></div>
        <div><dt>Modelled allocation</dt><dd>{number(selectedCommunity.allocated_units)} <small>person-day rations</small></dd></div>
        <div><dt>Unmet assistance</dt><dd>{number(selectedCommunity.unmet_person_days)} <small>person-days</small></dd></div>
      </dl>
      {selectedCommunity.status === 'adequate' && selectedCommunity.unmet_person_days > 0 && <p className="recovery-note">{selectedCommunity.time_to_shortage_hours !== null && selectedCommunity.time_to_shortage_hours < 72 ? 'Adequate at +72h, with earlier simulated unmet need.' : 'Adequate at +72h is a snapshot, not a guarantee for the whole horizon.'} The seven-day total is {number(selectedCommunity.unmet_person_days)} unmet person-days; it includes all deficits before and after the status snapshot.</p>}
      <p className="modelled-note">Supply figures are modelled person-day food rations, not verified inventory measurements.</p>
    </div> : <div className="empty-state">Community details will appear when a scenario is available.</div>}
  </section>
}
