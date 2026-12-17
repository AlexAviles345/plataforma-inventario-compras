import json
import re
import uuid
from datetime import datetime
from typing import Any

from django.db import connection
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orders.services.query_filters import instant, invalid_query, search_text, validate_query
from core.api_response import paginated_response, parse_pagination_params
from core.exceptions import ForbiddenDomainError

SOURCES = ("SYSTEM", "JOB", "DATABASE")
TEXT_FILTERS = {"action": "l.action", "module": "l.module", "table": "l.affected_table"}
UUID_FILTERS = {"userId": "l.user_application", "requestId": "l.request_id::text"}
ALLOWED_QUERY = {
    "page",
    "limit",
    "from",
    "to",
    "source",
    "success",
    "recordId",
    "operationOf",
    "search",
    *TEXT_FILTERS,
    *UUID_FILTERS,
}

LOGBOOK_ENTRY_FIELDS = {
    "id": serializers.CharField(),
    "source": serializers.ChoiceField(choices=SOURCES),
    "module": serializers.CharField(),
    "entity": serializers.CharField(allow_null=True),
    "affectedTable": serializers.CharField(allow_null=True),
    "operation": serializers.CharField(allow_null=True),
    "recordId": serializers.CharField(allow_null=True),
    "action": serializers.CharField(),
    "description": serializers.CharField(allow_null=True),
    "transactionId": serializers.CharField(allow_null=True),
    "requestId": serializers.UUIDField(allow_null=True),
    "previousData": serializers.JSONField(allow_null=True),
    "newData": serializers.JSONField(allow_null=True),
    "user": inline_serializer(
        "LogbookUser",
        fields={
            "id": serializers.CharField(),
            "fullName": serializers.CharField(allow_null=True),
            "email": serializers.CharField(allow_null=True),
        },
        allow_null=True,
    ),
    "userRole": serializers.CharField(allow_null=True),
    "dbUser": serializers.CharField(),
    "ip": serializers.CharField(allow_null=True),
    "userAgent": serializers.CharField(allow_null=True),
    "isSuccessful": serializers.BooleanField(),
    "errorMessage": serializers.CharField(allow_null=True),
    "createdAt": serializers.DateTimeField(),
}

LOGBOOK_ENVELOPE = inline_serializer(
    "LogbookPageEnvelope",
    fields={
        "error": serializers.BooleanField(),
        "statusCode": serializers.IntegerField(),
        "message": serializers.CharField(),
        "data": inline_serializer("LogbookEntry", fields=LOGBOOK_ENTRY_FIELDS, many=True),
        "meta": inline_serializer(
            "LogbookPageMeta",
            fields={
                "page": serializers.IntegerField(),
                "limit": serializers.IntegerField(),
                "total": serializers.IntegerField(),
                "totalPages": serializers.IntegerField(),
            },
        ),
    },
)

COLUMNS = (
    "id",
    "source",
    "module",
    "entity",
    "affected_table",
    "operation",
    "record_id",
    "action",
    "description",
    "transaction_id",
    "request_id",
    "previous_data",
    "new_data",
    "user_application",
    "user_role",
    "db_user",
    "ip",
    "user_agent",
    "is_successful",
    "error_message",
    "created_at",
)


def _iso(value: datetime) -> str:
    return value.isoformat().replace("+00:00", "Z")


def _json(value: Any) -> Any:
    # Django registra jsonb como texto en psycopg 3; un cursor crudo lo recibe así.
    return json.loads(value) if isinstance(value, str) else value


def _text(params: Any, name: str) -> str | None:
    value = params.get(name)
    if value is None:
        return None
    value = str(value).strip()
    if not value or len(value) > 255:
        invalid_query(name, "INVALID_VALUE", "Debe tener entre 1 y 255 caracteres")
    return value


