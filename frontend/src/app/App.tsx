import { useEffect } from 'react';
import { AdminScreen } from '../features/admin/AdminScreen';
import { useDevices } from '../features/devices/use-devices';
import { MapScreen } from '../features/map/MapScreen';
import styles from './App.module.css';

export function App() {
  const { state, retry } = useDevices();
  const isAdmin = /^\/admin\/?$/.test(window.location.pathname);

  useEffect(() => {
    if (isAdmin) document.title = 'Administrare aparate | Monitorizare SGR';
  }, [isAdmin]);

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.brand}>Monitorizare <span>SGR</span></div>
          <nav className={styles.navigation} aria-label="Navigare principală">
            <a href="/" aria-current={!isAdmin ? 'page' : undefined}>Hartă</a>
            <a href="/admin" aria-current={isAdmin ? 'page' : undefined}>Administrare</a>
          </nav>
          <span className={styles.demo}>Date simulate</span>
        </div>
      </header>
      <main className={styles.main}>
        <p className={styles.city}>Cluj-Napoca</p>
        <h1 className={styles.title}>{isAdmin ? 'Administrare aparate' : 'Puncte de returnare'}</h1>
        {isAdmin ? <AdminScreen state={state} onRetry={retry} /> : <MapScreen state={state} onRetry={retry} />}
      </main>
    </>
  );
}
