export interface DeviceReading {
  readingId: string;
  fillPercent: number;
  measuredAt: string;
  incidentLocked: boolean;
}

export interface Device {
  id: string;
  locationName: string;
  latitude: number;
  longitude: number;
  mode: string;
  modeName: string;
  freezeReason: 'waitingForReturo' | null;
  latestReading: DeviceReading | null;
}

export type DevicesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; devices: Device[] };
