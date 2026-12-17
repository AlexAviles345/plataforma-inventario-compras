import re
from dataclasses import dataclass
from typing import Any

from django.db.models import Q
from django.db.models.functions import Lower

from apps.orders.serializers import serialize_product_projection
from apps.projections.models import ProductProjection
from core.api_response import parse_pagination_params
from core.exceptions import DomainValidationError, FieldErrorDetail

ALLOWED_PRODUCT_QUERY_PARAMS = frozenset({"page", "limit", "search", "active"})
MAX_PRODUCT_SEARCH_LENGTH = 200
CONTROL_CHARACTERS_PATTERN = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class PaginatedProductsResult:
    items: list[dict[str, Any]]
    page: int
    limit: int
    total: int


def _validate_query_shape(query_params: Any) -> None:
    details: list[FieldErrorDetail] = []
    for key in query_params.keys():
        if key not in ALLOWED_PRODUCT_QUERY_PARAMS:
            details.append(
                FieldErrorDetail(
                    field=key,
                    code="UNKNOWN_QUERY_PARAMETER",
                    message="El parámetro de consulta no está permitido",
                )
            )
            continue
        if hasattr(query_params, "getlist") and len(query_params.getlist(key)) > 1:
            details.append(
                FieldErrorDetail(
                    field=key,
                    code="DUPLICATE_QUERY_PARAMETER",
                    message="El parámetro de consulta no puede repetirse",
                )
            )
    if details:
        raise DomainValidationError(
            "Los parámetros de consulta son inválidos",
            details=details,
        )


def _parse_search(query_params: Any) -> str:
    raw_search = query_params.get("search")
    if raw_search is None:
        return ""
    search = str(raw_search)
    if len(search) > MAX_PRODUCT_SEARCH_LENGTH:
        raise DomainValidationError(
            "Los parámetros de consulta son inválidos",
            details=[
                FieldErrorDetail(
                    field="search",
                    code="SEARCH_TOO_LONG",
                    message=f"No debe exceder {MAX_PRODUCT_SEARCH_LENGTH} caracteres",
                )
            ],
        )
    return CONTROL_CHARACTERS_PATTERN.sub(" ", search).strip()


def _parse_active(query_params: Any) -> bool:
    raw_active = query_params.get("active")
    if raw_active is None:
        return True
    normalized = str(raw_active).strip().lower()
    if normalized == "true":
        return True
    if normalized == "false":
        return False
    raise DomainValidationError(
        "Los parámetros de consulta son inválidos",
        details=[
            FieldErrorDetail(
                field="active",
                code="INVALID_BOOLEAN",
                message="Debe ser true o false",
            )
        ],
    )


def list_product_catalog(query_params: Any) -> PaginatedProductsResult:
    _validate_query_shape(query_params)
    page, limit = parse_pagination_params(query_params)
    search = _parse_search(query_params)
    active = _parse_active(query_params)

    queryset = ProductProjection.objects.filter(active=active)
    if search:
        queryset = queryset.filter(Q(sku__icontains=search) | Q(name__icontains=search))
    queryset = queryset.order_by(Lower("name"), Lower("sku"), "product_id")

    total = queryset.count()
    offset = (page - 1) * limit
    products = queryset[offset : offset + limit]
    return PaginatedProductsResult(
        items=[serialize_product_projection(product) for product in products],
        page=page,
        limit=limit,
        total=total,
    )
