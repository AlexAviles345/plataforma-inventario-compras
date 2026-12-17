from typing import ClassVar

from django.db.models import Count, Max
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, viewsets
from rest_framework.request import Request
from rest_framework.response import Response

from apps.orders.models import PurchaseOrder
from apps.orders.services.query_filters import invalid_query, search_text, validate_query
from core.api_response import success_response


class SupplierViewSet(viewsets.ViewSet):
    http_method_names: ClassVar[list[str]] = ["get", "head", "options"]

    @extend_schema(
        summary="Sugerir proveedores usados en las órdenes visibles del usuario",
        parameters=[OpenApiParameter("search", str), OpenApiParameter("limit", int)],
        responses={
            200: inline_serializer(
                "SupplierSuggestionsEnvelope",
                fields={
                    "error": serializers.BooleanField(),
                    "statusCode": serializers.IntegerField(),
                    "message": serializers.CharField(),
                    "data": inline_serializer(
                        "SupplierSuggestion",
                        fields={
                            "supplierName": serializers.CharField(),
                            "orderCount": serializers.IntegerField(),
                            "lastUsedAt": serializers.DateTimeField(),
                        },
                        many=True,
                    ),
                },
            )
        },
    )
    def list(self, request: Request) -> Response:
        validate_query(request.query_params, {"search", "limit"})
        raw_limit = request.query_params.get("limit", "10")
        if (
            len(raw_limit) > 2
            or not raw_limit.isascii()
            or not raw_limit.isdigit()
            or not 1 <= int(raw_limit) <= 20
        ):
            invalid_query("limit", "OUT_OF_RANGE", "Debe ser un entero entre 1 y 20")
        queryset = PurchaseOrder.objects.all()
        if request.user.role != "ADMIN":
            queryset = queryset.filter(requester_id=request.user.user_id)
        search = search_text(request.query_params)
        if search:
            queryset = queryset.filter(supplier_name__icontains=search)
        rows = (
            queryset.values("supplier_name")
            .annotate(order_count=Count("id"), last_used_at=Max("created_at"))
            .order_by("-last_used_at", "supplier_name")[: int(raw_limit)]
        )
        return success_response(
            data=[
                {
                    "supplierName": row["supplier_name"],
                    "orderCount": row["order_count"],
                    "lastUsedAt": row["last_used_at"].isoformat().replace("+00:00", "Z"),
                }
                for row in rows
            ],
            message="Proveedores obtenidos exitosamente",
        )
