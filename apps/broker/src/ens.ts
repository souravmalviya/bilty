// ENS (Sepolia, ENSv2) integration for the broker: carrier discovery from the fleet subtree,
// and the two records the broker may edit on each carrier (reputation and status).
// Filled in with the live ENSv2 contract calls in the ENS step; until then ENS mode is disabled.
import type { Reputation } from '@bilty/shared';
import type { CarrierEntry } from './directory.js';

export async function discoverCarriers(): Promise<CarrierEntry[]> {
  throw new Error('ENS directory is not configured yet. Set DIRECTORY_MODE=local.');
}

export async function readReputation(_carrierName: string): Promise<Reputation | null> {
  return null;
}

export async function writeCarrierRecords(
  _carrierName: string,
  _records: { reputation?: Reputation; status?: 'active' | 'suspended' },
): Promise<string | null> {
  return null;
}
