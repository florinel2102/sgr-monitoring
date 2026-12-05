import { DeviceModeLabel } from '../../shared/ui/DeviceModeLabel';
import { getDeviceStatus } from './device-status';
import type { Device } from './types';
import styles from './DeviceStatus.module.css';

export function DeviceStatus({ device }: { device: Device }) {
  const { isFull, isIncidentLocked, isAccepting } = getDeviceStatus(device);
  const isFrozen = device.mode === 'maintenance';

  if (isAccepting) return <DeviceModeLabel mode="active" modeName="Disponibil" />;

  if (!isFrozen && !isFull && !isIncidentLocked) {
    return device.latestReading
      ? <DeviceModeLabel mode={device.mode} modeName={device.modeName} />
      : <DeviceModeLabel mode="pending" modeName="Stare în așteptare" />;
  }

  return (
    <span className={styles.status}>
      <strong>Colectare oprită</strong>
      <span className={styles.reasons}>
        {isFull && <DeviceModeLabel mode="maintenance" modeName="Plin" />}
        {isFrozen && (
          <DeviceModeLabel
            mode="maintenance"
            modeName={device.freezeReason === 'waitingForReturo' ? 'Așteaptă RetuRO' : device.modeName}
          />
        )}
        {isIncidentLocked && <DeviceModeLabel mode="incident" modeName="Suspiciune de manipulare" />}
      </span>
    </span>
  );
}
