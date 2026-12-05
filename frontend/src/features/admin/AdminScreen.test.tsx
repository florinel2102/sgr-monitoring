import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Device, DeviceReading } from '../devices/types';
import { AdminScreen } from './AdminScreen';

const reading: DeviceReading = {
  readingId: 'reading-1',
  fillPercent: 50,
  measuredAt: '2026-01-15T10:00:00Z',
  incidentLocked: false,
};

const device: Device = {
  id: 'sgr-03',
  locationName: 'Punctul de returnare Mărăști',
  latitude: 46.78,
  longitude: 23.61,
  mode: 'active',
  modeName: 'Activ',
  freezeReason: null,
  latestReading: reading,
};

const storageKey = 'sgr.pending-command.sgr-03';
const commandsPath = '/api/devices/sgr-03/commands';
const commandPath = `${commandsPath}/command-1`;
const fetchMock = vi.fn<typeof fetch>();

function renderAdmin(devices: Device[] = [device]) {
  const onRetry = vi.fn();
  render(<AdminScreen state={{ status: 'ready', devices }} onRetry={onRetry} />);
  return onRetry;
}

async function pollCommand() {
  await act(async () => vi.advanceTimersByTimeAsync(2_000));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('offers bag replacement and unfreeze for a full device waiting for RetuRO', async () => {
  fetchMock.mockResolvedValueOnce(Response.json([]));
  const frozenDevice: Device = {
    ...device,
    id: 'sgr-02',
    mode: 'maintenance',
    freezeReason: 'waitingForReturo',
    latestReading: { ...reading, fillPercent: 97 },
  };

  await act(async () => { renderAdmin([frozenDevice]); });

  const row = within(screen.getByRole('article', { name: frozenDevice.locationName }));
  expect(row.getByRole<HTMLButtonElement>('button', { name: 'Sac schimbat' }).disabled).toBe(false);
  expect(row.getByRole<HTMLButtonElement>('button', { name: 'Unfreeze' }).disabled).toBe(false);
  expect(row.queryByRole('button', { name: /^Freeze/ })).toBeNull();
  expect(row.queryByRole('button', { name: 'Simulează deschiderea ușii' })).toBeNull();
});

test('tracks a conflicting command, retries a failed poll and refreshes devices after confirmation', async () => {
  const commandResults = vi.fn<() => Promise<Response>>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ status: 'applied' }));
  fetchMock.mockImplementation(async (path) => {
    if (path === commandsPath) return Response.json({ commandId: 'command-1' }, { status: 409 });
    if (path === commandPath) return commandResults();
    return Response.json([]);
  });
  const onRetry = renderAdmin();
  const row = within(screen.getByRole('article', { name: device.locationName }));
  const action = row.getByRole<HTMLButtonElement>('button', { name: 'Freeze · Așteaptă RetuRO' });

  await act(async () => { fireEvent.click(action); });

  expect(fetchMock).toHaveBeenCalledWith(commandsPath, expect.objectContaining({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' }),
  }));
  expect(row.getByRole('status').textContent).toContain('În așteptare');
  expect(action.disabled).toBe(true);
  expect(window.sessionStorage.getItem(storageKey)).toBe('command-1');

  await pollCommand();

  expect(row.getByRole('status').textContent).toContain('Reîncercăm automat.');
  expect(action.disabled).toBe(true);
  expect(onRetry).not.toHaveBeenCalled();

  await pollCommand();

  expect(commandResults).toHaveBeenCalledTimes(2);
  expect(row.getByRole('status').textContent).toBe('Aplicată');
  expect(action.disabled).toBe(false);
  expect(window.sessionStorage.getItem(storageKey)).toBeNull();
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test.each([
  {
    description: 'the command is no longer available',
    response: () => new Response(null, { status: 404 }),
    feedback: 'Comanda nu mai este disponibilă.',
  },
  {
    description: 'the device reports failure',
    response: () => Response.json({ status: 'failed', failureReason: 'Aparatul nu răspunde.' }),
    feedback: 'Aparatul nu răspunde.',
  },
  {
    description: 'the command has expired',
    response: () => Response.json({ status: 'expired', failureReason: null }),
    feedback: 'Expirată',
  },
])('resumes a pending command and allows a new action when $description', async ({ response, feedback }) => {
  window.sessionStorage.setItem(storageKey, 'command-1');
  fetchMock.mockImplementation(async (path) => path === commandPath ? response() : Response.json([]));
  const onRetry = renderAdmin();
  const row = within(screen.getByRole('article', { name: device.locationName }));
  const action = row.getByRole<HTMLButtonElement>('button', { name: 'Simulează deschiderea ușii' });
  expect(action.disabled).toBe(true);

  await pollCommand();

  expect(fetchMock).toHaveBeenCalledWith(commandPath, expect.objectContaining({ cache: 'no-store' }));
  expect(row.getByRole('status').textContent).toContain(feedback);
  expect(action.disabled).toBe(false);
  expect(window.sessionStorage.getItem(storageKey)).toBeNull();
  expect(onRetry).not.toHaveBeenCalled();

  await pollCommand();

  expect(fetchMock.mock.calls.filter(([path]) => path === commandPath)).toHaveLength(1);
});
