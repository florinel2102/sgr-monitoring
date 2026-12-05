import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../db/database.service';
import { MqttService } from '../../mqtt/mqtt.service';

const topicPattern = /^sgr\/devices\/([^/\u0000]+)\/events$/u;
const uuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;
const timestampPattern = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function parseDeviceEvent(payload: Buffer) {
  if (payload.byteLength > 4096) return null;

  let message: unknown;
  try {
    message = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;

  const { eventId, typeId, occurredAt } = message as Record<string, unknown>;
  if (
    typeof eventId !== 'string' || eventId.length !== 36 || !uuidPattern.test(eventId) ||
    typeof typeId !== 'number' || !Number.isInteger(typeId) || typeId < -32_768 || typeId > 32_767 ||
    typeof occurredAt !== 'string' || !timestampPattern.test(occurredAt)
  ) return null;

  const timestamp = new Date(occurredAt);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== occurredAt) return null;

  return { eventId: eventId.toLowerCase(), typeId, occurredAt };
}

@Injectable()
export class DeviceEventsSubscriber implements OnModuleInit {
  private readonly logger = new Logger(DeviceEventsSubscriber.name);

  constructor(private readonly mqtt: MqttService, private readonly database: DatabaseService) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/events', async (topic, payload) => {
      const match = topicPattern.exec(topic);
      if (!match) return;

      const event = parseDeviceEvent(payload);
      if (!event) return;

      const [, deviceId] = match;
      const { rows } = await this.database.query<{ known: boolean }>(`
        WITH event_target AS (
          SELECT devices.id AS device_id, device_event_types.id AS type_id
          FROM devices
          CROSS JOIN device_event_types
          WHERE devices.id = $1 AND device_event_types.id = $3
        ), recorded AS (
          INSERT INTO device_events (device_id, event_id, type_id, occurred_at)
          SELECT device_id, $2, type_id, $4 FROM event_target
          ON CONFLICT (device_id, event_id) DO NOTHING
          RETURNING device_id, event_id, type_id, occurred_at
        ), notified AS (
          INSERT INTO simulated_device_emails (device_id, event_id, recipient, subject, body, occurred_at)
          SELECT recorded.device_id, recorded.event_id, devices.owner_email,
                 format('Suspiciune de manipulare la aparatul %s', devices.id),
                 format(
                   'Aparatul %s (%s) a detectat deschiderea ușii de service în timpul colectării și s-a blocat automat. Verificați aparatul și confirmați verificarea în panoul de administrare.',
                   devices.id, devices.location_name
                 ),
                 recorded.occurred_at
          FROM recorded
          JOIN devices ON devices.id = recorded.device_id
          JOIN device_event_types ON device_event_types.id = recorded.type_id
          WHERE device_event_types.code = 'suspectedTampering' AND devices.owner_email IS NOT NULL
        )
        SELECT EXISTS (SELECT 1 FROM event_target) AS known
      `, [deviceId, event.eventId, event.typeId, event.occurredAt]);
      if (!rows[0].known) return;

      // The write has committed. Return from the incoming handler so MQTT can process the outgoing PUBACK.
      const confirmation = JSON.stringify({ eventId: event.eventId });
      void this.mqtt.publish(`sgr/devices/${deviceId}/event-acks`, confirmation).catch((error: unknown) => {
        this.logger.warn(`Could not confirm event ${event.eventId}: ${String(error)}`);
      });
    });
  }
}
