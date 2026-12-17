import { useEffect, useId, useRef, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePresence } from '@shared/hooks/usePresence';

import { formatNotificationTime } from './notification-time';
import type { AppNotification } from './notifications.service';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationList,
  useNotificationSummary,
} from './useNotifications';

function badgeLabel(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * Campana de avisos de Inventario. El panel se cierra con Escape, con un clic
 * fuera de él o al abrir un aviso con enlace.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panel = usePresence(open);
  const { unreadCount, announcement } = useNotificationSummary();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const label =
    unreadCount > 0
      ? `Avisos, ${unreadCount} sin leer`
      : 'Avisos, ninguno sin leer';

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        className="warehouse-icon-button relative"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" className="size-4.5" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-danger px-1 text-[0.625rem] leading-none font-bold text-surface"
          >
            {badgeLabel(unreadCount)}
          </span>
        )}
      </button>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {panel.present && (
        <section
          id={panelId}
          aria-label="Avisos"
          data-state={panel.state}
          data-motion="popover"
          onAnimationEnd={panel.onAnimationEnd}
          inert={!open}
          aria-hidden={open ? undefined : true}
          className="motion-pop absolute top-full right-0 z-50 mt-2 origin-top-right w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        >
          <NotificationsPanel
            unreadCount={unreadCount}
            onNavigate={() => setOpen(false)}
          />
        </section>
      )}
    </div>
  );
}

interface NotificationsPanelProps {
  unreadCount: number;
  onNavigate: () => void;
}

function NotificationsPanel({
  unreadCount,
  onNavigate,
}: NotificationsPanelProps) {
  const list = useNotificationList(true);
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const navigate = useNavigate();
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;

  // Carga la página siguiente cuando el final de la lista entra a la vista.
  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNextPage || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((entry) => entry.isIntersecting) &&
          !isFetchingNextPage
        )
          void fetchNextPage();
      },
      { root: scroller.current, rootMargin: '0px 0px 120px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  function open(notification: AppNotification) {
    if (!notification.readAt) markRead.mutate(notification.id);
    if (notification.link) {
      onNavigate();
      navigate(notification.link);
    }
  }

  return (
    <div className="flex max-h-[min(32rem,calc(100vh-7rem))] flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-sm font-bold">Avisos</h2>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-brand transition hover:bg-brand-soft disabled:opacity-50"
          disabled={unreadCount === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          <CheckCheck aria-hidden="true" className="size-4" />
          Marcar todo como leído
        </button>
      </div>
      {markAll.isError && (
        <p
          role="alert"
          className="bg-danger-soft px-4 py-2 text-xs text-danger"
        >
          No se pudieron marcar los avisos como leídos.
        </p>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            Cargando avisos…
          </p>
        ) : list.isError && items.length === 0 ? (
          <div className="space-y-3 px-4 py-8 text-center text-sm">
            <p className="text-muted">No se pudieron cargar los avisos.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => void list.refetch()}
            >
              Reintentar
            </button>
          </div>
        ) : items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            No tienes avisos.
          </p>
        ) : (
          <ul aria-label="Lista de avisos" className="divide-y divide-line">
            {items.map((notification) => (
              <li key={notification.id}>
                <button
                  type="button"
                  onClick={() => open(notification)}
                  className={`flex w-full gap-3 px-4 py-3 text-left transition hover:bg-surface-muted focus-visible:bg-surface-muted ${
                    notification.readAt ? '' : 'bg-brand-soft/60'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      notification.readAt ? 'bg-transparent' : 'bg-brand'
                    }`}
                  />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-sm font-semibold">
                      {notification.title}
                      {!notification.readAt && (
                        <span className="sr-only"> (sin leer)</span>
                      )}
                    </span>
                    <span className="block text-sm text-muted">
                      {notification.body}
                    </span>
                    <time
                      dateTime={notification.createdAt}
                      className="block text-xs text-muted"
                    >
                      {formatNotificationTime(notification.createdAt)}
                    </time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div ref={sentinel} aria-hidden="true" />
        {hasNextPage && (
          <div className="flex justify-center p-3">
            <button
              type="button"
              className="secondary"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {isFetchingNextPage && (
                <Loader2 aria-hidden="true" className="animate-spin" />
              )}
              {isFetchingNextPage ? 'Cargando…' : 'Cargar más avisos'}
            </button>
          </div>
        )}
        {!hasNextPage && items.length > 0 && (
          <p className="px-4 py-3 text-center text-xs text-muted">
            No hay más avisos.
          </p>
        )}
      </div>
    </div>
  );
}
