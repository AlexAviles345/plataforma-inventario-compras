"""Servicios transaccionales del dominio de órdenes de compra."""

from apps.orders.services.idempotency_service import (
    IdempotentReplay,
    check_existing_idempotency_key,
    compute_canonical_request_hash,
    parse_idempotency_key_header,
    save_idempotency_record,
)
from apps.orders.services.order_service import (
    OrderCommandExecutionResult,
    PaginatedOrdersResult,
    cancel_purchase_order,
    create_purchase_order,
    get_purchase_order,
    get_purchase_orders_stats,
    list_purchase_order_history,
    list_purchase_orders,
    submit_purchase_order,
    update_purchase_order,
)
from apps.orders.services.product_catalog_service import (
    PaginatedProductsResult,
    list_product_catalog,
)

__all__ = [
    "IdempotentReplay",
    "OrderCommandExecutionResult",
    "PaginatedOrdersResult",
    "PaginatedProductsResult",
    "cancel_purchase_order",
    "check_existing_idempotency_key",
    "compute_canonical_request_hash",
    "create_purchase_order",
    "get_purchase_order",
    "get_purchase_orders_stats",
    "list_product_catalog",
    "list_purchase_order_history",
    "list_purchase_orders",
    "parse_idempotency_key_header",
    "save_idempotency_record",
    "submit_purchase_order",
    "update_purchase_order",
]
