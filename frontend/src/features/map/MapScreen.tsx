import { useState } from 'react';
import { DeviceStatus } from '../devices/DeviceStatus';
import type { Device, DevicesState } from '../devices/types';
import { DeviceMap } from './DeviceMap';
import { DeviceReadingSummary } from './DeviceReadingSummary';
import { useStaleReadingIds } from './use-stale-reading-ids';
import styles from './MapScreen.module.css';

const emptyDevices: Device[] = [];

export function MapScreen({ state, onRetry }: { state: DevicesState; onRetry: () => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const devices = state.status === 'ready' ? state.devices : emptyDevices;
  const staleReadingIds = useStaleReadingIds(devices);

  function deselectDevice(id: string) {
    setSelectedId((current) => (current === id ? null : current));
  }

  return (
    <div className={styles.layout}>
      <section className={styles.mapFrame} aria-label="Harta punctelor de returnare">
        <DeviceMap
          devices={devices}
          staleReadingIds={staleReadingIds}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onDeselect={deselectDevice}
        />
      </section>

      <section className={styles.panel} aria-labelledby="devices-title">
        <div className={styles.panelHeader}>
          <h2 id="devices-title">Aparate</h2>
          {state.status === 'ready' && <span className={styles.count}>{devices.length}</span>}
        </div>

        {state.status === 'loading' && (
          <p className={styles.message} role="status">Se încarcă aparatele…</p>
        )}

        {state.status === 'error' && (
          <div className={styles.message}>
            <p role="alert">Aparatele nu au putut fi încărcate.</p>
            <button type="button" className={styles.retry} onClick={onRetry}>Reîncearcă</button>
          </div>
        )}

        {state.status === 'ready' && devices.length === 0 && (
          <p className={styles.message} role="status">Niciun aparat disponibil.</p>
        )}

        {devices.length > 0 && (
          <ul className={styles.deviceList}>
            {devices.map((device) => (
              <li key={device.id}>
                <button
                  type="button"
                  className={styles.deviceButton}
                  aria-pressed={device.id === selectedId}
                  onClick={() => setSelectedId((current) => current === device.id ? null : device.id)}
                >
                  <span className={styles.deviceIdentity}>
                    <strong>{device.locationName}</strong>
                    <span className={styles.deviceId}>{device.id}</span>
                  </span>
                  <DeviceStatus device={device} />
                  <DeviceReadingSummary reading={device.latestReading} isStale={staleReadingIds.has(device.id)} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
