import { Injectable } from '@nestjs/common';
import { isCommandId } from './command';
import { CommandTransactions } from './command-transactions';

type CommandResult = {
  deviceId: string;
  commandId: string;
} & (
  | { status: 'applied'; reason: null }
  | { status: 'failed'; reason: string }
);

const topicPattern = /^sgr\/devices\/([^/\u0000]+)\/command-results$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function parseCommandResult(topic: string, payload: Buffer): CommandResult | null {
  const match = topicPattern.exec(topic);
  if (!match || payload.byteLength > 4096) return null;

  let result: unknown;
  try {
    result = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }

  if (typeof result !== 'object' || result === null || Array.isArray(result)) return null;

  const { commandId, status, reason } = result as Record<string, unknown>;
  if (!isCommandId(commandId)) return null;

  const deviceId = match[1];
  if (status === 'applied') return { deviceId, commandId, status, reason: null };
  if (
    status === 'failed' && typeof reason === 'string' &&
    reason.trim().length > 0 && reason.length <= 512 &&
    !/[\u0000\uD800-\uDFFF]/u.test(reason)
  ) {
    return { deviceId, commandId, status, reason };
  }

  return null;
}

@Injectable()
export class CommandFinalizer {
  constructor(private readonly transactions: CommandTransactions) {}

  async finalize(result: CommandResult, receivedAt: Date): Promise<void> {
    await this.transactions.finalize(result.deviceId, result.commandId, async (client) => {
      await client.query(`
        WITH finalized AS (
          UPDATE device_commands
          SET status_id = (SELECT id FROM command_statuses WHERE code = $3),
              failure_reason = $4
          WHERE device_id = $1 AND id = $2 AND status_id = 1 AND expires_at > $5
          RETURNING device_id, command_type, mode_id, freeze_reason
        )
        UPDATE devices
        SET mode_id = finalized.mode_id, freeze_reason = finalized.freeze_reason
        FROM finalized
        WHERE devices.id = finalized.device_id AND finalized.command_type = 'setMode' AND $3 = 'applied'
      `, [result.deviceId, result.commandId, result.status, result.reason, receivedAt]);
    });
  }
}
