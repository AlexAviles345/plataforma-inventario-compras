package com.techdistribution.inventory.modules.notification;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.UtcTimestamps;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Avisos de la aplicación de Inventario. Se guardan aquí y no en un servicio
 * común: cada sistema conserva los avisos de su propia app. La lista se pagina
 * por cursor (id del último aviso recibido) en orden de creación descendente,
 * para que la carga progresiva no repita ni salte avisos cuando llegan nuevos.
 */
@Service
public class NotificationService {

    public static final int DEFAULT_PAGE_SIZE = 20;
    public static final int MAX_PAGE_SIZE = 50;
    /** Por debajo de este número de unidades un producto activo tiene existencias bajas. */
    public static final long LOW_STOCK_THRESHOLD = 10;

    static final String LOW_STOCK = "LOW_STOCK";
    static final String OUT_OF_STOCK = "OUT_OF_STOCK";
    static final String ACCESS_CHANGED = "ACCESS_CHANGED";

    private static final Map<String, String> ROLE_LABELS =
            Map.of("ADMIN", "Administrador", "INVENTORY_MANAGER", "Gestor de inventario");

    private static final String COLUMNS =
            "BIN_TO_UUID(id) AS id, type, title, body, link, created_at, read_at";

    private final JdbcClient jdbc;
    private final Clock clock;

