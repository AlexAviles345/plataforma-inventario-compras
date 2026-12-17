package com.techdistribution.inventory.modules.logbook;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.ApiResponse;
import com.techdistribution.inventory.common.api.ErrorDetail;
import com.techdistribution.inventory.common.api.PaginationMeta;
import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.product.dto.ProductRequests;
import com.techdistribution.inventory.security.AuthenticatedActor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Bitácora de Inventory: cambios del catálogo y operaciones rechazadas. Solo ADMIN. */
@RestController
@RequestMapping(path = "/api/inventory/logbook", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Bitácora", description = "Cambios de productos y existencias. Solo ADMIN con token INVENTORY.")
@SecurityRequirement(name = "bearerAuth")
public class LogbookController {

    private static final Set<String> SOURCES = Set.of("SYSTEM", "JOB", "DATABASE");
    private static final Set<String> ALLOWED = Set.of("page", "limit", "from", "to", "source", "success",
            "action", "module", "table", "recordId", "userId", "requestId", "operationOf", "search");

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public LogbookController(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public record LogbookUser(String id, String fullName, String email) {
    }

    public record LogbookEntry(
            String id, String source, String module, String entity, String affectedTable, String operation,
            String recordId, String action, String description, String transactionId, String requestId,
            JsonNode previousData, JsonNode newData, LogbookUser user, String userRole, String dbUser, String ip,
            String userAgent, boolean isSuccessful, String errorMessage, String createdAt) {
    }

    @GetMapping
    @Operation(summary = "Consultar la bitácora de Inventory",
            description = "Más reciente primero; los filtros se combinan. recordId con el id de un producto "
                    + "trae también sus ajustes de existencias. search busca en la descripción y el correo.")
    public ApiResponse<List<LogbookEntry>> list(
            @Parameter(description = "Página desde 1") @RequestParam(required = false) String page,
            @Parameter(description = "Entre 1 y 100") @RequestParam(required = false) String limit,
            @Parameter(description = "Instante ISO 8601 con zona") @RequestParam(required = false) String from,
            @Parameter(description = "Instante ISO 8601 con zona") @RequestParam(required = false) String to,
            @Parameter(description = "SYSTEM, JOB o DATABASE") @RequestParam(required = false) String source,
            @Parameter(description = "true o false") @RequestParam(required = false) String success,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String module,
            @RequestParam(required = false) String table,
            @RequestParam(required = false) String recordId,
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String requestId,
            @Parameter(description = "Id de una entrada: la devuelve con las demás filas de su transacción")
            @RequestParam(required = false) String operationOf,
            @RequestParam(required = false) String search,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> params,
            AuthenticatedActor actor) {
        if (!"ADMIN".equals(actor.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Solo un administrador puede consultar la bitácora");
        }
        for (Map.Entry<String, List<String>> entry : params.entrySet()) {
            if (!ALLOWED.contains(entry.getKey())) {
                throw ApiException.validation(entry.getKey(), "UNKNOWN_FIELD", "Parámetro no permitido");
            }
            if (entry.getValue().size() != 1) {
                throw ApiException.validation(entry.getKey(), "DUPLICATE_QUERY_PARAMETER", "El parámetro no puede repetirse");
            }
        }
        ProductRequests.ListQuery pagination = ProductRequests.parseList(page, limit, search, null);

        List<ErrorDetail> errors = new ArrayList<>();
        List<String> where = new ArrayList<>();
        List<Object> values = new ArrayList<>();
        if (from != null) condition(where, values, "l.created_at >= ?", instant("from", from, errors));
        if (to != null) condition(where, values, "l.created_at <= ?", instant("to", to, errors));
        if (source != null) {
            if (!SOURCES.contains(source)) errors.add(ErrorDetail.field("source", "INVALID_SOURCE", "Debe ser SYSTEM, JOB o DATABASE"));
            condition(where, values, "l.source = ?", source);
        }
        if (success != null) {
            if (!success.equals("true") && !success.equals("false")) {
                errors.add(ErrorDetail.field("success", "INVALID_BOOLEAN", "Debe ser true o false"));
            }
            condition(where, values, "l.is_successful = ?", success.equals("true"));
        }
        if (action != null) condition(where, values, "l.action = ?", text("action", action, errors));
        if (module != null) condition(where, values, "l.module = ?", text("module", module, errors));
        if (table != null) condition(where, values, "l.affected_table = ?", text("table", table, errors));
        if (userId != null) condition(where, values, "l.user_application = ?", uuid("userId", userId, errors));
        if (requestId != null) condition(where, values, "l.request_id = ?", uuid("requestId", requestId, errors));
        if (recordId != null) {
            // Los ajustes usan «producto:ajuste»: el id de un producto trae también sus ajustes.
            String value = text("recordId", recordId, errors);
            where.add("(l.record_id = ? OR l.record_id LIKE ? ESCAPE '\\\\')");
            values.add(value);
            values.add(escapeLike(value) + ":%");
        }
        if (operationOf != null) {
            // Una operación son todas las filas de su transacción (o solo la entrada).
            Long id = entryId("operationOf", operationOf, errors);
            where.add("(l.id = ? OR l.transaction_id = (SELECT o.transaction_id FROM logbook o WHERE o.id = ?))");
            values.add(id);
            values.add(id);
        }
        if (pagination.search() != null && !pagination.search().isEmpty()) {
            String pattern = "%" + escapeLike(pagination.search()) + "%";
            where.add("(l.description LIKE ? ESCAPE '\\\\' OR u.email LIKE ? ESCAPE '\\\\')");
            values.add(pattern);
            values.add(pattern);
        }
        if (!errors.isEmpty()) throw ApiException.validation(errors);

        String clause = where.isEmpty() ? "" : "WHERE " + String.join(" AND ", where);
        values.add(pagination.limit());
        values.add((pagination.page() - 1) * pagination.limit());
        long[] total = {0};
        // Columnas y condiciones son fijas; los valores van siempre como parámetros.
        List<LogbookEntry> entries = jdbc.sql("""
                SELECT l.*, u.email, u.given_names, u.first_surname, u.second_surname, COUNT(*) OVER () AS total
                  FROM logbook l
                  LEFT JOIN user_projections u ON BIN_TO_UUID(u.user_id) = l.user_application
                """ + clause + """
                 ORDER BY l.created_at DESC, l.id DESC
                 LIMIT ? OFFSET ?
                """)
                .params(values)
                .query((rs, row) -> {
                    total[0] = rs.getLong("total");
                    String user = rs.getString("user_application");
                    String fullName = String.join(" ", java.util.stream.Stream.of(
                                    rs.getString("given_names"), rs.getString("first_surname"), rs.getString("second_surname"))
                            .filter(part -> part != null && !part.isBlank()).toList());
                    return new LogbookEntry(
                            rs.getString("id"), rs.getString("source"), rs.getString("module"), rs.getString("entity"),
                            rs.getString("affected_table"), rs.getString("operation"), rs.getString("record_id"),
                            rs.getString("action"), rs.getString("description"), rs.getString("transaction_id"),
                            rs.getString("request_id"), parse(rs.getString("previous_data")),
                            parse(rs.getString("new_data")),
                            user == null ? null : new LogbookUser(user, fullName.isEmpty() ? null : fullName, rs.getString("email")),
                            rs.getString("user_role"), rs.getString("db_user"), rs.getString("ip"),
                            rs.getString("user_agent"), rs.getBoolean("is_successful"), rs.getString("error_message"),
                            UtcTimestamps.format(rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC)));
                })
                .list();
        return ApiResponse.paginated("Bitácora obtenida exitosamente", entries,
                PaginationMeta.of(pagination.page(), pagination.limit(), total[0]));
    }

    private JsonNode parse(String value) {
        return value == null ? null : json.readTree(value);
    }

    private static void condition(List<String> where, List<Object> values, String sql, Object value) {
        where.add(sql);
        values.add(value);
    }

    private static LocalDateTime instant(String field, String raw, List<ErrorDetail> errors) {
        try {
            Instant instant = OffsetDateTime.parse(raw.strip()).toInstant();
            return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
        } catch (DateTimeParseException exception) {
            errors.add(ErrorDetail.field(field, "INVALID_DATETIME", "Debe ser un instante ISO 8601 con zona horaria"));
            return null;
        }
    }

    private static String uuid(String field, String raw, List<ErrorDetail> errors) {
        try {
            UUID value = UUID.fromString(raw.strip());
            if (value.toString().equalsIgnoreCase(raw.strip())) return value.toString();
        } catch (IllegalArgumentException ignored) {
            // Se reporta abajo.
        }
        errors.add(ErrorDetail.field(field, "INVALID_UUID", "Debe ser un UUID válido"));
        return null;
    }

    private static Long entryId(String field, String raw, List<ErrorDetail> errors) {
        if (raw.matches("[1-9]\\d{0,17}")) return Long.valueOf(raw);
        errors.add(ErrorDetail.field(field, "INVALID_VALUE", "Debe ser un identificador numérico"));
        return null;
    }

    private static String text(String field, String raw, List<ErrorDetail> errors) {
        String value = raw.strip();
        if (value.isEmpty() || value.length() > 255) {
            errors.add(ErrorDetail.field(field, "INVALID_VALUE", "Debe tener entre 1 y 255 caracteres"));
        }
        return value;
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
