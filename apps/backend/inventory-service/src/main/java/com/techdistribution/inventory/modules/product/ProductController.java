package com.techdistribution.inventory.modules.product;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.ApiResponse;
import com.techdistribution.inventory.common.web.RequestIdFilter;
import com.techdistribution.inventory.modules.logbook.Logbook;
import com.techdistribution.inventory.modules.logbook.LogbookAction;
import com.techdistribution.inventory.modules.product.ProductApiDocs.CreateProductBody;
import com.techdistribution.inventory.modules.product.ProductApiDocs.ErrorEnvelope;
import com.techdistribution.inventory.modules.product.ProductApiDocs.ProductEnvelope;
import com.techdistribution.inventory.modules.product.ProductApiDocs.ProductPageEnvelope;
import com.techdistribution.inventory.modules.product.ProductApiDocs.StatsEnvelope;
import com.techdistribution.inventory.modules.product.ProductApiDocs.UpdateProductBody;
import com.techdistribution.inventory.modules.product.dto.ProductRequests;
import com.techdistribution.inventory.modules.product.dto.ProductStats;
import com.techdistribution.inventory.modules.product.dto.ProductView;
import com.techdistribution.inventory.modules.product.dto.StockAdjustmentView;
import com.techdistribution.inventory.security.AuthenticatedActor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping(path = "/api/inventory/products", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Productos", description = "Catálogo y existencias. Requiere token INVENTORY con rol ADMIN o INVENTORY_MANAGER.")
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401",
            description = "AUTHENTICATION_REQUIRED o INVALID_TOKEN",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class))),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403",
            description = "FORBIDDEN: token de otro sistema o rol sin permiso",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
})
public class ProductController {

    private final ProductService service;
    private final Logbook logbook;

    public ProductController(ProductService service, Logbook logbook) {
        this.service = service;
        this.logbook = logbook;
    }

    /** Solo los conflictos (409) dicen algo de quién intentó qué; validaciones y 404 no. */
    private void recordRejection(String action, String description, String recordId,
            ApiException error, AuthenticatedActor actor, UUID requestId) {
        if (error.status() == HttpStatus.CONFLICT) {
            logbook.recordRejection(action, description, recordId, error, actor, requestId);
        }
    }

    @GetMapping
    @Operation(summary = "Catálogo paginado", description = "search busca en SKU y nombre; sku es exacto; stockAtMost limita existencias. sort: name, stockOnHand, -stockOnHand, updatedAt, -updatedAt.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = ProductPageEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "VALIDATION_ERROR",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    public ApiResponse<List<ProductView>> list(
            @Parameter(description = "Página desde 1", example = "1") @RequestParam(required = false) String page,
            @Parameter(description = "Entre 1 y 100", example = "20") @RequestParam(required = false) String limit,
            @Parameter(description = "Texto contenido en SKU o nombre") @RequestParam(required = false) String search,
            @Parameter(description = "true o false") @RequestParam(required = false) String active,
            @Parameter(description = "Existencias máximas, desde 0") @RequestParam(required = false) String stockAtMost,
            @Parameter(description = "SKU exacto") @RequestParam(required = false) String sku,
            @Parameter(description = "name, stockOnHand, -stockOnHand, updatedAt o -updatedAt") @RequestParam(required = false) String sort,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> params,
            AuthenticatedActor actor) {
        for (var entry : params.entrySet()) {
            if (entry.getValue().size() != 1) throw ApiException.validation(
                    entry.getKey(), "DUPLICATE_QUERY_PARAMETER", "El parámetro no puede repetirse");
        }
        ProductService.ProductPage result = service.list(ProductRequests.parseList(params.toSingleValueMap()));
        return ApiResponse.paginated("Productos obtenidos exitosamente", result.products(), result.meta());
    }

