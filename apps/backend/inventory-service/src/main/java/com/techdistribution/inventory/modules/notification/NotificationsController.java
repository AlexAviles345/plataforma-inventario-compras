package com.techdistribution.inventory.modules.notification;

import com.techdistribution.inventory.common.api.ApiErrorResponse;
import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.ApiResponse;
import com.techdistribution.inventory.common.api.ErrorDetail;
import com.techdistribution.inventory.modules.product.dto.ProductRequests;
import com.techdistribution.inventory.security.AuthenticatedActor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping(path = "/api/inventory/me/notifications", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Avisos", description = "Avisos de la aplicación de Inventario del usuario autenticado.")
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401",
            description = "AUTHENTICATION_REQUIRED o INVALID_TOKEN",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403",
            description = "FORBIDDEN: token de otro sistema o rol sin permiso",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
})
public class NotificationsController {

    private static final Set<String> LIST_PARAMS = Set.of("cursor", "limit");

    private final NotificationService service;
    private final NotificationStreams streams;

    public NotificationsController(NotificationService service, NotificationStreams streams) {
        this.service = service;
        this.streams = streams;
    }

    @GetMapping
    @Operation(summary = "Avisos propios",
            description = "Más recientes primero. Para la página siguiente se envía cursor = nextCursor.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = PageEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400",
            description = "VALIDATION_ERROR (INVALID_CURSOR, OUT_OF_RANGE, UNKNOWN_FIELD)",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    public ApiResponse<NotificationView.Page> list(
            @Parameter(description = "nextCursor de la página anterior") @RequestParam(required = false) String cursor,
            @Parameter(description = "Entre 1 y " + NotificationService.MAX_PAGE_SIZE, example = "20")
            @RequestParam(required = false) String limit,
            @Parameter(hidden = true) @RequestParam Map<String, String> params,
            AuthenticatedActor actor, HttpServletResponse response) {
        List<ErrorDetail> errors = new ArrayList<>();
        for (String key : params.keySet()) {
            if (!LIST_PARAMS.contains(key)) errors.add(ErrorDetail.field(key, "UNKNOWN_FIELD", "Parámetro no permitido"));
        }
        UUID cursorId = null;
        if (cursor != null) {
            try {
                cursorId = UUID.fromString(cursor);
                if (!cursorId.toString().equalsIgnoreCase(cursor)) throw new IllegalArgumentException();
            } catch (IllegalArgumentException exception) {
                errors.add(ErrorDetail.field("cursor", "INVALID_UUID", "Debe ser un UUID válido"));
            }
        }
        int size = NotificationService.DEFAULT_PAGE_SIZE;
        if (limit != null) {
            try {
                size = Integer.parseInt(limit.strip());
            } catch (NumberFormatException exception) {
                size = 0;
            }
            if (size < 1 || size > NotificationService.MAX_PAGE_SIZE) {
                errors.add(ErrorDetail.field("limit", "OUT_OF_RANGE",
                        "Debe ser un entero entre 1 y " + NotificationService.MAX_PAGE_SIZE));
            }
        }
        if (!errors.isEmpty()) throw ApiException.validation(errors);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.of(200, "Avisos obtenidos exitosamente", service.list(actor.userId(), cursorId, size));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Marcar todos los avisos propios como leídos")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = UnreadEnvelope.class)))
    public ApiResponse<NotificationView.UnreadCount> readAll(AuthenticatedActor actor, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.of(200, "Avisos marcados como leídos", service.markAllRead(actor.userId()));
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Marcar un aviso propio como leído")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = UnreadEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "RESOURCE_NOT_FOUND",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    public ApiResponse<NotificationView.UnreadCount> read(
            @PathVariable String id, AuthenticatedActor actor, HttpServletResponse response) {
        UUID notificationId = ProductRequests.productId(id);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.of(200, "Aviso marcado como leído", service.markRead(actor.userId(), notificationId));
    }

    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Avisos en tiempo real (Server-Sent Events)",
            description = "Envía event: notifications con {unreadCount, latest} al conectar y cada vez que cambian; "
                    + "latido cada 9 s. Se cierra a los 5 minutos y el cliente se reconecta con su token vigente.")
    public SseEmitter stream(AuthenticatedActor actor, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setHeader("X-Accel-Buffering", "no");
        return streams.open(actor.userId());
    }

    @Schema(name = "NotificationPageResponse")
    record PageEnvelope(
            @Schema(example = "false") boolean error,
            @Schema(example = "200") int statusCode,
            String message,
            NotificationView.Page data) {
    }

    @Schema(name = "NotificationUnreadCountResponse")
    record UnreadEnvelope(
            @Schema(example = "false") boolean error,
            @Schema(example = "200") int statusCode,
            String message,
            NotificationView.UnreadCount data) {
    }
}
