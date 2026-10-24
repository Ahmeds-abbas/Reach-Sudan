import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet'
import { LocateFixed, MapPin } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { DEMO_EVALUATION_HOUR, illustrativePositions } from '../../data/mockScenario'
import { isDemoMode } from '../../services/api'
import type { Community } from '../../types/api'
import { number, statusColors, statuses } from '../Dashboard/format'

const CENTER: [number, number] = [13.53, 24.88]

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
  const selectedCommunity = communities.find((c) => c.id === selected) ?? communities[0]
  const mapped = communities.flatMap((community) => {
    const position: [number, number] | undefined = community.latitude !== null && community.longitude !== null
      ? [community.latitude, community.longitude] : isDemoMode ? illustrativePositions[community.id] : undefined
    return position ? [{ community, position }] : []
  })

  return <section className="panel map-panel" id="map" aria-labelledby="map-title">
    <div className="panel-heading"><div><span className="eyebrow"><MapPin size={13} /> OPERATIONAL PICTURE</span><h2 id="map-title">Tawila, North Darfur <span className="subtle">/ Sudan</span></h2></div><span className="small-badge">Response +{delay}h</span></div>
    <div className="map-canvas" role="region" aria-label="Interactive map of illustrative communities around Tawila">
      <MapContainer center={CENTER} zoom={10} zoomControl={false} scrollWheelZoom={false} minZoom={5} maxZoom={16}>
        <TileLayer key={tileVersion} url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          eventHandlers={{ tileerror: () => setTileError(true) }} />
        <ZoomControl position="topright" />
        <MapTools />
        {mapped.map(({ community, position }) => <CircleMarker key={community.id} center={position} radius={community.id === selected ? 15 : 10}
          pathOptions={{ color: community.id === selected ? '#fff3d9' : statusColors[community.status], weight: community.id === selected ? 3 : 2, fillColor: statusColors[community.status], fillOpacity: 0.85 }}
          eventHandlers={{ click: () => onSelect(community.id) }}>
          <Tooltip direction="top" offset={[0, -12]} permanent className="community-tooltip">{community.name}<span>{statuses[community.status]}</span></Tooltip>
        </CircleMarker>)}
      </MapContainer>
      <div className="map-context"><span className="context-dot" /> NORTH DARFUR <small>{isDemoMode ? 'Illustrative community positions' : 'Backend community coordinates'}</small></div>
      {tileError && <div className="tile-notice" role="status">Some map tiles are unavailable. Community details remain accessible below. <button onClick={() => { setTileError(false); setTileVersion((v) => v + 1) }}>Retry map</button></div>}
      <div className="map-legend">{(['adequate', 'warning', 'critical'] as const).map((status) => <span key={status}><i style={{ background: statusColors[status] }} />{statuses[status]}</span>)}</div>
    </div>
    <p className="map-missing">{isDemoMode ? `Demo snapshot at +${DEMO_EVALUATION_HOUR}h: inventory after arrivals, before hourly demand. Red: unmet demand this hour; amber: shortage in the next 24h; green: neither. Earlier shortages may have recovered.` : 'Inventory and status are supplied by the backend. Evaluation time has not been supplied by the agreed API contract.'}</p>
    <div className="community-selector" aria-label="Select community">{communities.map((c) => <button key={c.id} onClick={() => onSelect(c.id)} className={c.id === selectedCommunity?.id ? 'selected' : ''} aria-pressed={c.id === selectedCommunity?.id}><i style={{ background: statusColors[c.status] }} />{c.name.replace('Community ', '')}<span>{statuses[c.status]}</span></button>)}</div>
    {mapped.length < communities.length && <p className="map-missing">Some communities have no verified coordinates and are listed without map markers.</p>}
    {selectedCommunity ? <div className="community-details">
      <div className="community-detail-title"><h3>{selectedCommunity.name}</h3><span className={`status status-${selectedCommunity.status}`}>{statuses[selectedCommunity.status]}</span><small>{isDemoMode ? 'Illustrative community · demo data' : 'Computed community state'}</small></div>
      <dl className="detail-grid">
        <div><dt>Population</dt><dd>{number(selectedCommunity.population)}</dd></div>
        <div><dt>{isDemoMode ? `Inventory at +${DEMO_EVALUATION_HOUR}h` : 'Reported inventory'}</dt><dd>{number(selectedCommunity.inventory_units)} <small>rations</small></dd></div>
        <div><dt>7-day demand</dt><dd>{selectedCommunity.projected_demand_units == null ? 'Not supplied' : number(selectedCommunity.projected_demand_units)} <small>{selectedCommunity.projected_demand_units == null ? '' : 'rations'}</small></dd></div>
        <div><dt>First shortage</dt><dd>{selectedCommunity.time_to_shortage_hours == null ? 'None in horizon' : `+${number(selectedCommunity.time_to_shortage_hours)}h`} <small>from start</small></dd></div>
        <div><dt>Recommended aid</dt><dd>{number(selectedCommunity.allocated_units)} <small>rations</small></dd></div>
        <div><dt>Unmet assistance</dt><dd>{number(selectedCommunity.unmet_person_days)} <small>person-days</small></dd></div>
      </dl>
    </div> : <div className="empty-state">Community details will appear when a scenario is available.</div>}
  </section>
}
