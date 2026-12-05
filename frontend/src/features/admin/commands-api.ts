import { getJson } from '../../shared/api/get-json';

export type CommandMode = 'active' | 'maintenance';

export type CommandRequest =
  | { type: 'setMode'; mode: 'active' }
  | { type: 'setMode'; mode: 'maintenance'; freezeReason?: 'waitingForReturo' }
  | { type: 'replaceBag' | 'simulateDoorOpen' | 'resolveIncident' };

export interface DeviceCommand {
  commandId: string;
  status: 'pending' | 'applied' | 'failed' | 'expired';
  mode: CommandMode | null;
  expiresAt: string;
  failureReason: string | null;
}

function commandsPath(deviceId: string) {
  return `/api/devices/${encodeURIComponent(deviceId)}/commands`;
}

export async function submitCommand(deviceId: string, request: CommandRequest, signal: AbortSignal) {
  // Both acceptance and conflict identify the command we should track.
  const { commandId } = await getJson<{ commandId?: string }>(commandsPath(deviceId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  }, [409]);

  if (typeof commandId !== 'string' || !commandId) {
    throw new Error('The command response did not contain a command ID');
  }

  return commandId;
}

export function readCommand(deviceId: string, commandId: string, signal: AbortSignal) {
  return getJson<DeviceCommand>(`${commandsPath(deviceId)}/${encodeURIComponent(commandId)}`, {
    signal,
    cache: 'no-store',
  });
}
