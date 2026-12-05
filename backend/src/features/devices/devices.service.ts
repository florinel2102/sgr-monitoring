import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../db/database.service';
import type { Device } from './device';

@Injectable()
export class DevicesService {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<Device[]> {
    const { rows } = await this.database.query<Device>(`
      SELECT devices.id, devices.location_name AS "locationName", devices.latitude, devices.longitude,
             device_modes.code AS mode, device_modes.name AS "modeName",
             devices.freeze_reason AS "freezeReason",
             latest.reading AS "latestReading"
      FROM devices
      JOIN device_modes ON device_modes.id = devices.mode_id
      LEFT JOIN LATERAL (
        SELECT json_build_object(
          'readingId', reading_id,
          'fillPercent', fill_percent,
          'incidentLocked', incident_locked,
          'measuredAt', to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) AS reading
        FROM telemetry_readings
        WHERE device_id = devices.id
        ORDER BY measured_at DESC, reading_id DESC
        LIMIT 1
      ) AS latest ON true
      ORDER BY devices.id
    `);

    return rows;
  }
}