    public NotificationService(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    private record Anchor(LocalDateTime createdAt, byte[] id) {
    }

    @Transactional(readOnly = true)
    public NotificationView.Page list(UUID userId, UUID cursor, int limit) {
        String sql = "SELECT " + COLUMNS + " FROM notifications WHERE user_id = UUID_TO_BIN(:userId)";
        Anchor anchor = null;
        if (cursor != null) {
            anchor = jdbc.sql("""
                            SELECT created_at, id FROM notifications
                            WHERE id = UUID_TO_BIN(:id) AND user_id = UUID_TO_BIN(:userId)
                            """)
                    .param("id", cursor.toString())
                    .param("userId", userId.toString())
                    .query((rs, row) -> new Anchor(rs.getObject("created_at", LocalDateTime.class), rs.getBytes("id")))
                    .optional()
                    .orElseThrow(() -> ApiException.validation(
                            "cursor", "INVALID_CURSOR", "El cursor no corresponde a un aviso tuyo"));
            sql += " AND (created_at < :at OR (created_at = :at AND id < :anchorId))";
        }
        var statement = jdbc.sql(sql + " ORDER BY created_at DESC, id DESC LIMIT :take")
                .param("userId", userId.toString())
                .param("take", limit + 1);
        if (anchor != null) {
            statement = statement.param("at", anchor.createdAt()).param("anchorId", anchor.id());
        }
        List<NotificationView> rows = statement.query(NotificationService::view).list();
        List<NotificationView> items = rows.subList(0, Math.min(limit, rows.size()));
        UUID next = rows.size() > limit ? items.getLast().id() : null;
        return new NotificationView.Page(List.copyOf(items), next, unreadCount(userId));
    }

    @Transactional
    public NotificationView.UnreadCount markRead(UUID userId, UUID id) {
        int matched = jdbc.sql("""
                        UPDATE notifications SET read_at = COALESCE(read_at, :now)
                        WHERE id = UUID_TO_BIN(:id) AND user_id = UUID_TO_BIN(:userId)
                        """)
                .param("now", now())
                .param("id", id.toString())
                .param("userId", userId.toString())
                .update();
        if (matched == 0 && !exists(userId, id)) {
            throw ApiException.notFound("Aviso no encontrado");
        }
        return new NotificationView.UnreadCount(unreadCount(userId));
    }

    @Transactional
    public NotificationView.UnreadCount markAllRead(UUID userId) {
        jdbc.sql("UPDATE notifications SET read_at = :now WHERE user_id = UUID_TO_BIN(:userId) AND read_at IS NULL")
                .param("now", now())
                .param("userId", userId.toString())
                .update();
        return new NotificationView.UnreadCount(0);
    }

    @Transactional(readOnly = true)
    public NotificationView.Summary summary(UUID userId) {
        Optional<NotificationView> latest = jdbc.sql("SELECT " + COLUMNS + """
                         FROM notifications WHERE user_id = UUID_TO_BIN(:userId)
                        ORDER BY created_at DESC, id DESC LIMIT 1
                        """)
                .param("userId", userId.toString())
                .query(NotificationService::view)
                .optional();
        return new NotificationView.Summary(unreadCount(userId), latest.orElse(null));
    }

    /**
     * Avisa a los usuarios activos de Inventario (salvo quien hizo el cambio)
     * cuando un producto activo se agota o baja de {@value #LOW_STOCK_THRESHOLD}
     * unidades. Solo al cruzar el umbral: un ajuste dentro del mismo rango no
     * repite el aviso. Corre en la transacción del cambio de producto.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void stockChanged(UUID productId, String sku, String name, boolean active, long previousStock,
            long currentStock, UUID actorId) {
        if (!active || currentStock >= previousStock) {
            return;
        }
        String type;
        String title;
        String body;
        if (currentStock == 0) {
            type = OUT_OF_STOCK;
            title = "Producto agotado";
            body = name + " (" + sku + ") se quedó sin existencias.";
        } else if (currentStock <= LOW_STOCK_THRESHOLD && previousStock > LOW_STOCK_THRESHOLD) {
            type = LOW_STOCK;
            title = "Existencias bajas";
            body = name + " (" + sku + ") bajó a " + currentStock + (currentStock == 1 ? " unidad." : " unidades.");
        } else {
            return;
        }
        jdbc.sql("""
                INSERT INTO notifications (id, user_id, type, title, body, link, created_at)
                SELECT UUID_TO_BIN(UUID()), user_id, :type, :title, :body, :link, :now
                FROM user_projections
                WHERE active = TRUE
                  AND user_id <> UUID_TO_BIN(:actorId)
                  AND (JSON_CONTAINS(assignments, JSON_OBJECT('system', 'INVENTORY', 'role', 'ADMIN'))
                       OR JSON_CONTAINS(assignments, JSON_OBJECT('system', 'INVENTORY', 'role', 'INVENTORY_MANAGER')))
                """)
                .param("type", type)
                .param("title", title)
                .param("body", truncate(body, 500))
                .param("link", "/productos/" + productId)
                .param("now", now())
                .param("actorId", actorId.toString())
                .update();
    }

    /**
     * Avisa al usuario que recibió acceso a Inventario o cambió de rol. Lo llama
     * la proyección de usuarios dentro de su transacción.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void accessChanged(UUID userId, String role) {
        insert(userId, ACCESS_CHANGED, "Tus accesos cambiaron",
                "Ahora tienes el rol " + ROLE_LABELS.getOrDefault(role, role)
                        + " en Inventario. Si tu sesión se cerró, vuelve a iniciarla.",
                null);
    }

    private void insert(UUID userId, String type, String title, String body, String link) {
        jdbc.sql("""
                INSERT INTO notifications (id, user_id, type, title, body, link, created_at)
                VALUES (UUID_TO_BIN(:id), UUID_TO_BIN(:userId), :type, :title, :body, :link, :now)
                """)
                .param("id", UUID.randomUUID().toString())
                .param("userId", userId.toString())
                .param("type", type)
                .param("title", truncate(title, 200))
                .param("body", truncate(body, 500))
                .param("link", link)
                .param("now", now())
                .update();
    }

    private boolean exists(UUID userId, UUID id) {
        return jdbc.sql("SELECT COUNT(*) FROM notifications WHERE id = UUID_TO_BIN(:id) AND user_id = UUID_TO_BIN(:userId)")
                .param("id", id.toString())
                .param("userId", userId.toString())
                .query(Long.class)
                .single() > 0;
    }

    private long unreadCount(UUID userId) {
        return jdbc.sql("SELECT COUNT(*) FROM notifications WHERE user_id = UUID_TO_BIN(:userId) AND read_at IS NULL")
                .param("userId", userId.toString())
                .query(Long.class)
                .single();
    }

    private Timestamp now() {
        return Timestamp.from(UtcTimestamps.truncate(clock.instant()));
    }

    private static String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static NotificationView view(ResultSet rs, int row) throws SQLException {
        Timestamp readAt = rs.getTimestamp("read_at");
        return new NotificationView(
                UUID.fromString(rs.getString("id")),
                rs.getString("type"),
                rs.getString("title"),
                rs.getString("body"),
                rs.getString("link"),
                UtcTimestamps.format(rs.getTimestamp("created_at").toInstant()),
                readAt == null ? null : UtcTimestamps.format(readAt.toInstant()));
    }
}
