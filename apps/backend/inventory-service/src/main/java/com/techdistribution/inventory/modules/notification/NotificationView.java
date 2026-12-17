package com.techdistribution.inventory.modules.notification;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;

/** Aviso de la aplicación de Inventario tal como lo ve su destinatario. */
@Schema(name = "Notification")
public record NotificationView(
        UUID id,
        @Schema(example = "LOW_STOCK", allowableValues = {"LOW_STOCK", "OUT_OF_STOCK", "ACCESS_CHANGED"}) String type,
        String title,
        String body,
        @Schema(nullable = true, example = "/productos/6f1c8d1e-1b7f-4d1f-9a37-3d2f9e1d7a10",
                description = "Ruta de la app a la que lleva el aviso") String link,
        @Schema(example = "2026-12-14T18:30:00.000000Z") String createdAt,
        @Schema(nullable = true, description = "null mientras no se lea") String readAt) {

    /** Página de la carga progresiva; nextCursor es null cuando no hay más. */
    @Schema(name = "NotificationPage")
    public record Page(List<NotificationView> items, @Schema(nullable = true) UUID nextCursor, long unreadCount) {
    }

    /** Lo que envía el flujo SSE: no leídos y el aviso más reciente. */
    @Schema(name = "NotificationSummary")
    public record Summary(long unreadCount, @Schema(nullable = true) NotificationView latest) {
    }

    @Schema(name = "NotificationUnreadCount")
    public record UnreadCount(long unreadCount) {
    }
}
