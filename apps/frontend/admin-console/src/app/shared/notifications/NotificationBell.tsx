import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@shared/components/ui/popover';
import { cn } from '@shared/utils/cn';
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

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { unreadCount } = useNotificationSummary();
  const label =
    unreadCount > 0
      ? `Avisos, ${unreadCount} sin leer`
      : 'Avisos, ninguno sin leer';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={label}
        >
          <Bell aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] leading-none font-semibold text-white"
            >
              {badgeLabel(unreadCount)}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-2rem))] p-0"
        aria-label="Avisos"
      >
        <NotificationsPanel
          unreadCount={unreadCount}
          onNavigate={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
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
      void navigate(notification.link);
    }
  }

  return (
    <div className="flex max-h-[min(32rem,calc(100vh-6rem))] flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">Avisos</h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={unreadCount === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          <CheckCheck aria-hidden="true" />
          Marcar todo como leído
        </Button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Cargando avisos…
          </p>
        ) : list.isError && items.length === 0 ? (
          <div className="space-y-3 px-4 py-8 text-center text-sm">
            <p className="text-muted-foreground">
              No se pudieron cargar los avisos.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void list.refetch()}
            >
              Reintentar
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No tienes avisos.
          </p>
        ) : (
          <ul aria-label="Lista de avisos" className="divide-y">
            {items.map((notification) => (
              <li key={notification.id}>
                <button
                  type="button"
                  onClick={() => open(notification)}
                  className={cn(
                    'flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none',
                    !notification.readAt && 'bg-primary/5',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      notification.readAt ? 'bg-transparent' : 'bg-primary',
                    )}
                  />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-sm font-medium">
                      {notification.title}
                      {!notification.readAt && (
                        <span className="sr-only"> (sin leer)</span>
                      )}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {notification.body}
                    </span>
                    <time
                      dateTime={notification.createdAt}
                      className="block text-xs text-muted-foreground"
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
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {isFetchingNextPage && (
                <Loader2 aria-hidden="true" className="animate-spin" />
              )}
              {isFetchingNextPage ? 'Cargando…' : 'Cargar más avisos'}
            </Button>
          </div>
        )}
        {!hasNextPage && items.length > 0 && (
          <p className="px-4 py-3 text-center text-xs text-muted-foreground">
            No hay más avisos.
          </p>
        )}
      </div>
    </div>
  );
}
