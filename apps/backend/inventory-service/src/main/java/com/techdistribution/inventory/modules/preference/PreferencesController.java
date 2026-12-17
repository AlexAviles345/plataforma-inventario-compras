package com.techdistribution.inventory.modules.preference;

import com.techdistribution.inventory.common.api.ApiErrorResponse;
import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.ApiResponse;
import com.techdistribution.inventory.common.api.ErrorDetail;
import com.techdistribution.inventory.security.AuthenticatedActor;
import io.swagger.v3.oas.annotations.Operation;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping(path = "/api/inventory/me/preferences", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Preferencias", description = "Preferencias de interfaz del usuario autenticado en Inventario.")
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401",
            description = "AUTHENTICATION_REQUIRED o INVALID_TOKEN",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403",
            description = "FORBIDDEN: token de otro sistema o rol sin permiso",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
})
public class PreferencesController {

    static final Set<String> THEMES = Set.of("light", "dark", "system");

    private final PreferencesService service;

    public PreferencesController(PreferencesService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Preferencias propias",
            description = "Sin preferencias guardadas devuelve los valores predeterminados y updatedAt null.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = PreferencesEnvelope.class)))
    public ApiResponse<PreferencesView> get(AuthenticatedActor actor, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.of(200, "Preferencias obtenidas exitosamente", service.get(actor.userId()));
    }

    @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Guardar preferencias propias",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(schema = @Schema(implementation = UpdatePreferencesBody.class))))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = PreferencesEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "VALIDATION_ERROR",
            content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    public ApiResponse<PreferencesView> update(
            @RequestBody(required = false) JsonNode body, AuthenticatedActor actor, HttpServletResponse response) {
        String theme = parseTheme(body);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.of(200, "Preferencias guardadas exitosamente", service.update(actor.userId(), theme));
    }

    static String parseTheme(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw ApiException.validation(List.of(new ErrorDetail(null, "INVALID_BODY", "El cuerpo debe ser un objeto JSON")));
        }
        List<ErrorDetail> errors = new ArrayList<>();
        for (Map.Entry<String, JsonNode> property : body.properties()) {
            if (!property.getKey().equals("theme")) {
                errors.add(ErrorDetail.field(property.getKey(), "UNKNOWN_FIELD", "Campo no permitido"));
            }
        }
        JsonNode theme = body.get("theme");
        if (theme == null || theme.isNull()) {
            errors.add(ErrorDetail.field("theme", "REQUIRED", "Campo obligatorio"));
        } else if (!theme.isString() || !THEMES.contains(theme.stringValue())) {
            errors.add(ErrorDetail.field("theme", "INVALID_THEME", "Debe ser light, dark o system"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.validation(errors);
        }
        return theme.stringValue();
    }

    @Schema(name = "UpdatePreferencesRequest")
    record UpdatePreferencesBody(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"light", "dark", "system"})
            String theme) {
    }

    @Schema(name = "UserPreferencesResponse")
    record PreferencesEnvelope(
            @Schema(example = "false") boolean error,
            @Schema(example = "200") int statusCode,
            String message,
            PreferencesView data) {
    }
}