    @GetMapping("/stats")
    @Operation(summary = "Estadísticas agregadas del catálogo")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = StatsEnvelope.class)))
    public ApiResponse<ProductStats> stats(AuthenticatedActor actor) {
        return ApiResponse.of(200, "Estadísticas de inventario obtenidas exitosamente", service.stats());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Detalle de un producto")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = ProductEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "RESOURCE_NOT_FOUND",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    public ApiResponse<ProductView> get(@PathVariable String id, AuthenticatedActor actor) {
        return ApiResponse.of(200, "Producto obtenido exitosamente", service.get(ProductRequests.productId(id)));
    }

    @GetMapping("/{id}/stock-adjustments")
    @Operation(summary = "Historial paginado de existencias", description = "Ordenado por fecha y versión descendentes.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = ProductApiDocs.AdjustmentPageEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "VALIDATION_ERROR",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "RESOURCE_NOT_FOUND",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    public ApiResponse<List<StockAdjustmentView>> history(@PathVariable String id,
            @Parameter(description = "Página desde 1") @RequestParam(required = false) String page,
            @Parameter(description = "Entre 1 y 100") @RequestParam(required = false) String limit,
            @Parameter(hidden = true) @RequestParam Map<String, String> params, AuthenticatedActor actor) {
        for (String key : params.keySet()) {
            if (!key.equals("page") && !key.equals("limit")) {
                throw ApiException.validation(
                        key, "UNKNOWN_FIELD", "Parámetro no permitido");
            }
        }
        var pagination = ProductRequests.parseList(page, limit, null, null);
        var result = service.history(ProductRequests.productId(id), pagination.page(), pagination.limit());
        return ApiResponse.paginated("Historial de existencias obtenido exitosamente", result.adjustments(), result.meta());
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Registrar producto",
            description = "Crea el producto con su existencia inicial y publica ProductCreated.",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(schema = @Schema(implementation = CreateProductBody.class))))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201",
            content = @Content(schema = @Schema(implementation = ProductEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "VALIDATION_ERROR",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "SKU_ALREADY_EXISTS",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    public ResponseEntity<ApiResponse<ProductView>> create(
            @RequestBody(required = false) JsonNode body, AuthenticatedActor actor, HttpServletRequest request) {
        ProductRequests.CreateProduct command = ProductRequests.parseCreate(body);
        UUID requestId = RequestIdFilter.requestId(request);
        ProductView created;
        try {
            created = service.create(command, actor, requestId);
        } catch (ApiException error) {
            recordRejection(LogbookAction.PRODUCT_CREATE_FAILED,
                    "Alta rechazada del producto " + command.sku(), null, error, actor, requestId);
            throw error;
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(201, "Producto creado exitosamente", created));
    }

    @PutMapping(path = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Editar, ajustar existencias o desactivar",
            description = "Exige expectedVersion. Un cambio de stock requiere reason y queda auditado. "
                    + "active:false desactiva lógicamente. Publica ProductUpdated.",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(schema = @Schema(implementation = UpdateProductBody.class))))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200",
            content = @Content(schema = @Schema(implementation = ProductEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "VALIDATION_ERROR",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "RESOURCE_NOT_FOUND",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409",
            description = "VERSION_CONFLICT o SKU_ALREADY_EXISTS",
            content = @Content(schema = @Schema(implementation = ErrorEnvelope.class)))
    public ApiResponse<ProductView> update(
            @PathVariable String id,
            @RequestBody(required = false) JsonNode body,
            AuthenticatedActor actor,
            HttpServletRequest request) {
        UUID productId = ProductRequests.productId(id);
        ProductRequests.UpdateProduct command = ProductRequests.parseUpdate(body);
        UUID requestId = RequestIdFilter.requestId(request);
        ProductView updated;
        try {
            updated = service.update(productId, command, actor, requestId);
        } catch (ApiException error) {
            recordRejection(LogbookAction.PRODUCT_UPDATE_FAILED,
                    "Edición rechazada del producto " + command.sku(), productId.toString(), error, actor, requestId);
            throw error;
        }
        return ApiResponse.of(200, "Producto actualizado exitosamente", updated);
    }
}
