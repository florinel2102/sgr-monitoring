import { useCallback, useEffect, useRef, useState } from 'react';
import { getJson } from '../../shared/api/get-json';
import type { Device, DevicesState } from './types';

const pollIntervalMs = 2_000;

export function useDevices() {
  const [state, setState] = useState<DevicesState>({ status: 'loading' });
  const pollNow = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let inFlight = false;

    async function poll() {
      if (inFlight || signal.aborted) return;
      inFlight = true;

      try {
        const devices = await getJson<Device[]>('/api/devices', { signal, cache: 'no-store' });
        if (!signal.aborted) setState({ status: 'ready', devices });
      } catch {
        if (!signal.aborted) {
          setState((current) => current.status === 'loading' ? { status: 'error' } : current);
        }
      } finally {
        inFlight = false;
      }
    }

    pollNow.current = poll;
    void poll();
    const timer = window.setInterval(poll, pollIntervalMs);

    return () => {
      window.clearInterval(timer);
      controller.abort();
      pollNow.current = null;
    };
  }, []);

  const retry = useCallback(() => {
    void pollNow.current?.();
  }, []);

  return { state, retry };
}
