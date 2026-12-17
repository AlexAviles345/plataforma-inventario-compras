package com.techdistribution.inventory.modules.logbook;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.security.AuthenticatedActor;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Contexto de la bitácora y eventos que escribe la aplicación.
 *
 * <p>Los triggers de {@code products} y {@code stock_adjustments} leen el contexto
 * de las variables de sesión {@code @logbook_*}. Cada operación lo declara con
 * {@link #describe} dentro de su transacción y antes de escribir; al terminar la
 * transacción se borra, porque la conexión vuelve al pool. Un cambio sin contexto
 * queda con origen DATABASE, igual que uno hecho desde un cliente SQL.
 */
@Component
public class Logbook {

    public static final String MODULE = "Catálogo de productos";
    public static final String CLIENT_IP_HEADER = "X-Client-Ip";

    private static final String CLEAR = """
            SET @logbook_source = NULL, @logbook_request_id = NULL, @logbook_user_id = NULL,
                @logbook_user_role = NULL, @logbook_ip = NULL, @logbook_user_agent = NULL,
                @logbook_action = NULL, @logbook_description = NULL, @logbook_transaction_id = NULL
            """;

    private final JdbcClient jdbc;

    public Logbook(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Declara quién, desde dónde y qué hace la transacción en curso. */
    public void describe(String action, String description, AuthenticatedActor actor, UUID requestId) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("describe requiere una transacción abierta");
        }
        Context context = Context.current(actor, requestId);
        jdbc.sql("""
                SET @logbook_source = ?, @logbook_request_id = ?, @logbook_user_id = ?,
                    @logbook_user_role = ?, @logbook_ip = ?, @logbook_user_agent = ?,
                    @logbook_action = ?, @logbook_description = ?, @logbook_transaction_id = NULL
                """)
                .params(context.source(), context.requestId(), context.userId(), context.userRole(),
                        context.ip(), context.userAgent(), action, description)
                .update();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                jdbc.sql(CLEAR).update();
            }
        });
    }

    /**
     * Registra una operación que el dominio rechazó. Se llama fuera de la
     * transacción de la operación, para que el rollback no se lleve el evento.
     */
    public void recordRejection(
            String action, String description, String recordId, ApiException error,
            AuthenticatedActor actor, UUID requestId) {
        Context context = Context.current(actor, requestId);
        jdbc.sql("""
                INSERT INTO logbook (source, module, entity, record_id, action, description, request_id,
                                     new_data, user_application, user_role, db_user, ip, user_agent,
                                     is_successful, error_message)
                VALUES (?, ?, 'Producto', ?, ?, ?, ?, JSON_OBJECT('code', ?), ?, ?, USER(), ?, ?, FALSE, ?)
                """)
                .params(context.source(), MODULE, recordId, action, description, context.requestId(),
                        error.code(), context.userId(), context.userRole(), context.ip(), context.userAgent(),
                        error.getMessage())
                .update();
    }

    private record Context(
            String source, String requestId, String userId, String userRole, String ip, String userAgent) {

        static Context current(AuthenticatedActor actor, UUID requestId) {
            HttpServletRequest request = RequestContextHolder.getRequestAttributes()
                    instanceof ServletRequestAttributes attributes ? attributes.getRequest() : null;
            String ip = null;
            String userAgent = null;
            if (request != null) {
                String header = request.getHeader(CLIENT_IP_HEADER);
                ip = clip((header == null || header.isBlank() ? request.getRemoteAddr() : header)
                        .strip().replaceFirst("^::ffff:", ""), 45);
                userAgent = clip(request.getHeader("User-Agent"), 500);
            }
            return new Context(
                    request != null ? "SYSTEM" : "JOB",
                    requestId != null ? requestId.toString() : null,
                    actor != null ? actor.userId().toString() : null,
                    actor != null ? actor.system() + ":" + actor.role() : null,
                    ip,
                    userAgent);
        }

        private static String clip(String value, int max) {
            if (value == null || value.isEmpty()) return null;
            return value.length() > max ? value.substring(0, max) : value;
        }
    }
}
