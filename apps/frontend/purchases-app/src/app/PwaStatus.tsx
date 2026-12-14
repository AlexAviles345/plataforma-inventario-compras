import { useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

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
      className={`fixed right-3 bottom-3 left-3 z-60 flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 text-sm shadow-xl sm:right-4 sm:bottom-4 sm:left-auto sm:max-w-md ${
        status === 'offline'
          ? 'border-amber-200 text-amber-800'
          : 'border-emerald-200 text-emerald-800'
      }`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-current/10">
        {status === 'offline' ? (
          <WifiOff aria-hidden="true" className="size-5" />
        ) : (
          <Wifi aria-hidden="true" className="size-5" />
        )}
      </span>
      <span>
        <strong className="block">
          {status === 'offline' ? 'Sin conexión' : 'Conexión restablecida'}
        </strong>
        <span className="block text-xs opacity-90">
          {status === 'offline'
            ? 'Reconéctate para consultar o enviar cambios.'
            : 'Ya puedes continuar.'}
        </span>
      </span>
    </aside>
  );
}
