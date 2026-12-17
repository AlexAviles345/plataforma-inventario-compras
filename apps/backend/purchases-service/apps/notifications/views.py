import json
import os
import threading
import time
import uuid
from collections.abc import Iterator
from typing import Any

from django.http import StreamingHttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    extend_schema,
    inline_serializer,
)
from rest_framework import serializers
from rest_framework.renderers import JSONRenderer
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications import services
from core.api_response import success_response
from core.exceptions import DomainValidationError, ErrorCode, FieldErrorDetail, PurchasesDomainError

NO_STORE = {"Cache-Control": "no-store"}
LIST_PARAMS = frozenset({"cursor", "limit"})

# Flujo SSE: revisa la base cada 3 s, envía un latido si pasaron 9 s sin escribir
# (nginx corta a los 15 s de lectura) y se cierra a los 5 min para que el cliente
# se reconecte con su token vigente.
STREAM_POLL_SECONDS = 3.0
STREAM_HEARTBEAT_SECONDS = 9.0
STREAM_MAX_SECONDS = 300.0
STREAM_RETRY_MS = 5000


def _streams_per_worker() -> int:
    raw = os.getenv("NOTIFICATION_STREAMS_PER_WORKER", "4")
    try:
        value = int(raw)
    except ValueError as exc:
        raise RuntimeError("NOTIFICATION_STREAMS_PER_WORKER debe ser un número entero") from exc
    if not 1 <= value <= 64:
        raise RuntimeError("NOTIFICATION_STREAMS_PER_WORKER debe estar entre 1 y 64")
    return value


# Cada flujo ocupa un hilo de gunicorn mientras dura. El cupo deja hilos libres para
# el resto de la API; quien no entra recibe 429 y el cliente consulta cada cierto tiempo.
_stream_slots = threading.BoundedSemaphore(_streams_per_worker())

NOTIFICATION_FIELDS = {
    "id": serializers.UUIDField(),
    "type": serializers.ChoiceField(choices=["PRODUCT_DEACTIVATED", "ACCESS_CHANGED"]),
    "title": serializers.CharField(),
    "body": serializers.CharField(),
    "link": serializers.CharField(allow_null=True),
    "createdAt": serializers.DateTimeField(),
    "readAt": serializers.DateTimeField(allow_null=True),
}

UNREAD_ENVELOPE = inline_serializer(
    "NotificationUnreadCountEnvelope",
    fields={
        "error": serializers.BooleanField(),
        "statusCode": serializers.IntegerField(),
        "message": serializers.CharField(),
        "data": inline_serializer(
            "NotificationUnreadCount", fields={"unreadCount": serializers.IntegerField()}
        ),
    },
)


def _validation_error(field: str, code: str, message: str) -> DomainValidationError:
    return DomainValidationError(
        details=[FieldErrorDetail(field=field, code=code, message=message)]
    )


def _parse_uuid(raw: str, field: str) -> uuid.UUID:
    try:
        value = uuid.UUID(raw)
    except ValueError as exc:
        raise _validation_error(field, "INVALID_UUID", "Debe ser un UUID válido") from exc
    if str(value) != raw.lower():
        raise _validation_error(field, "INVALID_UUID", "Debe ser un UUID válido")
    return value


def _parse_list_query(params: Any) -> tuple[uuid.UUID | None, int]:
    errors = [
        FieldErrorDetail(field=key, code="UNKNOWN_FIELD", message="Parámetro no permitido")
        for key in sorted(set(params.keys()) - LIST_PARAMS)
    ]
    cursor = None
    if "cursor" in params:
        try:
            cursor = _parse_uuid(params["cursor"], "cursor")
        except DomainValidationError as error:
            errors.extend(error.error_details)
    limit = services.DEFAULT_PAGE_SIZE
    if "limit" in params:
        raw = params["limit"].strip()
        limit = int(raw) if raw.isdigit() else 0
        if not 1 <= limit <= services.MAX_PAGE_SIZE:
            errors.append(
                FieldErrorDetail(
                    field="limit",
                    code="OUT_OF_RANGE",
                    message=f"Debe ser un entero entre 1 y {services.MAX_PAGE_SIZE}",
                )
            )
    if errors:
        raise DomainValidationError(details=errors)
    return cursor, limit


