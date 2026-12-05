import type { FreezeReason } from '../commands/command';

export interface Device {
  id: string;
  locationName: string;
  latitude: number;
  longitude: number;
  mode: string;
  modeName: string;
  freezeReason: FreezeReason | null;
  latestReading: {
    readingId: string;
    fillPercent: number;
    incidentLocked: boolean;
    measuredAt: string;
  } | null;
}
