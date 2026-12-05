import { useId } from 'react';
import { getDeviceStatus } from '../devices/device-status';
import { DeviceStatus } from '../devices/DeviceStatus';
import type { Device, DevicesState } from '../devices/types';
import { DemoInbox } from './DemoInbox';
import { useDeviceCommand } from './use-device-command';
import styles from './AdminScreen.module.css';

const fillFormat = new Intl.NumberFormat('ro-RO', { style: 'percent', maximumFractionDigits: 2 });

function DeviceControls({ device, refreshDevices }: { device: Device; refreshDevices: () => void }) {
  const headingId = useId();
  const { state, send } = useDeviceCommand(device.id, refreshDevices);
  const { isFull, isIncidentLocked, isAccepting } = getDeviceStatus(device);
  const isFrozen = device.mode === 'maintenance';
  const isBusy = state.status === 'submitting' || state.status === 'pending';

  return (
    <article className={styles.device} aria-labelledby={headingId}>
      <div className={styles.identity}>
        <h2 id={headingId}>{device.locationName}</h2>
        <span className={styles.deviceId}>{device.id}</span>
        <span className={styles.caption}>
          {device.latestReading
            ? <>Umplere <strong>{fillFormat.format(device.latestReading.fillPercent / 100)}</strong></>
            : 'În așteptarea primei măsurători'}
        </span>
      </div>

      <div className={styles.deviceStatus}>
        <DeviceStatus device={device} />
      </div>

      <div className={styles.actions}>
        {device.mode === 'active' && (
          <button type="button" className={styles.action} disabled={isBusy}
            onClick={() => void send({ type: 'setMode', mode: 'maintenance' })}>
            Freeze
          </button>
        )}
        {isFrozen && (
          <button type="button" className={styles.action} disabled={isBusy}
            onClick={() => void send({ type: 'setMode', mode: 'active' })}>
            Unfreeze
          </button>
        )}
        {(device.mode === 'active' || isFrozen) && device.freezeReason !== 'waitingForReturo' && (
          <button type="button" className={styles.secondaryAction} disabled={isBusy}
            onClick={() => void send({ type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' })}>
            Freeze · Așteaptă RetuRO
          </button>
        )}
        {isFull && (
          <button type="button" className={styles.action} disabled={isBusy}
            onClick={() => void send({ type: 'replaceBag' })}>
            Sac schimbat
          </button>
        )}
        {device.id === 'sgr-03' && isAccepting && (
          <button type="button" className={styles.secondaryAction} disabled={isBusy}
            onClick={() => void send({ type: 'simulateDoorOpen' })}>
            Simulează deschiderea ușii
          </button>
        )}
        {isIncidentLocked && (
          <button type="button" className={styles.action} disabled={isBusy}
            onClick={() => void send({ type: 'resolveIncident' })}>
            Confirmă verificarea
          </button>
        )}
      </div>

      <div className={styles.feedback} role="status" aria-atomic="true">
        {state.status === 'submitting' && <p>Se trimite comanda…</p>}
        {state.status === 'pending' && (
          <p>
            <strong>În așteptare</strong>
            {state.pollFailed && <span>Starea comenzii este momentan indisponibilă. Reîncercăm automat.</span>}
          </p>
        )}
        {state.status === 'applied' && <p className={styles.applied}><strong>Aplicată</strong></p>}
        {state.status === 'expired' && <p className={styles.failed}><strong>Expirată</strong></p>}
        {state.status === 'failed' && (
          <p className={styles.failed}>
            <strong>Eșuată</strong>
            {state.reason && <span>{state.reason}</span>}
          </p>
        )}
        {state.status === 'submit-error' && (
          <p className={styles.failed}>Trimiterea comenzii nu a putut fi confirmată. Reîncearcă.</p>
        )}
        {state.status === 'unavailable' && <p className={styles.failed}>Comanda nu mai este disponibilă.</p>}
      </div>
    </article>
  );
}

export function AdminScreen({ state, onRetry }: { state: DevicesState; onRetry: () => void }) {
  if (state.status === 'loading') return <p className={styles.message} role="status">Se încarcă aparatele…</p>;

  if (state.status === 'error') {
    return (
      <div className={styles.message}>
        <p role="alert">Aparatele nu au putut fi încărcate.</p>
        <button type="button" className={styles.action} onClick={onRetry}>Reîncearcă</button>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      {state.devices.length === 0 ? (
        <p className={styles.message} role="status">Niciun aparat disponibil.</p>
      ) : (
        <ul className={styles.devices}>
          {state.devices.map((device) => (
            <li key={device.id}><DeviceControls device={device} refreshDevices={onRetry} /></li>
          ))}
        </ul>
      )}
      <DemoInbox />
    </div>
  );
}
