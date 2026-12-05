import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../db/database.service';
import { MqttService } from '../../mqtt/mqtt.service';
import { CommandTransactions } from './command-transactions';
import type { CommandRequest, FreezeReason, Mode } from './command';

type CreatedCommand = {
  commandId: string;
  deviceId: string;
  type: CommandRequest['type'];
  mode: Mode | null;
  freezeReason: FreezeReason | null;
  expiresAt: Date;
};

type CreationResult =
  | { kind: 'created'; command: CreatedCommand }
  | { kind: 'device-not-found' }
  | { kind: 'conflict'; commandId?: string };

export function parseCommandRequest(value: unknown): CommandRequest | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const { type, mode, freezeReason } = value as Record<string, unknown>;
  if (type === 'setMode' && (mode === 'active' || mode === 'maintenance')) {
    if (freezeReason === undefined) return { type, mode };
    if (mode === 'maintenance' && freezeReason === 'waitingForReturo') return { type, mode, freezeReason };
  }

  if (mode === undefined && freezeReason === undefined &&
      (type === 'replaceBag' || type === 'simulateDoorOpen' || type === 'resolveIncident')) {
    return { type };
  }

  return null;
}

@Injectable()
export class CommandCreator {
  private readonly logger = new Logger(CommandCreator.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly mqtt: MqttService,
    private readonly transactions: CommandTransactions,
  ) {}

  async create(deviceId: string, request: CommandRequest): Promise<CreationResult> {
    const result = await this.transactions.expireAndRun<CreationResult>(deviceId, { kind: 'device-not-found' }, async (client) => {
      const { type } = request;
      const mode = request.type === 'setMode' ? request.mode : null;
      const freezeReason = request.type === 'setMode' ? request.freezeReason ?? null : null;
      const { rows: [command] } = await client.query<Pick<CreatedCommand, 'commandId' | 'deviceId' | 'expiresAt'>>(`
        WITH clock AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS created_at)
        INSERT INTO device_commands (id, device_id, command_type, mode_id, freeze_reason, status_id, created_at, expires_at)
        SELECT $1, $2, $3, (SELECT id FROM device_modes WHERE code = $4), $5,
               1, created_at, created_at + interval '10 seconds'
        FROM clock
        ON CONFLICT (device_id) WHERE status_id = 1 DO NOTHING
        RETURNING id AS "commandId", device_id AS "deviceId", expires_at AS "expiresAt"
      `, [randomUUID(), deviceId, type, mode, freezeReason]);

      if (command) return { kind: 'created', command: { ...command, type, mode, freezeReason } };

      const { rows: [pending] } = await client.query<{ commandId: string }>(`
        SELECT id AS "commandId"
        FROM device_commands
        WHERE device_id = $1 AND status_id = 1
      `, [deviceId]);
      return { kind: 'conflict', commandId: pending?.commandId };
    });

    if (result.kind === 'created') this.publish(result.command);
    return result;
  }

  async republishPending(): Promise<void> {
    const { rows } = await this.database.query<CreatedCommand>(`
      SELECT command.id AS "commandId", command.device_id AS "deviceId",
             command.command_type AS type, device_modes.code AS mode,
             command.freeze_reason AS "freezeReason", command.expires_at AS "expiresAt"
      FROM device_commands AS command
      LEFT JOIN device_modes ON device_modes.id = command.mode_id
      WHERE command.status_id = 1 AND command.expires_at > clock_timestamp()
    `);

    for (const command of rows) this.publish(command);
  }

  private publish(command: CreatedCommand): void {
    const { commandId, deviceId, type, mode, freezeReason, expiresAt } = command;
    const payload = JSON.stringify({
      commandId,
      type,
      mode: mode ?? undefined,
      freezeReason: freezeReason ?? undefined,
      expiresAt: expiresAt.toISOString(),
    });

    void this.mqtt.publish(`sgr/devices/${deviceId}/commands`, payload).catch((error: unknown) => {
      this.logger.error(`Failed to publish command ${commandId}`, error);
    });
  }
}
