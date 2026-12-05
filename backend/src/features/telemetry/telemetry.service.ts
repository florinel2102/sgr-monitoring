import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../db/database.service';
import type { TelemetryReading } from './telemetry-reading';

@Injectable()
export class TelemetryService {
  constructor(private readonly database: DatabaseService) {}

  async record(reading: TelemetryReading): Promise<void> {
    await this.database.query(`
      INSERT INTO telemetry_readings (device_id, reading_id, fill_percent, incident_locked, measured_at)
      SELECT id, $2, $3, $4, $5
      FROM devices
      WHERE id = $1
      ON CONFLICT (device_id, reading_id) DO NOTHING
    `, [reading.deviceId, reading.readingId, reading.fillPercent, reading.incidentLocked, reading.measuredAt]);
  }
}
