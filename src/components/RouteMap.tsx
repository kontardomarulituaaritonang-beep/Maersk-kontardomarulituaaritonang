'use client';
import { MapContainer, TileLayer, Marker, Polyline, Popup } from 'react-leaflet';
import L from 'leaflet';
import { useEffect } from 'react';

const icon = L.divIcon({
  className: '',
  html: '<div style="background:#42B0D5;width:12px;height:12px;border-radius:50%;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',
  iconAnchor: [6, 6],
});
const shipIcon = L.divIcon({
  className: '',
  html: '<div style="background:#0b1f3a;width:16px;height:16px;border-radius:50%;border:2.5px solid white;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>',
  iconAnchor: [8, 8],
});

export default function RouteMap({
  origin,
  destination,
  ship,
}: {
  origin: { latitude: number; longitude: number; portName: string };
  destination: { latitude: number; longitude: number; portName: string };
  ship?: { latitude: number; longitude: number | null };
}) {
  useEffect(() => undefined, []);
  if (typeof window === 'undefined') return null;

  const positions: [number, number][] = [
    [origin.latitude, origin.longitude],
    [destination.latitude, destination.longitude],
  ];

  const center = [(origin.latitude + destination.latitude) / 2, (origin.longitude + destination.longitude) / 2] as [number, number];

  return (
    <MapContainer center={center} zoom={4} className="map-container z-0" scrollWheelZoom={false}>
      <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Polyline positions={positions} pathOptions={{ color: '#42B0D5', weight: 3, opacity: 0.6, dashArray: '6 6' }} />
      <Marker position={[origin.latitude, origin.longitude]} icon={icon}>
        <Popup>{origin.portName} (Origin)</Popup>
      </Marker>
      <Marker position={[destination.latitude, destination.longitude]} icon={icon}>
        <Popup>{destination.portName} (Destination)</Popup>
      </Marker>
      {ship && typeof ship.longitude === 'number' && (
        <Marker position={[ship.latitude, ship.longitude]} icon={shipIcon}>
          <Popup>Current simulated position</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}