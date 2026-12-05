export type Mode = 'active' | 'maintenance';
export type FreezeReason = 'waitingForReturo';

export type CommandRequest =
  | { type: 'setMode'; mode: Mode; freezeReason?: FreezeReason }
  | { type: 'replaceBag' | 'simulateDoorOpen' | 'resolveIncident' };

export interface CommandStatus {
  commandId: string;
  type: CommandRequest['type'];
  status: 'pending' | 'applied' | 'failed' | 'expired';
  mode: Mode | null;
  freezeReason: FreezeReason | null;
  expiresAt: string;
  failureReason: string | null;
}

export function isCommandId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 &&
    /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(value);
}
