import { useEffect, useRef, useState } from 'react';

type ConnectionStatus = 'offline' | 'restored' | null;

export function PwaControls() {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    () => (navigator.onLine ? null : 'offline'),
  );
  const wasOffline = useRef(!navigator.onLine);
  const [waiting, setWaiting] = useState<ServiceWorker>();
  const [otherWindows, setOtherWindows] = useState(false);

  useEffect(() => {
    let restoredTimer: number | undefined;
    const connection = () => {
      if (!navigator.onLine) {
        window.clearTimeout(restoredTimer);
        wasOffline.current = true;
        setConnectionStatus('offline');
        return;
      }
      if (!wasOffline.current) return;
      wasOffline.current = false;
      setConnectionStatus('restored');
      restoredTimer = window.setTimeout(() => setConnectionStatus(null), 4_000);
    };
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      window.clearTimeout(restoredTimer);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    const changed = () => {
      if (registration?.waiting && workers.controller)
        setWaiting(registration.waiting);
    };
    const found = () => {
      installing?.removeEventListener('statechange', changed);
      installing = registration?.installing ?? null;
      installing?.addEventListener('statechange', changed);
      changed();
    };
    const message = (event: MessageEvent) => {
      if (event.data === 'CLOSE_OTHER_WINDOWS') setOtherWindows(true);
    };
    workers.addEventListener('message', message);
    void workers
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      })
      .then((result) => {
        if (disposed) return;
        registration = result;
        registration.addEventListener('updatefound', found);
        found();
      })
      .catch(console.error);
    return () => {
      disposed = true;
      workers.removeEventListener('message', message);
      registration?.removeEventListener('updatefound', found);
      installing?.removeEventListener('statechange', changed);
    };
  }, []);

  if (!connectionStatus && !waiting) return null;
  return (
    <aside className="fixed bottom-3 right-3 z-50 grid gap-2 rounded-lg border bg-background p-3 text-sm shadow">
      {connectionStatus && (
        <p role="status" aria-live="polite" aria-atomic="true">
          {connectionStatus === 'offline'
            ? 'Sin conexión. Reconéctate para enviar cambios.'
            : 'Conexión restablecida. Ya puedes continuar.'}
        </p>
      )}
      {waiting && (
        <>
          <p>
            {otherWindows
              ? 'Cierra las otras ventanas de la app antes de actualizar.'
              : 'Actualización disponible. Guarda tu trabajo antes de continuar.'}
          </p>
          <button
            onClick={() => {
              navigator.serviceWorker.addEventListener(
                'controllerchange',
                () => location.reload(),
                { once: true },
              );
              waiting.postMessage('UPDATE');
            }}
          >
            Actualizar
          </button>
        </>
      )}
    </aside>
  );
}