class MyNotificationsView(APIView):
    """Avisos de la aplicación de Compras del usuario autenticado."""

    @extend_schema(
        summary="Avisos propios en Compras",
        description="Más recientes primero. Para la página siguiente se envía cursor = nextCursor.",
        parameters=[
            OpenApiParameter(
                "cursor", OpenApiTypes.UUID, description="nextCursor de la página anterior"
            ),
            OpenApiParameter("limit", OpenApiTypes.INT, description="Entre 1 y 50; 20 por defecto"),
        ],
        responses={
            200: inline_serializer(
                "NotificationPageEnvelope",
                fields={
                    "error": serializers.BooleanField(),
                    "statusCode": serializers.IntegerField(),
                    "message": serializers.CharField(),
                    "data": inline_serializer(
                        "NotificationPage",
                        fields={
                            "items": inline_serializer(
                                "Notification", fields=NOTIFICATION_FIELDS, many=True
                            ),
                            "nextCursor": serializers.UUIDField(allow_null=True),
                            "unreadCount": serializers.IntegerField(),
                        },
                    ),
                },
            )
        },
    )
    def get(self, request: Request) -> Response:
        cursor, limit = _parse_list_query(request.query_params)
        page = services.list_notifications(request.user.user_id, cursor, limit)
        return success_response(
            data={
                "items": page.items,
                "nextCursor": str(page.next_cursor) if page.next_cursor else None,
                "unreadCount": page.unread_count,
            },
            message="Avisos obtenidos exitosamente",
            headers=NO_STORE,
        )


class MarkNotificationReadView(APIView):
    @extend_schema(
        summary="Marcar un aviso propio como leído", request=None, responses={200: UNREAD_ENVELOPE}
    )
    def post(self, request: Request, notification_id: str) -> Response:
        unread = services.mark_read(request.user.user_id, _parse_uuid(notification_id, "id"))
        return success_response(
            data={"unreadCount": unread}, message="Aviso marcado como leído", headers=NO_STORE
        )


class MarkAllNotificationsReadView(APIView):
    @extend_schema(
        summary="Marcar todos los avisos propios como leídos",
        request=None,
        responses={200: UNREAD_ENVELOPE},
    )
    def post(self, request: Request) -> Response:
        services.mark_all_read(request.user.user_id)
        return success_response(
            data={"unreadCount": 0}, message="Avisos marcados como leídos", headers=NO_STORE
        )


class _EventStream:
    """Generador del flujo que libera su lugar en el cupo pase lo que pase.

    Django llama a close() al terminar la respuesta, incluso si el cliente se fue
    antes de leer el primer byte.
    """

    def __init__(self, user_id: uuid.UUID) -> None:
        self._user_id = user_id
        self._released = False
        self._events = self._generate()

    def __iter__(self) -> Iterator[str]:
        return self._events

    def close(self) -> None:
        self._events.close()
        if not self._released:
            self._released = True
            _stream_slots.release()

    def _generate(self) -> Iterator[str]:
        yield f"retry: {STREAM_RETRY_MS}\n\n"
        started = last_write = time.monotonic()
        last_state = None
        while time.monotonic() - started < STREAM_MAX_SECONDS:
            current = services.summary(self._user_id)
            latest = current["latest"]
            state = (current["unreadCount"], latest and latest["id"], latest and latest["readAt"])
            if state != last_state:
                last_state = state
                last_write = time.monotonic()
                data = json.dumps(current, separators=(",", ":"))
                yield f"event: notifications\ndata: {data}\n\n"
            elif time.monotonic() - last_write >= STREAM_HEARTBEAT_SECONDS:
                last_write = time.monotonic()
                yield ": ping\n\n"
            time.sleep(STREAM_POLL_SECONDS)


class NotificationStreamView(APIView):
    """Server-Sent Events con el resumen de avisos del usuario autenticado."""

    def perform_content_negotiation(self, request: Request, force: bool = False) -> Any:
        # El cliente pide text/event-stream; los errores se responden igual en JSON.
        return JSONRenderer(), JSONRenderer.media_type

    @extend_schema(
        summary="Avisos en tiempo real (Server-Sent Events)",
        description=(
            "Envía event: notifications con {unreadCount, latest} al conectar y cada vez que "
            "cambian; latido cada 9 s. Se cierra a los 5 minutos y el cliente se reconecta con "
            "su token vigente. 429 RATE_LIMITED cuando el proceso ya atiende el máximo de "
            "flujos: el cliente consulta la lista cada cierto tiempo."
        ),
        responses={
            (200, "text/event-stream"): OpenApiResponse(response=OpenApiTypes.STR),
        },
    )
    def get(self, request: Request) -> StreamingHttpResponse:
        if not _stream_slots.acquire(blocking=False):
            raise PurchasesDomainError(
                "Hay demasiadas conexiones de avisos abiertas. Intenta de nuevo en unos segundos",
                code=ErrorCode.RATE_LIMITED,
                status_code=429,
                details=[
                    FieldErrorDetail(
                        code="STREAM_LIMIT_REACHED",
                        message="Se alcanzó el máximo de flujos de avisos",
                    )
                ],
                headers={"Retry-After": "30"},
            )
        response = StreamingHttpResponse(
            _EventStream(request.user.user_id), content_type="text/event-stream; charset=utf-8"
        )
        response["Cache-Control"] = "no-store"
        response["X-Accel-Buffering"] = "no"
        return response
