import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Device } from './types';
import { useDevices } from './use-devices';

const device: Device = {
  id: 'sgr-01',
  locationName: 'Punctul de returnare Mănăștur',
  latitude: 46.76,
  longitude: 23.55,
  mode: 'active',
  modeName: 'Activ',
  freezeReason: null,
  latestReading: null,
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('exposes an initial load error, then recovers when the user retries', async () => {
  fetchMock
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([device]));

  const { result } = renderHook(useDevices);
  expect(result.current.state).toEqual({ status: 'loading' });

  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(result.current.state).toEqual({ status: 'error' });

  await act(async () => { result.current.retry(); });
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenLastCalledWith('/api/devices', expect.objectContaining({ cache: 'no-store' }));
});

test('keeps the previous data through a polling failure and stops polling after unmount', async () => {
  const frozenDevice = { ...device, mode: 'maintenance', modeName: 'Freeze' };
  fetchMock
    .mockResolvedValueOnce(Response.json([device]))
    .mockRejectedValueOnce(new TypeError('Network unavailable'))
    .mockResolvedValueOnce(Response.json([frozenDevice]));

  const { result, unmount } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });

  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });

  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(result.current.state).toEqual({ status: 'ready', devices: [frozenDevice] });

  unmount();
  await vi.advanceTimersByTimeAsync(4_000);

  expect(fetchMock.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
