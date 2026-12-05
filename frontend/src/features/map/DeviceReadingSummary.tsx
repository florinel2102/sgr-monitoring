import type { DeviceReading } from '../devices/types';
import styles from './MapScreen.module.css';

const percentFormat = new Intl.NumberFormat('ro-RO', {
  style: 'percent',
  maximumFractionDigits: 2,
});

const timeFormat = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function DeviceReadingSummary({ reading, isStale }: { reading: DeviceReading | null; isStale: boolean }) {
  if (!reading) {
    return <span className={styles.reading}>Încă nu există măsurători.</span>;
  }

  return (
    <span className={styles.reading}>
      <span>Umplere <strong>{percentFormat.format(reading.fillPercent / 100)}</strong></span>
      <span>Ora <time dateTime={reading.measuredAt}>{timeFormat.format(new Date(reading.measuredAt))}</time></span>
      {isStale && <span className={styles.staleReading}>Date vechi</span>}
    </span>
  );
}
