import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'

const DEFAULT_CENTER: [number, number] = [13.6929, -89.2182]

function MapClickHandler({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({ click: event => onChange(event.latlng.lat, event.latlng.lng) })
  return null
}

function MapRecenter({ coordinates }: { coordinates: [number, number] }) {
  const map = useMap()
  useEffect(() => {
    map.setView(coordinates)
  }, [coordinates, map])
  return null
}

export function CourseLocationMap({ coordinates, onChange }: {
  coordinates: { lat: number; lng: number } | null
  onChange: (lat: number, lng: number) => void
}) {
  const center: [number, number] = coordinates ? [coordinates.lat, coordinates.lng] : DEFAULT_CENTER
  return (
    <div data-testid="course-location-map" className="rounded-xl overflow-hidden border border-warm-tan/10 h-56 bg-charcoal-light">
      <MapContainer center={center} zoom={coordinates ? 15 : 10} scrollWheelZoom className="h-full w-full">
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapClickHandler onChange={onChange} />
        <MapRecenter coordinates={center} />
        {coordinates && <Marker position={center} icon={L.icon({
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
          iconSize: [25, 41], iconAnchor: [12, 41], shadowSize: [41, 41],
        })} />}
      </MapContainer>
    </div>
  )
}
