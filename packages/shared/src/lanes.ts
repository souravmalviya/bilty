// Demo freight lanes from Indian ports and container freight stations to industrial areas.
// Distances are approximate road distances, labelled as such in the UI.
import type { ContainerSize } from './types.js';

export interface Lane {
  from: string;
  to: string;
  fromName: string;
  toName: string;
  distanceKm: number;
}

export const LANES: readonly Lane[] = [
  {
    from: 'JNPT',
    to: 'BHIWANDI',
    fromName: 'JNPT, Navi Mumbai',
    toName: 'Bhiwandi',
    distanceKm: 55,
  },
  {
    from: 'JNPT',
    to: 'CHAKAN',
    fromName: 'JNPT, Navi Mumbai',
    toName: 'Chakan, Pune',
    distanceKm: 150,
  },
  {
    from: 'CHENNAI',
    to: 'SRIPERUMBUDUR',
    fromName: 'Chennai Port',
    toName: 'Sriperumbudur',
    distanceKm: 45,
  },
  {
    from: 'MUNDRA',
    to: 'AHMEDABAD',
    fromName: 'Mundra Port',
    toName: 'Ahmedabad',
    distanceKm: 330,
  },
];

export const CONTAINER_SIZES: readonly ContainerSize[] = ['20ft', '40ft'];

/** Finds a lane by location code, ignoring case and spaces. */
export function findLane(from: string, to: string): Lane | undefined {
  const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase();
  return LANES.find((lane) => lane.from === norm(from) && lane.to === norm(to));
}

export function laneLabel(lane: Pick<Lane, 'fromName' | 'toName'>): string {
  return `${lane.fromName} to ${lane.toName}`;
}
