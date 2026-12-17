import type { NotificationSummary } from './notifications.service';

export interface StreamEvent {
  event: string;
  data: string;
}

/**
 * Separa los eventos completos de un flujo text/event-stream. Devuelve lo que
 * sobra (un evento a medias) para unirlo con el siguiente fragmento. Acepta
 * "campo: valor" y "campo:valor", y omite comentarios (latidos) y retry.
 */
export function parseEventStream(buffer: string): {
  events: StreamEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n?/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: StreamEvent[] = [];
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length > 0) events.push({ event, data: data.join('\n') });
  }
  return { events, rest };
}

export class StreamUnavailableError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs?: number,
  ) {
    super(`El flujo de avisos respondió ${status}`);
  }
}

export interface NotificationStreamOptions {
  url: string;
  /** Token vigente en cada conexión: el flujo dura 5 min y el token se renueva. */
  getToken: () => string | undefined;
  onSummary: (summary: NotificationSummary) => void;
  /** true mientras el flujo está conectado; false mientras se reintenta. */
  onLiveChange: (live: boolean) => void;
  signal: AbortSignal;
}

const MAX_BACKOFF_MS = 60_000;

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function readStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const parsed = parseEventStream(
        buffer + decoder.decode(value, { stream: true }),
      );
      buffer = parsed.rest;
      parsed.events.forEach(onEvent);
    }
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/**
 * Mantiene abierto el flujo SSE de avisos con fetch (EventSource no permite
 * enviar el token en un header). Cuando el servidor lo cierra (a los 5 min) se
 * reconecta enseguida con el token vigente; si falla, reintenta con espera
 * creciente y avisa con onLiveChange(false) para que la app consulte la lista.
 */
export async function runNotificationStream({
  url,
  getToken,
  onSummary,
  onLiveChange,
  signal,
}: NotificationStreamOptions): Promise<void> {
  let failures = 0;
  while (!signal.aborted) {
    const token = getToken();
    try {
      if (!token) throw new StreamUnavailableError(401);
      const response = await fetch(new URL(url, window.location.href), {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
        signal,
      });
      if (!response.ok || !response.body) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        throw new StreamUnavailableError(
          response.status,
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1_000
            : undefined,
        );
      }
      let received = false;
      await readStream(
        response.body,
        (event) => {
          if (event.event !== 'notifications') return;
          received = true;
          failures = 0;
          onLiveChange(true);
          onSummary(JSON.parse(event.data) as NotificationSummary);
        },
        signal,
      );
      // Un cierre sin ningún evento no es el cierre normal de los 5 minutos:
      // se espera antes de reconectar para no insistir en un bucle.
      if (!received) throw new StreamUnavailableError(0);
    } catch (error) {
      if (signal.aborted) return;
      onLiveChange(false);
      failures += 1;
      const delay =
        error instanceof StreamUnavailableError && error.retryAfterMs
          ? error.retryAfterMs
          : Math.min(5_000 * 2 ** (failures - 1), MAX_BACKOFF_MS);
      await wait(delay, signal);
    }
  }
}