def _filters(params: Any) -> tuple[list[str], list[Any]]:
    where: list[str] = []
    values: list[Any] = []
    since, until = instant(params, "from"), instant(params, "to")
    if since:
        where.append("l.created_at >= %s")
        values.append(since)
    if until:
        where.append("l.created_at <= %s")
        values.append(until)
    source = params.get("source")
    if source is not None:
        if source not in SOURCES:
            invalid_query("source", "INVALID_SOURCE", "Debe ser SYSTEM, JOB o DATABASE")
        where.append("l.source = %s")
        values.append(source)
    success = params.get("success")
    if success is not None:
        if success not in ("true", "false"):
            invalid_query("success", "INVALID_BOOLEAN", "Debe ser true o false")
        where.append("l.is_successful = %s")
        values.append(success == "true")
    for name, column in TEXT_FILTERS.items():
        value = _text(params, name)
        if value is not None:
            where.append(f"{column} = %s")
            values.append(value)
    for name, column in UUID_FILTERS.items():
        raw = params.get(name)
        if raw is None:
            continue
        try:
            value = str(uuid.UUID(str(raw)))
        except ValueError:
            invalid_query(name, "INVALID_UUID", "Debe ser un UUID válido")
        where.append(f"{column} = %s")
        values.append(value)
    record_id = _text(params, "recordId")
    if record_id is not None:
        # Las líneas usan «orden:línea»: el id de una orden trae también sus líneas.
        where.append("(l.record_id = %s OR l.record_id LIKE %s)")
        values.extend([record_id, re.sub(r"([\\%_])", r"\\\1", record_id) + ":%"])
    operation_of = params.get("operationOf")
    if operation_of is not None:
        if not re.fullmatch(r"[1-9]\d{0,17}", str(operation_of)):
            invalid_query("operationOf", "INVALID_VALUE", "Debe ser un identificador numérico")
        # Una operación son todas las filas de su transacción (o solo la entrada).
        where.append(
            "(l.id = %s OR l.transaction_id = "
            "(SELECT o.transaction_id FROM logbook o WHERE o.id = %s))"
        )
        values.extend([int(operation_of)] * 2)
    search = search_text(params)
    if search:
        pattern = "%" + re.sub(r"([\\%_])", r"\\\1", search) + "%"
        where.append("(l.description ILIKE %s OR u.email ILIKE %s)")
        values.extend([pattern, pattern])
    return where, values


def _serialize(row: dict[str, Any]) -> dict[str, Any]:
    user_id = row["user_application"]
    full_name = " ".join(
        part for part in (row["given_names"], row["first_surname"], row["second_surname"]) if part
    )
    return {
        "id": str(row["id"]),
        "source": row["source"],
        "module": row["module"],
        "entity": row["entity"],
        "affectedTable": row["affected_table"],
        "operation": row["operation"],
        "recordId": row["record_id"],
        "action": row["action"],
        "description": row["description"],
        "transactionId": row["transaction_id"],
        "requestId": str(row["request_id"]) if row["request_id"] else None,
        "previousData": _json(row["previous_data"]),
        "newData": _json(row["new_data"]),
        "user": (
            {"id": user_id, "fullName": full_name or None, "email": row["email"]}
            if user_id
            else None
        ),
        "userRole": row["user_role"],
        "dbUser": row["db_user"],
        "ip": row["ip"],
        "userAgent": row["user_agent"],
        "isSuccessful": row["is_successful"],
        "errorMessage": row["error_message"],
        "createdAt": _iso(row["created_at"]),
    }


class LogbookView(APIView):
    """Bitácora de Compras: cambios de órdenes y operaciones rechazadas."""

    @extend_schema(
        summary="Consultar la bitácora de Compras",
        description=(
            "Solo ADMIN. Más reciente primero; los filtros se combinan. recordId con el id "
            "de una orden trae también los cambios de sus líneas."
        ),
        parameters=[
            OpenApiParameter("page", int),
            OpenApiParameter("limit", int),
            OpenApiParameter("from", str, description="Instante ISO 8601 con zona"),
            OpenApiParameter("to", str, description="Instante ISO 8601 con zona"),
            OpenApiParameter("source", str, enum=SOURCES),
            OpenApiParameter("success", bool),
            OpenApiParameter("action", str),
            OpenApiParameter("module", str),
            OpenApiParameter("table", str),
            OpenApiParameter("recordId", str),
            OpenApiParameter("userId", uuid.UUID),
            OpenApiParameter("requestId", uuid.UUID),
            OpenApiParameter(
                "operationOf",
                str,
                description="Id de una entrada: la devuelve con las demás filas de su transacción",
            ),
            OpenApiParameter("search", str, description="Descripción o correo del usuario"),
        ],
        responses={200: LOGBOOK_ENVELOPE},
    )
    def get(self, request: Request) -> Response:
        if not request.user.is_admin:
            raise ForbiddenDomainError("Solo un administrador puede consultar la bitácora")
        params = request.query_params
        validate_query(params, ALLOWED_QUERY)
        page, limit = parse_pagination_params(params)
        # Columnas y condiciones son fijas; los valores van siempre como parámetros.
        where, values = _filters(params)
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT {", ".join(f"l.{column}" for column in COLUMNS)},
                       u.given_names, u.first_surname, u.second_surname, u.email,
                       count(*) OVER () AS total
                  FROM logbook l
                  LEFT JOIN user_projections u ON u.user_id::text = l.user_application
                {clause}
                 ORDER BY l.created_at DESC, l.id DESC
                 LIMIT %s OFFSET %s
                """,
                [*values, limit, (page - 1) * limit],
            )
            names = [column.name for column in cursor.description]
            rows = [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]
        return paginated_response(
            items=[_serialize(row) for row in rows],
            page=page,
            limit=limit,
            total=rows[0]["total"] if rows else 0,
            message="Bitácora obtenida exitosamente",
        )
