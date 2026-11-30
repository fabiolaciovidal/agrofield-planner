import { Client } from '../types';

export type Coords = { lat: number; lon: number };

export const isValidCoords = (coords?: Partial<Coords> | null): coords is Coords => (
  !!coords
  && typeof coords.lat === 'number'
  && typeof coords.lon === 'number'
  && Number.isFinite(coords.lat)
  && Number.isFinite(coords.lon)
  && Math.abs(coords.lat) <= 90
  && Math.abs(coords.lon) <= 180
  // 0,0 es el valor que quedaba al guardar un formulario sin coordenadas.
  && !(coords.lat === 0 && coords.lon === 0)
);

export const hasClientLocation = (client?: Pick<Client, 'coords'> | null): boolean => isValidCoords(client?.coords);

export const distanceMeters = (a: Coords, b: Coords): number => {
  const R = 6371e3;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

// Radio dentro del cual la visita se considera "en el predio".
export const VISIT_RADIUS_METERS = 300;
