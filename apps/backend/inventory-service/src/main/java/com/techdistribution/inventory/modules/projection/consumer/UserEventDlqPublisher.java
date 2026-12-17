package com.techdistribution.inventory.modules.projection.consumer;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.projection.dlq.DlqIncidents;
import com.techdistribution.inventory.modules.projection.event.PermanentEventException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.ConsumerRecordRecoverer;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Publica en inventory.auth-users.dlq el mensaje original con su posición, el
 * error saneado, los intentos y la fecha (mismo formato que la DLQ de Purchases).
 * Espera el acknowledgement: si la DLQ falla lanza la excepción, el offset
 * original no se confirma y el mensaje se vuelve a procesar. Con el ack, registra
 * un incidente en dlq_incidents (que deja /health/ready en "degraded") y emite un
 * log de nivel ERROR con el prefijo "ALERTA DLQ" para el sistema de alertas.
 */
@Component
public class UserEventDlqPublisher implements ConsumerRecordRecoverer {

    private static final Logger log = LoggerFactory.getLogger(UserEventDlqPublisher.class);
    private static final Pattern SECRETS = Pattern.compile(
            "(bearer\\s+[a-z0-9_\\-.]+|password\\s*[:=]\\s*\\S+|secret\\s*[:=]\\s*\\S+)", Pattern.CASE_INSENSITIVE);
    private static final int MAX_ERROR_LENGTH = 500;

    private final KafkaTemplate<String, String> kafka;
    private final UsersConsumerProperties properties;
    private final JsonMapper jsonMapper;
    private final DlqIncidents incidents;

    public UserEventDlqPublisher(
            KafkaTemplate<String, String> kafka,
            UsersConsumerProperties properties,
            JsonMapper jsonMapper,
            DlqIncidents incidents) {
        this.kafka = kafka;
        this.properties = properties;
        this.jsonMapper = jsonMapper;
        this.incidents = incidents;
    }

    @Override
    public void accept(ConsumerRecord<?, ?> record, Exception exception) {
        Throwable cause = rootCause(exception);
        boolean permanent = cause instanceof PermanentEventException;
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("consumerGroup", properties.groupId());
        envelope.put("originalTopic", record.topic());
        envelope.put("partition", record.partition());
        envelope.put("offset", record.offset());
        envelope.put("partitionKey", record.key() == null ? null : record.key().toString());
        envelope.put("rawPayload", record.value() == null ? null : record.value().toString());
        envelope.put("payloadEncoding", "utf-8");
        envelope.put("errorType", cause.getClass().getSimpleName());
        envelope.put("errorMessage", sanitize(cause.getMessage()));
        envelope.put("attemptCount", permanent ? 1 : properties.maxAttempts());
        Instant failedAt = UtcTimestamps.now();
        envelope.put("failedAt", UtcTimestamps.format(failedAt));

        String key = record.key() == null ? null : record.key().toString();
        try {
            kafka.send(properties.dlqTopic(), key, jsonMapper.writeValueAsString(envelope))
                    .get(properties.dlqSendTimeoutSeconds(), TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Publicación en DLQ interrumpida", interrupted);
        } catch (ExecutionException | TimeoutException failure) {
            throw new IllegalStateException("No se pudo publicar en la DLQ; el offset no se confirma", failure);
        }
        log.error("ALERTA DLQ: evento de usuario enviado a {} ({}:{}@{}): {}", properties.dlqTopic(),
                record.topic(), record.partition(), record.offset(), envelope.get("errorMessage"));
        recordIncident(record, cause, (int) envelope.get("attemptCount"), (String) envelope.get("errorMessage"),
                failedAt);
    }

    /**
     * El mensaje ya está en la DLQ: si el registro falla no se relanza, porque eso
     * reprocesaría el evento y lo duplicaría en la DLQ. Solo queda en el log.
     */
    private void recordIncident(
            ConsumerRecord<?, ?> record, Throwable cause, int attempts, String errorMessage, Instant failedAt) {
        try {
            incidents.record(new DlqIncidents.Failure(properties.groupId(), record.topic(), record.partition(),
                    record.offset(), properties.dlqTopic(), cause.getClass().getSimpleName(), errorMessage,
                    attempts, failedAt));
        } catch (RuntimeException failure) {
            log.error("ALERTA DLQ: no se pudo registrar el incidente de {}:{}@{}", record.topic(),
                    record.partition(), record.offset(), failure);
        }
    }

    static String sanitize(String message) {
        String cleaned = SECRETS.matcher(message == null ? "Error desconocido" : message).replaceAll("[REDACTED]");
        cleaned = cleaned.replaceAll("\\s+", " ").strip();
        return cleaned.length() > MAX_ERROR_LENGTH ? cleaned.substring(0, MAX_ERROR_LENGTH) : cleaned;
    }

    private static Throwable rootCause(Throwable error) {
        Throwable current = error;
        while (current.getCause() != null && current.getCause() != current) {
            if (current instanceof PermanentEventException) {
                return current;
            }
            current = current.getCause();
        }
        return current;
    }
}
