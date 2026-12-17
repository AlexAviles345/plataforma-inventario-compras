package com.techdistribution.inventory.modules.product;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.api.PaginationMeta;
import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.logbook.Logbook;
import com.techdistribution.inventory.modules.logbook.LogbookAction;
import com.techdistribution.inventory.modules.notification.NotificationService;
import com.techdistribution.inventory.modules.outbox.ProductEventWriter;
import com.techdistribution.inventory.modules.product.dto.ProductRequests.CreateProduct;
import com.techdistribution.inventory.modules.product.dto.ProductRequests.ListQuery;
import com.techdistribution.inventory.modules.product.dto.ProductRequests.UpdateProduct;
import com.techdistribution.inventory.modules.product.dto.ProductStats;
import com.techdistribution.inventory.modules.product.dto.ProductView;
import com.techdistribution.inventory.modules.product.dto.StockAdjustmentView;
import com.techdistribution.inventory.modules.product.entity.Product;
import com.techdistribution.inventory.modules.product.entity.StockAdjustment;
import com.techdistribution.inventory.modules.product.repository.ProductRepository;
import com.techdistribution.inventory.modules.product.repository.StockAdjustmentRepository;
import com.techdistribution.inventory.modules.projection.UserFullNames;
import com.techdistribution.inventory.security.AuthenticatedActor;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceException;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso del catálogo. Cada cambio confirma producto, ajuste de stock (si
 * aplica) y fila del outbox en una única transacción local.
 */
@Service
public class ProductService {

    private final ProductRepository products;
    private final ProductEventWriter events;
    private final EntityManager entityManager;
    private final UserFullNames fullNames;
    private final Clock clock;
    private final StockAdjustmentRepository adjustments;
    private final NotificationService notifications;
    private final Logbook logbook;

    public ProductService(
            ProductRepository products,
            ProductEventWriter events,
            EntityManager entityManager,
            UserFullNames fullNames,
            Clock clock,
            StockAdjustmentRepository adjustments,
            NotificationService notifications,
            Logbook logbook) {
        this.products = products;
        this.events = events;
        this.entityManager = entityManager;
        this.fullNames = fullNames;
        this.clock = clock;
        this.adjustments = adjustments;
        this.notifications = notifications;
        this.logbook = logbook;
    }

    public record ProductPage(List<ProductView> products, PaginationMeta meta) {
    }

    public record AdjustmentPage(List<StockAdjustmentView> adjustments, PaginationMeta meta) {
    }

