import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../db/database.service';

export interface DeviceNotification {
  eventId: string;
  deviceId: string;
  recipient: string;
  subject: string;
  body: string;
  occurredAt: string;
}

@Injectable()
export class DeviceNotificationsService {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<DeviceNotification[]> {
    const { rows } = await this.database.query<DeviceNotification>(`
      SELECT event_id AS "eventId", device_id AS "deviceId", recipient, subject, body,
             to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
      FROM simulated_device_emails
      ORDER BY occurred_at DESC, device_id, event_id
      LIMIT 25
    `);
    return rows;
  }
}
