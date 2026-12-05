import { useEffect, useRef, useState } from 'react';
import { HttpError } from '../../shared/api/get-json';
import { readCommand, submitCommand } from './commands-api';
import type { CommandRequest } from './commands-api';

const pollIntervalMs = 2_000;

type CommandState =
  | { status: 'idle' | 'submitting' | 'submit-error' | 'unavailable' | 'applied' | 'expired' }
  | { status: 'pending'; commandId: string; pollFailed: boolean }
  | { status: 'failed'; reason: string | null };

function storageKey(deviceId: string) {
  return `sgr.pending-command.${deviceId}`;
}

function restoreCommand(deviceId: string): CommandState {
  try {
    const commandId = window.sessionStorage.getItem(storageKey(deviceId));
    if (commandId) return { status: 'pending', commandId, pollFailed: false };
  } catch {
    // The active screen can track commands even when storage is disabled.
  }

  return { status: 'idle' };
}

function storeCommand(deviceId: string, commandId: string | null) {
  try {
    if (commandId) {
      window.sessionStorage.setItem(storageKey(deviceId), commandId);
    } else {
      window.sessionStorage.removeItem(storageKey(deviceId));
    }
  } catch {
    // Persistence is only needed across navigation and reloads.
  }
}

export function useDeviceCommand(deviceId: string, refreshDevices: () => void) {
  const [state, setState] = useState<CommandState>(() => restoreCommand(deviceId));
  const submission = useRef<AbortController | null>(null);
  const pendingId = state.status === 'pending' ? state.commandId : null;

  useEffect(() => () => submission.current?.abort(), []);

  useEffect(() => {
    if (!pendingId) return;

    const controller = new AbortController();
    const { signal } = controller;
    let inFlight = false;

    function setPollFailed(pollFailed: boolean) {
      setState((current) => current.status === 'pending' && current.pollFailed !== pollFailed
        ? { ...current, pollFailed }
        : current);
    }

    function settle(result: CommandState) {
      window.clearInterval(timer);
      storeCommand(deviceId, null);
      setState(result);
    }

    const timer = window.setInterval(async () => {
      if (inFlight) return;
      inFlight = true;

      try {
        const command = await readCommand(deviceId, pendingId, signal);
        if (signal.aborted) return;

        if (command.status === 'applied') {
          settle({ status: 'applied' });
          refreshDevices();
        } else if (command.status === 'failed') {
          settle({ status: 'failed', reason: command.failureReason });
        } else if (command.status === 'expired') {
          settle({ status: 'expired' });
        } else {
          setPollFailed(false);
        }
      } catch (error) {
        if (signal.aborted) return;

        if (error instanceof HttpError && error.status === 404) {
          settle({ status: 'unavailable' });
        } else {
          setPollFailed(true);
        }
      } finally {
        inFlight = false;
      }
    }, pollIntervalMs);

    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [deviceId, pendingId, refreshDevices]);

  async function send(request: CommandRequest) {
    if (submission.current || pendingId) return;

    const controller = new AbortController();
    const { signal } = controller;
    submission.current = controller;
    setState({ status: 'submitting' });

    try {
      const commandId = await submitCommand(deviceId, request, signal);
      if (signal.aborted) return;

      storeCommand(deviceId, commandId);
      setState({ status: 'pending', commandId, pollFailed: false });
    } catch {
      if (!signal.aborted) setState({ status: 'submit-error' });
    } finally {
      submission.current = null;
    }
  }

  return { state, send };
}