    @Transactional(readOnly = true)
    public AdjustmentPage history(UUID id, int page, int limit) {
        if (!products.existsById(id)) throw notFound();
        Page<StockAdjustment> result = adjustments.findByProductId(id, PageRequest.of(page - 1, limit,
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("productVersion"))));
        var names = fullNames.resolve(result.stream().map(StockAdjustment::getActorUserId).toList());
        return new AdjustmentPage(result.stream().map(item -> StockAdjustmentView.from(item, names)).toList(),
                PaginationMeta.of(page, limit, result.getTotalElements()));
    }

    @Transactional(readOnly = true)
    public ProductPage list(ListQuery query) {
        String field = query.sort().startsWith("-") ? query.sort().substring(1) : query.sort();
        Sort sort = Sort.by(new Sort.Order(query.sort().startsWith("-") ? Sort.Direction.DESC : Sort.Direction.ASC, field));
        if (!field.equals("name")) sort = sort.and(Sort.by("name"));
        sort = sort.and(Sort.by("id"));
        Page<Product> page = products.findAll(filter(query), PageRequest.of(query.page() - 1, query.limit(), sort));
        List<ProductView> views = views(page.getContent());
        return new ProductPage(views, PaginationMeta.of(query.page(), query.limit(), page.getTotalElements()));
    }

    @Transactional(readOnly = true)
    public ProductView get(UUID id) {
        return view(products.findById(id).orElseThrow(ProductService::notFound));
    }

    @Transactional(readOnly = true)
    public ProductStats stats() {
        ProductStats.Totals totals = products.computeTotals();
        List<ProductStats.StockItem> lowStock = products
                .findByActiveTrue(PageRequest.of(
                        0, 5, Sort.by(Sort.Order.asc("stockOnHand"), Sort.Order.asc("name"), Sort.Order.asc("id"))))
                .stream()
                .map(ProductStats.StockItem::from)
                .toList();
        List<ProductStats.StockItem> topStock = products
                .findByActiveTrue(PageRequest.of(
                        0, 5, Sort.by(Sort.Order.desc("stockOnHand"), Sort.Order.asc("name"), Sort.Order.asc("id"))))
                .stream()
                .map(ProductStats.StockItem::from)
                .toList();
        return new ProductStats(
                totals.totalProducts(),
                totals.activeProducts(),
                totals.inactiveProducts(),
                totals.outOfStockProducts(),
                totals.totalUnitsOnHand(),
                lowStock,
                topStock);
    }

    @Transactional
    public ProductView create(CreateProduct command, AuthenticatedActor actor, UUID requestId) {
        if (products.existsBySku(command.sku())) {
            throw skuConflict();
        }
        logbook.describe(LogbookAction.PRODUCT_CREATED,
                "Alta del producto " + command.sku() + " (" + command.name() + ") con "
                        + command.stockOnHand() + " en existencia",
                actor, requestId);
        Product product = Product.create(
                UUID.randomUUID(), command.sku(), command.name(), command.stockOnHand(), actor.userId(), now());
        entityManager.persist(product);
        entityManager.persist(StockAdjustment.initial(product, requestId));
        events.record(product, ProductEventWriter.PRODUCT_CREATED, requestId);
        flush();
        return view(product);
    }

    @Transactional
    public ProductView update(UUID id, UpdateProduct command, AuthenticatedActor actor, UUID requestId) {
        Product product = products.findByIdForUpdate(id).orElseThrow(ProductService::notFound);
        if (product.getVersion() != command.expectedVersion()) {
            throw ApiException.versionConflict();
        }
        boolean stockChanged = product.getStockOnHand() != command.stockOnHand();
        if (stockChanged && command.reason() == null) {
            throw ApiException.validation("reason", "REQUIRED", "Explica el motivo del ajuste de existencias");
        }
        if (!product.getSku().equals(command.sku()) && products.existsBySkuAndIdNot(command.sku(), id)) {
            throw skuConflict();
        }
        if (!product.differsFrom(command.sku(), command.name(), command.stockOnHand(), command.active())) {
            return view(product);
        }

        long previousStock = product.getStockOnHand();
        describeUpdate(product, command, stockChanged, actor, requestId);
        product.update(
                command.sku(), command.name(), command.stockOnHand(), command.active(), actor.userId(), now());
        if (stockChanged) {
            entityManager.persist(StockAdjustment.correction(product, previousStock, command.reason(), requestId));
            notifications.stockChanged(product.getId(), product.getSku(), product.getName(), product.isActive(),
                    previousStock, product.getStockOnHand(), actor.userId());
        }
        events.record(product, ProductEventWriter.PRODUCT_UPDATED, requestId);
        flush();
        return view(product);
    }

    /** La acción nombra el cambio principal; la descripción resume todos. */
    private void describeUpdate(
            Product product, UpdateProduct command, boolean stockChanged, AuthenticatedActor actor, UUID requestId) {
        String subject = "del producto " + product.getSku();
        String action;
        String description;
        if (stockChanged) {
            action = LogbookAction.STOCK_ADJUSTED;
            description = "Ajuste de existencias " + subject + ": " + product.getStockOnHand() + " → "
                    + command.stockOnHand() + ". Motivo: " + command.reason();
        } else if (product.isActive() != command.active()) {
            action = command.active() ? LogbookAction.PRODUCT_REACTIVATED : LogbookAction.PRODUCT_DEACTIVATED;
            description = (command.active() ? "Reactivación " : "Desactivación ") + subject;
        } else {
            action = LogbookAction.PRODUCT_UPDATED;
            description = "Edición " + subject;
        }
        logbook.describe(action, description, actor, requestId);
    }

    private ProductView view(Product product) {
        return views(List.of(product)).getFirst();
    }

    /** Resuelve en una sola consulta los nombres de creadores y editores de la página. */
    private List<ProductView> views(List<Product> page) {
        var names = fullNames.resolve(page.stream()
                .flatMap(product -> Stream.of(product.getCreatedBy(), product.getUpdatedBy()))
                .toList());
        return page.stream().map(product -> ProductView.from(product, names)).toList();
    }

    private static Specification<Product> filter(ListQuery query) {
        return (root, criteria, builder) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (query.active() != null) {
                predicates.add(builder.equal(root.get("active"), query.active()));
            }
            if (query.stockAtMost() != null) predicates.add(builder.lessThanOrEqualTo(root.get("stockOnHand"), query.stockAtMost()));
            if (query.sku() != null) predicates.add(builder.equal(root.get("sku"), query.sku()));
            if (query.search() != null) {
                String pattern = "%" + escapeLike(query.search()) + "%";
                predicates.add(builder.or(
                        builder.like(root.get("sku"), pattern, '\\'),
                        builder.like(root.get("name"), pattern, '\\')));
            }
            return builder.and(predicates.toArray(Predicate[]::new));
        };
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /** Fuerza los INSERT/UPDATE para traducir aquí la carrera de SKU duplicado. */
    private void flush() {
        try {
            entityManager.flush();
        } catch (PersistenceException exception) {
            if (isSkuUniqueViolation(exception)) {
                throw skuConflict();
            }
            throw exception;
        }
    }

    private static boolean isSkuUniqueViolation(Throwable exception) {
        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause.getMessage() != null && cause.getMessage().contains("uq_products_sku")) {
                return true;
            }
        }
        return false;
    }

    private java.time.Instant now() {
        return UtcTimestamps.truncate(clock.instant());
    }

    private static ApiException notFound() {
        return ApiException.notFound("Producto no encontrado");
    }

    private static ApiException skuConflict() {
        return new ApiException(HttpStatus.CONFLICT, "SKU_ALREADY_EXISTS", "Ya existe un producto con ese SKU");
    }
}
