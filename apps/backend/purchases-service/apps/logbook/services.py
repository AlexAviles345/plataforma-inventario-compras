"""Contexto de la bitácora y eventos que escribe la aplicación.

Los triggers de las tablas de órdenes leen el contexto de ``logbook.*``. Cada
operación lo declara con :func:`describe_transaction` dentro de su
``transaction.atomic()``, antes de escribir. Un cambio sin contexto queda con
origen DATABASE, igual que uno hecho desde un cliente SQL.
"""

import json
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from django.db import connection

from core.audit_context import (
    get_current_actor_id,
    get_current_actor_role,
    get_current_client,
    get_current_request_id,
)
from core.exceptions import PurchasesDomainError

MODULE = "Órdenes de compra"


class LogbookAction:
    ORDER_CREATED = "ORDER_CREATED"
    ORDER_UPDATED = "ORDER_UPDATED"
    ORDER_SUBMITTED = "ORDER_SUBMITTED"
    ORDER_CANCELLED = "ORDER_CANCELLED"
    ORDER_CREATE_FAILED = "ORDER_CREATE_FAILED"
    ORDER_UPDATE_FAILED = "ORDER_UPDATE_FAILED"
    ORDER_SUBMIT_FAILED = "ORDER_SUBMIT_FAILED"
    ORDER_CANCEL_FAILED = "ORDER_CANCEL_FAILED"


# Rechazos que se registran: permisos y conflictos de negocio. Las validaciones
# (400) y los recursos inexistentes (404) no dicen nada de quién hizo qué.
_RECORDED_REJECTIONS = frozenset({403, 409})


def _context(request_id: uuid.UUID | None) -> dict[str, str]:
    client = get_current_client()
    actor_id = get_current_actor_id()
    return {
        "source": "SYSTEM" if client is not None else "JOB",
        "request_id": str(request_id or get_current_request_id()),
        "user_id": str(actor_id) if actor_id else "",
        "user_role": get_current_actor_role() or "",
        "ip": (client.ip or "") if client else "",
        "user_agent": (client.user_agent or "") if client else "",
    }


def describe_transaction(
    action: str, description: str, *, request_id: uuid.UUID | None = None
) -> None:
    """Declara quién, desde dónde y qué hace la transacción en curso."""
    if not connection.in_atomic_block:
        raise RuntimeError("describe_transaction requiere una transacción abierta")
    values = {**_context(request_id), "action": action, "description": description}
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT " + ", ".join(f"set_config('logbook.{key}', %s, true)" for key in values),
            list(values.values()),
        )


def record_logbook_event(
    *,
    action: str,
    description: str,
    entity: str | None = None,
    record_id: str | None = None,
    is_successful: bool = True,
    error_message: str | None = None,
    data: dict[str, Any] | None = None,
    request_id: uuid.UUID | None = None,
) -> None:
    """Inserta un evento que no es un cambio de filas, como un intento rechazado."""
    context = _context(request_id)
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO logbook (
              source, module, entity, record_id, action, description, request_id,
              new_data, user_application, user_role, ip, user_agent,
              is_successful, error_message
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s)
            """,
            [
                context["source"],
                MODULE,
                entity,
                record_id,
                action,
                description,
                context["request_id"],
                json.dumps(data) if data is not None else None,
                context["user_id"] or None,
                context["user_role"] or None,
                context["ip"] or None,
                context["user_agent"] or None,
                is_successful,
                error_message,
            ],
        )


@contextmanager
def record_rejection(
    action: str,
    description: str,
    *,
    order_id: uuid.UUID | None = None,
    request_id: uuid.UUID | None = None,
) -> Iterator[None]:
    """Registra en la bitácora la operación que el dominio rechaza.

    Envuelve el ``transaction.atomic()`` de la operación: el evento se inserta
    después del rollback, así que no se pierde con él.
    """
    try:
        yield
    except PurchasesDomainError as error:
        if error.status_code in _RECORDED_REJECTIONS:
            record_logbook_event(
                action=action,
                description=description,
                entity="Orden de compra",
                record_id=str(order_id) if order_id else None,
                is_successful=False,
                error_message=error.message,
                data={"code": error.error_code},
                request_id=request_id,
            )
        raise
