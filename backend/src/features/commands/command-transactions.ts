import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../db/database.service';

type CommandTransaction<Result> = (client: PoolClient) => Promise<Result>;

@Injectable()
export class CommandTransactions {
  private readonly inFlightResults = new Map<string, Set<Promise<void>>>();

  constructor(private readonly database: DatabaseService) {}

  async expireAndRun<Result>(deviceId: string, missing: Result, run: CommandTransaction<Result>): Promise<Result> {
    while (true) {
      const attempt = await this.database.transaction<{ result: Result } | { waitFor: Promise<unknown> }>(async (client) => {
        if (!await this.lockDevice(client, deviceId)) return { result: missing };

        const { rows: [expired] } = await client.query<{ id: string }>(`
          SELECT id FROM device_commands
          WHERE device_id = $1 AND status_id = 1 AND expires_at <= clock_timestamp()
        `, [deviceId]);

        if (expired) {
          const inFlight = this.inFlightResults.get(this.resultKey(deviceId, expired.id));
          // A result already received by MQTT can be waiting for this same device lock.
          if (inFlight) return { waitFor: Promise.allSettled(inFlight) };

          await client.query('UPDATE device_commands SET status_id = 4 WHERE id = $1 AND status_id = 1', [expired.id]);
        }

        return { result: await run(client) };
      });

      if ('result' in attempt) return attempt.result;
      await attempt.waitFor;
    }
  }

  finalize(deviceId: string, commandId: string, run: CommandTransaction<void>): Promise<void> {
    const key = this.resultKey(deviceId, commandId);
    const inFlight = this.inFlightResults.get(key) ?? new Set<Promise<void>>();
    const transaction = this.database.transaction(async (client) => {
      if (await this.lockDevice(client, deviceId)) await run(client);
    });

    inFlight.add(transaction);
    this.inFlightResults.set(key, inFlight);
    const remove = () => {
      inFlight.delete(transaction);
      if (inFlight.size === 0) this.inFlightResults.delete(key);
    };
    void transaction.then(remove, remove);
    return transaction;
  }

  private async lockDevice(client: PoolClient, deviceId: string): Promise<boolean> {
    const { rowCount } = await client.query('SELECT id FROM devices WHERE id = $1 FOR UPDATE', [deviceId]);
    return Boolean(rowCount);
  }

  private resultKey(deviceId: string, commandId: string): string {
    return `${deviceId}/${commandId.toLowerCase()}`;
  }
}
