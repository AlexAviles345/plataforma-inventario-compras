from typing import ClassVar

from django.db.models import CharField, Count, IntegerField, OuterRef, Q, Subquery
from django.db.models.functions import Cast
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers, viewsets
from rest_framework.request import Request
from rest_framework.response import Response

from apps.orders.models import PurchaseOrder
from apps.orders.services.query_filters import invalid_query, search_text, validate_query
from apps.projections.models import UserProjection
from core.api_response import success_response
from core.exceptions import ForbiddenDomainError

SEARCH_FIELDS = ("email", "given_names", "first_surname", "second_surname")


class RequesterViewSet(viewsets.ViewSet):
    """Solicitantes con órdenes, para filtrar la lista de órdenes por persona."""

    http_method_names: ClassVar[list[str]] = ["get", "head", "options"]

    @extend_schema(
        summary="Buscar solicitantes con órdenes",
        description=(
            "Solo ADMIN. Usuarios que han creado al menos una orden, buscados por nombre, "
            "apellidos, correo o el inicio de su identificador (cada palabra debe "
            "coincidir), en orden alfabético."
        ),
        parameters=[OpenApiParameter("search", str), OpenApiParameter("limit", int)],
        responses={
            200: inline_serializer(
                "RequesterSuggestionsEnvelope",
                fields={
                    "error": serializers.BooleanField(),
                    "statusCode": serializers.IntegerField(),
                    "message": serializers.CharField(),
                    "data": inline_serializer(
                        "RequesterSuggestion",
                        fields={
                            "userId": serializers.UUIDField(),
                            "fullName": serializers.CharField(),
                            "email": serializers.CharField(),
                            "orderCount": serializers.IntegerField(),
                        },
                        many=True,
                    ),
                },
            )
        },
    )
    def list(self, request: Request) -> Response:
        validate_query(request.query_params, {"search", "limit"})
        if not request.user.is_admin:
            raise ForbiddenDomainError("Solo un administrador puede consultar los solicitantes")
        raw_limit = request.query_params.get("limit", "10")
        if (
            len(raw_limit) > 2
            or not raw_limit.isascii()
            or not raw_limit.isdigit()
            or not 1 <= int(raw_limit) <= 20
        ):
            invalid_query("limit", "OUT_OF_RANGE", "Debe ser un entero entre 1 y 20")

        order_count = Subquery(
            PurchaseOrder.objects.filter(requester_id=OuterRef("user_id"))
            .order_by()
            .values("requester_id")
            .annotate(total=Count("id"))
            .values("total"),
            output_field=IntegerField(),
        )
        queryset = UserProjection.objects.annotate(
            order_count=order_count,
            user_id_text=Cast("user_id", output_field=CharField()),
        ).filter(order_count__gt=0)
        # «ana lópez» encuentra a Ana López: cada palabra en alguno de los campos.
        # El identificador se busca por su inicio, como aparece recortado en la tabla.
        for term in search_text(request.query_params).split():
            match = Q(user_id_text__istartswith=term)
            for field in SEARCH_FIELDS:
                match |= Q(**{f"{field}__icontains": term})
            queryset = queryset.filter(match)
        users = queryset.order_by("given_names", "first_surname", "second_surname", "email")[
            : int(raw_limit)
        ]
        return success_response(
            data=[
                {
                    "userId": str(user.user_id),
                    "fullName": user.full_name,
                    "email": user.email,
                    "orderCount": user.order_count,
                }
                for user in users
            ],
            message="Solicitantes obtenidos exitosamente",
        )
