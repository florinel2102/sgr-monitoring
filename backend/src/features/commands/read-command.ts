import { Injectable } from '@nestjs/common';
import type { CommandStatus } from './command';
import { CommandTransactions } from './command-transactions';

@Injectable()
export class CommandReader {
  constructor(private readonly transactions: CommandTransactions) {}

  async find(deviceId: string, commandId: string): Promise<CommandStatus | null> {
    return this.transactions.expireAndRun<CommandStatus | null>(deviceId, null, async (client) => {
      const { rows: [command] } = await client.query<Omit<CommandStatus, 'expiresAt'> & { expiresAt: Date }>(`
        SELECT command.id AS "commandId", command_statuses.code AS status,
               command.command_type AS type, device_modes.code AS mode,
               command.freeze_reason AS "freezeReason", command.expires_at AS "expiresAt",
               command.failure_reason AS "failureReason"
        FROM device_commands AS command
        JOIN command_statuses ON command_statuses.id = command.status_id
        LEFT JOIN device_modes ON device_modes.id = command.mode_id
        WHERE command.device_id = $1 AND command.id = $2
      `, [deviceId, commandId]);

      return command ? { ...command, expiresAt: command.expiresAt.toISOString() } : null;
    });
  }
}
