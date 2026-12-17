const relative = new Intl.RelativeTimeFormat('es-MX', { numeric: 'auto' });
const absolute = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' });

/** Hora de un aviso: relativa durante la primera semana y fecha después. */
export function formatNotificationTime(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  const seconds = Math.round((now - date.getTime()) / 1_000);
  if (seconds < 60) return 'Hace un momento';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 7) return relative.format(-days, 'day');
  return absolute.format(date);
}
