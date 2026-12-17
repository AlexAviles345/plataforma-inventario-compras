import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockApiServer } from '@/test/server';
import { parseEventStream, runNotificationStream } from './notification-stream';
import type { NotificationSummary } from './notifications.service';

const STREAM_URL = '/api/purchases/me/notifications/stream';

describe('parseEventStream', () => {
  it('separa eventos completos y conserva el fragmento pendiente', () => {
    const { events, rest } = parseEventStream(
      'retry: 5000\n\n: ping\n\nevent: notifications\ndata: {"a":1}\n\nevent:notifications\ndata:{"b"',
    );
    expect(events).toEqual([{ event: 'notifications', data: '{"a":1}' }]);
    expect(rest).toBe('event:notifications\ndata:{"b"');

    expect(parseEventStream(`${rest}:2}\r\n\r\n`).events).toEqual([
      { event: 'notifications', data: '{"b":2}' },
    ]);
  });

  it('une las líneas de data de un mismo evento', () => {
    expect(parseEventStream('data: uno\ndata: dos\n\n').events).toEqual([
      { event: 'message', data: 'uno\ndos' },
    ]);
  });
});

function sseBody(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
}

describe('runNotificationStream', () => {
  afterEach(() => vi.useRealTimers());

  it('envía el token vigente, entrega cada resumen y se reconecta al cerrarse', async () => {
    const summary: NotificationSummary = { unreadCount: 2, latest: null };
    const tokens: (string | null)[] = [];
    let token = 'primero';
    mockApiServer.use(
      http.get(STREAM_URL, ({ request }) => {
        tokens.push(request.headers.get('authorization'));
        token = 'segundo';
        return new HttpResponse(
          sseBody([
            'retry: 5000\n\n',
            `event: notifications\ndata: ${JSON.stringify(summary).slice(0, 10)}`,
            `${JSON.stringify(summary).slice(10)}\n\n`,
          ]),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      }),
    );
    const controller = new AbortController();
    const received: NotificationSummary[] = [];
    const live: boolean[] = [];

    const running = runNotificationStream({
      url: STREAM_URL,
      getToken: () => token,
      signal: controller.signal,
      onLiveChange: (value) => live.push(value),
      onSummary: (value) => {
        received.push(value);
        if (received.length === 2) controller.abort();
      },
    });
    await running;

    expect(received).toEqual([summary, summary]);
    expect(tokens).toEqual(['Bearer primero', 'Bearer segundo']);
    expect(live).toEqual([true, true]);
  });

  it('espera lo que pide Retry-After cuando el servidor no tiene lugar', async () => {
    vi.useFakeTimers();
    let calls = 0;
    mockApiServer.use(
      http.get(STREAM_URL, () => {
        calls += 1;
        return HttpResponse.json(
          { error: true, statusCode: 429, code: 'RATE_LIMITED' },
          { status: 429, headers: { 'Retry-After': '30' } },
        );
      }),
    );
    const controller = new AbortController();
    const live: boolean[] = [];
    const running = runNotificationStream({
      url: STREAM_URL,
      getToken: () => 'token',
      signal: controller.signal,
      onLiveChange: (value) => live.push(value),
      onSummary: () => undefined,
    });

    await vi.waitFor(() => expect(live).toEqual([false]));
    await vi.advanceTimersByTimeAsync(29_000);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(calls).toBe(2));

    controller.abort();
    await running;
  });
});
