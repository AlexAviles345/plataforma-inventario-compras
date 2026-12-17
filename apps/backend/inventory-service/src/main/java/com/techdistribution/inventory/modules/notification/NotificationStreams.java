package com.techdistribution.inventory.modules.notification;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Duration;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Flujos SSE de avisos. Cada flujo revisa la base cada 3 s y envía
 * {@code event: notifications} con el resumen cuando cambia; si no hubo nada
 * que enviar en 9 s manda un latido para que nginx (15 s de lectura) no lo
 * cierre. A los 5 minutos se cierra y el cliente se reconecta con su token
 * vigente, así un acceso revocado deja de recibir avisos en poco tiempo.
 */
@Component
public class NotificationStreams {

    static final Duration POLL = Duration.ofSeconds(3);
    static final Duration HEARTBEAT = Duration.ofSeconds(9);
    static final Duration MAX_DURATION = Duration.ofMinutes(5);
    static final long RECONNECT_MS = 5000;

    private static final Logger log = LoggerFactory.getLogger(NotificationStreams.class);

    private final NotificationService notifications;
    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(2, runnable -> {
        Thread thread = new Thread(runnable, "notification-streams");
        thread.setDaemon(true);
        return thread;
    });
    private final Set<Stream> open = ConcurrentHashMap.newKeySet();

    public NotificationStreams(NotificationService notifications) {
        this.notifications = notifications;
    }

    public SseEmitter open(UUID userId) {
        SseEmitter emitter = new SseEmitter(MAX_DURATION.toMillis());
        Stream stream = new Stream(userId, emitter);
        open.add(stream);
        emitter.onCompletion(stream::stop);
        emitter.onTimeout(stream::close);
        emitter.onError(error -> stream.close());
        try {
            emitter.send(SseEmitter.event().reconnectTime(RECONNECT_MS).comment("conectado"));
        } catch (IOException exception) {
            stream.close();
            return emitter;
        }
        stream.task = scheduler.scheduleWithFixedDelay(stream::check, 0, POLL.toMillis(), TimeUnit.MILLISECONDS);
        // Si el cliente se fue mientras se programaba, la tarea no debe quedar viva.
        if (stream.closed.get()) stream.task.cancel(false);
        return emitter;
    }

    /** Cierra todos los flujos abiertos (en pruebas y al apagar la aplicación). */
    public void closeAll() {
        open.forEach(Stream::close);
    }

    int openCount() {
        return open.size();
    }

    private final class Stream {

        private final UUID userId;
        private final SseEmitter emitter;
        private final AtomicBoolean closed = new AtomicBoolean();
        private final AtomicLong lastWrite = new AtomicLong(System.nanoTime());
        private volatile ScheduledFuture<?> task;
        private volatile String lastState = "";

        Stream(UUID userId, SseEmitter emitter) {
            this.userId = userId;
            this.emitter = emitter;
        }

        void check() {
            if (closed.get()) return;
            try {
                NotificationView.Summary summary = notifications.summary(userId);
                NotificationView latest = summary.latest();
                String state = summary.unreadCount() + "|"
                        + (latest == null ? "" : latest.id() + "|" + Objects.toString(latest.readAt(), ""));
                if (!state.equals(lastState)) {
                    lastState = state;
                    write(SseEmitter.event().name("notifications").data(summary, MediaType.APPLICATION_JSON));
                } else if (System.nanoTime() - lastWrite.get() >= HEARTBEAT.toNanos()) {
                    write(SseEmitter.event().comment("ping"));
                }
            } catch (IOException | IllegalStateException exception) {
                // El cliente se fue o el emisor ya terminó.
                close();
            } catch (RuntimeException exception) {
                log.warn("No se pudo revisar los avisos del flujo SSE", exception);
                close();
            }
        }

        private void write(SseEmitter.SseEventBuilder event) throws IOException {
            emitter.send(event);
            lastWrite.set(System.nanoTime());
        }

        /** Termina el flujo desde el servidor. */
        void close() {
            if (stop()) {
                emitter.complete();
            }
        }

        /** Deja de revisar; devuelve false si ya estaba detenido. */
        boolean stop() {
            if (!closed.compareAndSet(false, true)) return false;
            open.remove(this);
            ScheduledFuture<?> current = task;
            if (current != null) current.cancel(false);
            return true;
        }
    }

    @PreDestroy
    void shutdown() {
        closeAll();
        scheduler.shutdownNow();
    }
}
