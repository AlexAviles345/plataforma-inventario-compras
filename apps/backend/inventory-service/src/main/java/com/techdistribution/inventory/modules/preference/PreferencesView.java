package com.techdistribution.inventory.modules.preference;

import io.swagger.v3.oas.annotations.media.Schema;

/** Preferencias de la aplicación de Inventario del usuario autenticado. */
@Schema(name = "UserPreferences")
public record PreferencesView(
        @Schema(allowableValues = {"light", "dark", "system"}, example = "dark") String theme,
        @Schema(example = "2026-12-14T18:30:00.000000Z", nullable = true,
                description = "null mientras el usuario no haya guardado nada") String updatedAt) {
}
