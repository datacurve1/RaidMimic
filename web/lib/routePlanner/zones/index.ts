// The zones the route planner knows. Add one = its json and its settings .ts in this folder, and a line here.
// The picker lists them in this order: Tactics and the tower, the elemental planes, Time, then the flagging zones.
import type { ZoneData } from '../types';
import { bothunder } from './bothunder';
import { codecay } from './codecay';
import { hohonora } from './hohonora';
import { hohonorb } from './hohonorb';
import { nightmareb } from './nightmareb';
import { poair } from './poair';
import { podisease } from './podisease';
import { poeartha } from './poeartha';
import { poearthb } from './poearthb';
import { pofire } from './pofire';
import { poinnovation } from './poinnovation';
import { pojustice } from './pojustice';
import { ponightmare } from './ponightmare';
import { postorms } from './postorms';
import { potactics } from './potactics';
import { potimea } from './potimea';
import { potimeb } from './potimeb';
import { potorment } from './potorment';
import { povalor } from './povalor';
import { powater } from './powater';
import { solrotower } from './solrotower';

export const ZONES: Record<string, ZoneData> = {
  potactics, solrotower,
  poair, powater, pofire, poeartha, poearthb,
  potimea, potimeb,
  povalor, postorms, bothunder, hohonora, hohonorb, pojustice, ponightmare, nightmareb, podisease, codecay, poinnovation, potorment,
};
export const DEFAULT_ZONE = 'potactics';

export function zoneData(zone: string | null | undefined): ZoneData | null {
  return zone && Object.prototype.hasOwnProperty.call(ZONES, zone) ? ZONES[zone] : null;
}

/** For the picker: every zone, in the order above. */
export const zoneList = (): { zone: string; name: string; stub: boolean }[] => Object.values(ZONES).map(z => ({ zone: z.zone, name: z.name, stub: z.stub }));
