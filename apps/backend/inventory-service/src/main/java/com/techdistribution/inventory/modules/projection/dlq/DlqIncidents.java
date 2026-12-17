package com.techdistribution.inventory.modules.projection.dlq;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Registro de mensajes enviados a la DLQ. Un incidente abierto marca el servicio
 * como degradado en /health/ready hasta que un operador lo resuelve. Si la misma
 * posición vuelve a la DLQ (por ejemplo, tras reprocesarla), el incidente se reabre.
 */
@Component
public class DlqIncidents {

    private final JdbcClient jdbc;

    public DlqIncidents(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Failure(
            String consumerGroup,
            String originalTopic,
            int partition,
            long offset,
            String dlqTopic,
            String errorType,
            String errorMessage,
            int attemptCount,
            Instant failedAt) {
    }

    public record Incident(
            long id,
            String originalTopic,
            int partition,
            long offset,
            String errorType,
            String errorMessage,
            int attemptCount,
            String failedAt) {
    }

    public void record(Failure failure) {
        jdbc.sql("""
                        INSERT INTO dlq_incidents (consumer_group, original_topic, partition_number, offset_value,
                                                   dlq_topic, error_type, error_message, attempt_count, failed_at)
                        VALUES (:group, :topic, :partition, :offset, :dlqTopic, :errorType, :errorMessage,
                                :attempts, :failedAt) AS incoming
                        ON DUPLICATE KEY UPDATE dlq_topic = incoming.dlq_topic,
                                                error_type = incoming.error_type,
                                                error_message = incoming.error_message,
                                                attempt_count = incoming.attempt_count,
                                                failed_at = incoming.failed_at,
                                                resolved_at = NULL,
                                                resolution_note = NULL
                        """)
                .param("group", failure.consumerGroup())
                .param("topic", failure.originalTopic())
                .param("partition", failure.partition())
                .param("offset", failure.offset())
                .param("dlqTopic", failure.dlqTopic())
                .param("errorType", truncate(failure.errorType(), 200))
                .param("errorMessage", truncate(failure.errorMessage(), 500))
                .param("attempts", failure.attemptCount())
                .param("failedAt", toDb(failure.failedAt()))
                .update();
    }

    public long countUnresolved() {
        return jdbc.sql("SELECT COUNT(*) FROM dlq_incidents WHERE resolved_at IS NULL").query(Long.class).single();
    }

    public List<Incident> listUnresolved() {
        return jdbc.sql("""
                        SELECT id, original_topic, partition_number, offset_value, error_type, error_message,
                               attempt_count, failed_at
                        FROM dlq_incidents WHERE resolved_at IS NULL ORDER BY failed_at, id
                        """)
                .query((rs, row) -> new Incident(
                        rs.getLong("id"),
                        rs.getString("original_topic"),
                        rs.getInt("partition_number"),
                        rs.getLong("offset_value"),
                        rs.getString("error_type"),
                        rs.getString("error_message"),
                        rs.getInt("attempt_count"),
                        UtcTimestamps.format(rs.getObject("failed_at", LocalDateTime.class).toInstant(ZoneOffset.UTC))))
                .list();
    }

    /** Resuelve un incidente abierto, o todos si {@code id} es null. Devuelve cuántos cerró. */
    public int resolve(Long id, String note, Instant now) {
        String condition = id == null ? "" : " AND id = :id";
        var statement = jdbc.sql("UPDATE dlq_incidents SET resolved_at = :now, resolution_note = :note "
                        + "WHERE resolved_at IS NULL" + condition)
                .param("now", toDb(now))
                .param("note", note == null || note.isBlank() ? null : truncate(note.strip(), 500));
        if (id != null) {
            statement = statement.param("id", id);
        }
        return statement.update();
    }

    private static LocalDateTime toDb(Instant instant) {
        return LocalDateTime.ofInstant(UtcTimestamps.truncate(instant), ZoneOffset.UTC);
    }

    private static String truncate(String value, int max) {
        return value.length() > max ? value.substring(0, max) : value;
    }
}
