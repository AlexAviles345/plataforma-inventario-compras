package com.techdistribution.inventory.modules.projection;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.notification.NotificationService;
import com.techdistribution.inventory.modules.projection.event.UserEvent;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Aplica un snapshot de usuario: en una sola transacción registra el evento en
 * inbox_events y actualiza user_projections solo si la versión es mayor. Los
 * duplicados no cambian nada y las versiones antiguas quedan como IGNORED_STALE.
 */
@Component
public class UserProjectionIngestor {

    public enum Outcome { APPLIED, IGNORED_STALE, DUPLICATE }

    /** Posición Kafka del mensaje; se guarda en la inbox para trazabilidad. */
    public record Position(String consumerGroup, String topic, int partition, long offset) {
    }

    private static final Set<String> INVENTORY_ROLES = Set.of("ADMIN", "INVENTORY_MANAGER");

    private record Current(long version, boolean active, String assignments) {
    }

    private final JdbcClient jdbc;
    private final JsonMapper jsonMapper;
    private final Clock clock;
    private final NotificationService notifications;

    public UserProjectionIngestor(
            JdbcClient jdbc, JsonMapper jsonMapper, Clock clock, NotificationService notifications) {
        this.jdbc = jdbc;
        this.jsonMapper = jsonMapper;
        this.clock = clock;
        this.notifications = notifications;
    }

    @Transactional
    public Outcome ingest(UserEvent event, String rawPayload, Position position) {
        boolean alreadyProcessed = jdbc.sql("SELECT COUNT(*) FROM inbox_events WHERE event_id = UUID_TO_BIN(:id)")
                .param("id", event.eventId().toString())
                .query(Long.class)
                .single() > 0;
        if (alreadyProcessed) {
            return Outcome.DUPLICATE;
        }

        LocalDateTime now = toDb(UtcTimestamps.truncate(clock.instant()));
        Outcome outcome = applySnapshot(event, now);
        insertInbox(event, rawPayload, position, outcome, now);
        return outcome;
    }

    /**
     * Inserta o actualiza la proyección solo si la versión es mayor que la guardada.
     * Lo usan el consumidor y el importador de snapshots; requiere transacción.
     */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public Outcome applySnapshot(UserEvent event, LocalDateTime now) {
        Optional<Current> current = jdbc.sql("""
                        SELECT entity_version, active, CAST(assignments AS CHAR) AS assignments
                        FROM user_projections WHERE user_id = UUID_TO_BIN(:id) FOR UPDATE
                        """)
                .param("id", event.userId().toString())
                .query((rs, row) -> new Current(
                        rs.getLong("entity_version"), rs.getBoolean("active"), rs.getString("assignments")))
                .optional();
        if (current.isEmpty()) {
            insertProjection(event, now);
            return Outcome.APPLIED;
        }
        if (event.entityVersion() > current.get().version()) {
            updateProjection(event, now);
            notifyAccessChange(current.get(), event);
            return Outcome.APPLIED;
        }
        return Outcome.IGNORED_STALE;
    }

    /**
     * Avisa en Inventario a quien recibió acceso o cambió de rol. Un usuario nuevo
     * en la proyección no recibe aviso: todavía no ha entrado a la app.
     */
    private void notifyAccessChange(Current previous, UserEvent event) {
        String role = event.active()
                ? event.assignments().stream()
                        .filter(assignment -> "INVENTORY".equals(assignment.system())
                                && INVENTORY_ROLES.contains(assignment.role()))
                        .map(UserEvent.Assignment::role)
                        .findFirst()
                        .orElse(null)
                : null;
        String previousRole = previous.active() ? inventoryRole(previous.assignments()) : null;
        if (role != null && !role.equals(previousRole)) {
            notifications.accessChanged(event.userId(), role);
        }
    }

    private String inventoryRole(String assignments) {
        for (JsonNode item : jsonMapper.readTree(assignments)) {
            JsonNode system = item.get("system");
            JsonNode role = item.get("role");
            if (system != null && "INVENTORY".equals(system.stringValue())
                    && role != null && INVENTORY_ROLES.contains(role.stringValue())) {
                return role.stringValue();
            }
        }
        return null;
    }

    public LocalDateTime now() {
        return toDb(UtcTimestamps.truncate(clock.instant()));
    }

    private void insertProjection(UserEvent event, LocalDateTime now) {
        jdbc.sql("""
                INSERT INTO user_projections (user_id, email, given_names, first_surname, second_surname, active,
                                              assignments, entity_version, source_event_id, source_event_at,
                                              projected_at)
                VALUES (UUID_TO_BIN(:userId), :email, :givenNames, :firstSurname, :secondSurname, :active,
                        :assignments, :version,
                        UUID_TO_BIN(:eventId), :eventAt, :now)
                """)
                .params(projectionParams(event, now))
                .update();
    }

    private void updateProjection(UserEvent event, LocalDateTime now) {
        jdbc.sql("""
                UPDATE user_projections
                SET email = :email, given_names = :givenNames, first_surname = :firstSurname,
                    second_surname = :secondSurname, active = :active, assignments = :assignments,
                    entity_version = :version, source_event_id = UUID_TO_BIN(:eventId),
                    source_event_at = :eventAt, projected_at = :now
                WHERE user_id = UUID_TO_BIN(:userId)
                """)
                .params(projectionParams(event, now))
                .update();
    }

    private Map<String, Object> projectionParams(UserEvent event, LocalDateTime now) {
        List<Map<String, String>> assignments = event.assignments().stream()
                .map(assignment -> Map.of("system", assignment.system(), "role", assignment.role()))
                .toList();
        // HashMap: el segundo apellido puede ser nulo y Map.of no lo admite.
        Map<String, Object> params = new HashMap<>();
        params.put("userId", event.userId().toString());
        params.put("email", event.email());
        params.put("givenNames", event.givenNames());
        params.put("firstSurname", event.firstSurname());
        params.put("secondSurname", event.secondSurname());
        params.put("active", event.active());
        params.put("assignments", jsonMapper.writeValueAsString(assignments));
        params.put("version", event.entityVersion());
        params.put("eventId", event.eventId().toString());
        params.put("eventAt", toDb(event.occurredAt()));
        params.put("now", now);
        return params;
    }

    private void insertInbox(UserEvent event, String rawPayload, Position position, Outcome outcome,
            LocalDateTime now) {
        jdbc.sql("""
                INSERT INTO inbox_events (event_id, consumer_group, topic, partition_number, offset_value,
                                          aggregate_id, event_type, schema_version, entity_version,
                                          correlation_id, event_occurred_at, payload_hash, outcome, processed_at)
                VALUES (UUID_TO_BIN(:eventId), :group, :topic, :partition, :offset, UUID_TO_BIN(:aggregateId),
                        :eventType, 1, :version, UUID_TO_BIN(:correlationId), :occurredAt, :hash, :outcome, :now)
                """)
                .param("eventId", event.eventId().toString())
                .param("group", position.consumerGroup())
                .param("topic", position.topic())
                .param("partition", position.partition())
                .param("offset", position.offset())
                .param("aggregateId", event.userId().toString())
                .param("eventType", event.eventType())
                .param("version", event.entityVersion())
                .param("correlationId", event.correlationId().toString())
                .param("occurredAt", toDb(event.occurredAt()))
                .param("hash", sha256(rawPayload))
                .param("outcome", outcome.name())
                .param("now", now)
                .update();
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static LocalDateTime toDb(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
