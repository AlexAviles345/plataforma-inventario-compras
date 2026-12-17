from typing import ClassVar

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import viewsets
from rest_framework.request import Request
from rest_framework.response import Response

from apps.orders.serializers import ProductCatalogListEnvelopeDocSerializer
from apps.orders.services import list_product_catalog
from core.api_response import paginated_response


class ProductCatalogViewSet(viewsets.ViewSet):
    """Catálogo de productos proyectado localmente en el servicio de Compras."""

    http_method_names: ClassVar[list[str]] = ["get", "head", "options"]

    @extend_schema(
        summary="Listar productos disponibles para compras",
        parameters=[
            OpenApiParameter(
                name="page",
                type=OpenApiTypes.INT,
                location=OpenApiParameter.QUERY,
                required=False,
                description="Número de página (>= 1).",
            ),
            OpenApiParameter(
                name="limit",
                type=OpenApiTypes.INT,
                location=OpenApiParameter.QUERY,
                required=False,
                description="Tamaño de página (1..100, por defecto 20).",
            ),
            OpenApiParameter(
                name="search",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                required=False,
                description="Búsqueda parcial, sin distinguir mayúsculas, por SKU o nombre.",
            ),
            OpenApiParameter(
                name="active",
                type=OpenApiTypes.BOOL,
                location=OpenApiParameter.QUERY,
                required=False,
                description="Filtra productos activos o inactivos (por defecto true).",
            ),
        ],
        responses={200: ProductCatalogListEnvelopeDocSerializer},
    )
    def list(self, request: Request) -> Response:
        result = list_product_catalog(request.query_params)
        return paginated_response(
            items=result.items,
            page=result.page,
            limit=result.limit,
            total=result.total,
            message="Productos obtenidos exitosamente",
        )
