import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { DeviceStatus } from './DeviceStatus';
import type { Device, DeviceReading } from './types';

const device: Device = {
  id: 'sgr-01',
  locationName: 'Cluj-Napoca',
  latitude: 46.77,
  longitude: 23.59,
  mode: 'active',
  modeName: 'Activ',
  freezeReason: null,
  latestReading: null,
};

const reading: DeviceReading = {
  readingId: 'reading-01',
  fillPercent: 95,
  measuredAt: '2026-01-15T10:00:00Z',
  incidentLocked: false,
};

afterEach(cleanup);

test('shows a pending status before the first reading', () => {
  render(<DeviceStatus device={device} />);

  expect(screen.getByText('Stare în așteptare')).toBeTruthy();
  expect(screen.queryByText('Disponibil')).toBeNull();
});

test('stops collecting when the bag exceeds 95 percent', () => {
  const { rerender } = render(<DeviceStatus device={{ ...device, latestReading: reading }} />);

  expect(screen.getByText('Disponibil')).toBeTruthy();

  rerender(<DeviceStatus device={{ ...device, latestReading: { ...reading, fillPercent: 95.01 } }} />);

  expect(screen.getByText('Colectare oprită')).toBeTruthy();
  expect(screen.getByText('Plin')).toBeTruthy();
  expect(screen.queryByText('Disponibil')).toBeNull();
});

test('shows all reasons when multiple conditions stop collection', () => {
  render(<DeviceStatus device={{
    ...device,
    mode: 'maintenance',
    modeName: 'Freeze',
    freezeReason: 'waitingForReturo',
    latestReading: { ...reading, fillPercent: 100, incidentLocked: true },
  }} />);

  expect(screen.getByText('Colectare oprită')).toBeTruthy();
  expect(screen.getByText('Plin')).toBeTruthy();
  expect(screen.getByText('Așteaptă RetuRO')).toBeTruthy();
  expect(screen.getByText('Suspiciune de manipulare')).toBeTruthy();
});
