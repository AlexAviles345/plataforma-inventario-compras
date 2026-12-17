package com.techdistribution.inventory.modules.product.dto;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.product.entity.Product;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;
import java.util.UUID;

/** Representación pública de un producto en la API. */
public record ProductView(
        UUID id,
        @Schema(example = "LAP-001") String sku,
        @Schema(example = "Laptop 14 pulgadas") String name,
        @Schema(allowableValues = "UNIT") String unit,
        long stockOnHand,
        boolean active,
        @Schema(description = "Versión actual; enviarla como expectedVersion al editar") long version,
        UUID createdBy,
        @Schema(description = "Nombre visible del creador según la proyección local; null si aún no se sincroniza",
                example = "Gestor de inventario", nullable = true) String createdByName,
        UUID updatedBy,
        @Schema(description = "Nombre visible del último editor según la proyección local; null si aún no se sincroniza",
                example = "Gestor de inventario", nullable = true) String updatedByName,
        @Schema(example = "2026-11-22T18:30:00.000000Z") String createdAt,
        @Schema(example = "2026-11-22T18:30:00.000000Z") String updatedAt) {

    /** Construye la vista con los nombres de autor ya resueltos (ver UserFullNames). */
    public static ProductView from(Product product, Map<UUID, String> fullNames) {
        return new ProductView(
                product.getId(),
                product.getSku(),
                product.getName(),
                product.getUnit(),
                product.getStockOnHand(),
                product.isActive(),
                product.getVersion(),
                product.getCreatedBy(),
                fullNames.get(product.getCreatedBy()),
                product.getUpdatedBy(),
                fullNames.get(product.getUpdatedBy()),
                UtcTimestamps.format(product.getCreatedAt()),
                UtcTimestamps.format(product.getUpdatedAt()));
    }
}
