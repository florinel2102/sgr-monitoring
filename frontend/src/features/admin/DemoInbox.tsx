import { useEffect, useState } from 'react';
import { getJson } from '../../shared/api/get-json';
import styles from './AdminScreen.module.css';

interface Notification {
  eventId: string;
  deviceId: string;
  recipient: string;
  subject: string;
  body: string;
  occurredAt: string;
}

const dateFormat = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function DemoInbox() {
  const [notifications, setNotifications] = useState<Notification[] | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;

    async function poll() {
      try {
        const messages = await getJson<Notification[]>('/api/devices/notifications', { signal, cache: 'no-store' });
        if (signal.aborted) return;
        setNotifications(messages);
        setHasError(false);
      } catch {
        if (!signal.aborted) setHasError(true);
      } finally {
        if (!signal.aborted) timer = window.setTimeout(poll, 2_000);
      }
    }

    void poll();

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <section className={styles.inbox} aria-labelledby="demo-inbox-title">
      <h2 id="demo-inbox-title">E-mailuri simulate</h2>
      {hasError && <p role="status">Mesajele nu au putut fi actualizate. Reîncercăm automat.</p>}
      {!notifications && !hasError && <p role="status">Se încarcă mesajele…</p>}
      {notifications?.length === 0 && !hasError && <p role="status">Încă nu sunt e-mailuri pentru incidente.</p>}
      {notifications && notifications.length > 0 && (
        <ul className={styles.letters}>
          {notifications.map((message) => (
            <li key={`${message.deviceId}/${message.eventId}`}>
              <details className={styles.letter}>
                <summary>
                  <strong>{message.subject}</strong>
                  <time dateTime={message.occurredAt}>{dateFormat.format(new Date(message.occurredAt))}</time>
                </summary>
                <span className={styles.caption}>{message.recipient} · {message.deviceId}</span>
                <p>{message.body}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
