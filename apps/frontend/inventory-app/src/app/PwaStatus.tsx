import { useEffect, useRef, useState } from 'react';

type ConnectionStatus = 'offline' | 'restored' | null;

export function PwaStatus() {
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    navigator.onLine ? null : 'offline',
  );
  const wasOffline = useRef(!navigator.onLine);

  useEffect(() => {
    let restoredTimer: number | undefined;
    const updateConnection = () => {
      window.clearTimeout(restoredTimer);
      if (!navigator.onLine) {
        wasOffline.current = true;
        setStatus('offline');
        return;
      }
      if (wasOffline.current) {
        wasOffline.current = false;
        setStatus('restored');
        restoredTimer = window.setTimeout(() => setStatus(null), 4_000);
      }
    };
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    return () => {
      window.clearTimeout(restoredTimer);
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      })
      .catch(console.error);
  }, []);

  if (!status) return null;

  return (
    <aside
      className={`fixed right-4 bottom-4 z-60 rounded-md border bg-surface px-4 py-3 text-sm shadow-xl ${
        status === 'offline'
          ? 'border-amber-200 text-amber-800'
          : 'border-emerald-200 text-emerald-800'
      }`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {status === 'offline'
        ? 'Sin conexión. Reconéctate para consultar o enviar cambios.'
        : 'Conexión restablecida. Ya puedes continuar.'}
    </aside>
  );
}
