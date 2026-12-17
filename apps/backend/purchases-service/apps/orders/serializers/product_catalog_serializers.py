from datetime import UTC, datetime
from typing import Any

from rest_framework import serializers

from apps.orders.serializers.order_read_serializers import PaginationMetaDocSerializer
from apps.projections.models import ProductProjection


def _format_utc_iso(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def serialize_product_projection(product: ProductProjection) -> dict[str, Any]:
    return {
        "productId": str(product.product_id),
        "sku": product.sku,
        "name": product.name,
        "unit": product.unit,
        "stockOnHand": product.stock_on_hand,
        "active": product.active,
        "entityVersion": product.entity_version,
        "projectedAt": _format_utc_iso(product.projected_at),
    }


class ProductCatalogItemDocSerializer(serializers.Serializer):
    productId = serializers.UUIDField()
    sku = serializers.CharField()
    name = serializers.CharField()
    unit = serializers.CharField()
    stockOnHand = serializers.IntegerField()
    active = serializers.BooleanField()
    entityVersion = serializers.IntegerField()
    projectedAt = serializers.CharField()


class ProductCatalogListEnvelopeDocSerializer(serializers.Serializer):
    error = serializers.BooleanField(default=False)
    statusCode = serializers.IntegerField(default=200)
    message = serializers.CharField()
    data = ProductCatalogItemDocSerializer(many=True)
    meta = PaginationMetaDocSerializer()
