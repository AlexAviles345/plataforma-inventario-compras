import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.projections.models import ProductProjection, ProjectionProductUnit, UserProjection
from apps.projections.services.projection_ingestor import person_names
from apps.projections.services.schema_validator import (
    PermanentEventValidationError,
    ValidatedDomainEvent,
    parse_and_validate_event,
)

_SNAPSHOT_FIELDS: dict[str, tuple[frozenset[str], frozenset[str]]] = {
    "user": (
        frozenset(
            {
                "userId",
                "email",
                "givenNames",
                "firstSurname",
                "active",
                "assignments",
                "entityVersion",
            }
        ),
        frozenset({"secondSurname", "sourceEventId", "sourceEventAt"}),
    ),
    "product": (
        frozenset(
            {
                "productId",
                "sku",
                "name",
                "stockOnHand",
                "active",
                "createdBy",
                "updatedBy",
                "entityVersion",
            }
        ),
        frozenset({"unit", "sourceEventId", "sourceEventAt"}),
    ),
}
_DATA_FIELDS: dict[str, tuple[str, ...]] = {
    "user": (
        "userId",
        "email",
        "givenNames",
        "firstSurname",
        "secondSurname",
        "active",
        "assignments",
    ),
    "product": (
        "productId",
        "sku",
        "name",
        "unit",
        "stockOnHand",
        "active",
        "createdBy",
        "updatedBy",
    ),
}


class SnapshotValidationError(ValueError):
    """El snapshot es inválido; no se escribió nada."""


@dataclass(frozen=True, slots=True)
class SnapshotBootstrapReport:
    domain: str
    applied_count: int
    skipped_stale_count: int
    watermarks: dict[int, int]


def normalize_watermarks(watermarks: Any) -> dict[int, int]:
    """Valida {"partición": último offset incluido}; -1 indica una partición vacía."""
    if watermarks is None:
        return {}
    if not isinstance(watermarks, dict):
        raise SnapshotValidationError("'watermarks' debe ser un objeto {partición: offset}")
    normalized: dict[int, int] = {}
    for raw_partition, offset in watermarks.items():
        partition_text = str(raw_partition)
        if not partition_text.isdecimal():
            raise SnapshotValidationError(f"Partición inválida en watermarks: {raw_partition}")
        if isinstance(offset, bool) or not isinstance(offset, int) or offset < -1:
            raise SnapshotValidationError(f"Watermark inválido para la partición {raw_partition}")
        normalized[int(partition_text)] = offset
    return dict(sorted(normalized.items()))


def _format_timestamp(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def validate_snapshot_item(
    domain: str, index: int, raw_item: Any, now: datetime
) -> ValidatedDomainEvent:
    """Valida un elemento con el mismo JSON Schema de los eventos, sin coerciones."""
    if not isinstance(raw_item, dict):
        raise SnapshotValidationError(f"items[{index}]: cada elemento debe ser un objeto")
    required, optional = _SNAPSHOT_FIELDS[domain]
    missing = sorted(required - raw_item.keys())
    if missing:
        raise SnapshotValidationError(f"items[{index}]: faltan campos obligatorios {missing}")
    unknown = sorted(set(raw_item) - required - optional)
    if unknown:
        raise SnapshotValidationError(f"items[{index}]: campos no permitidos {unknown}")

    data = {field: raw_item.get(field) for field in _DATA_FIELDS[domain]}
    if domain == "product" and raw_item.get("unit") is None:
        data["unit"] = ProjectionProductUnit.UNIT.value
    aggregate_id = raw_item["userId"] if domain == "user" else raw_item["productId"]
    source_event_at = raw_item.get("sourceEventAt")
    event = {
        "eventId": raw_item.get("sourceEventId") or str(uuid.uuid4()),
        "eventType": "UserUpdated" if domain == "user" else "ProductUpdated",
        "schemaVersion": 1,
        "aggregateId": aggregate_id,
        "entityVersion": raw_item["entityVersion"],
        "timestamp": source_event_at if source_event_at is not None else _format_timestamp(now),
        "correlationId": str(uuid.uuid4()),
        "data": data,
    }
    try:
        return parse_and_validate_event(event, expected_domain=domain)
    except PermanentEventValidationError as exc:
        raise SnapshotValidationError(f"items[{index}]: {exc}") from exc


def import_projection_snapshot(
    *,
    domain: str,
    items: Sequence[Any],
    watermarks: Any = None,
) -> SnapshotBootstrapReport:
    """Importa un snapshot consistente con versión monotónica y watermarks por partición.

    Valida el archivo completo antes de escribir: si un elemento es inválido no se
    importa nada. Después aplica todo en una transacción y solo reemplaza versiones
    menores, así que repetir la importación no cambia nada.
    """
    if domain not in _SNAPSHOT_FIELDS:
        raise ValueError("domain debe ser 'user' o 'product'")

    normalized_watermarks = normalize_watermarks(watermarks)
    now = timezone.now()
    validated = [
        validate_snapshot_item(domain, index, raw_item, now) for index, raw_item in enumerate(items)
    ]

    applied_count = 0
    skipped_stale_count = 0
    with transaction.atomic():
        for item in validated:
            applied = _apply_user(item, now) if domain == "user" else _apply_product(item, now)
            if applied:
                applied_count += 1
            else:
                skipped_stale_count += 1

    return SnapshotBootstrapReport(
        domain=domain,
        applied_count=applied_count,
        skipped_stale_count=skipped_stale_count,
        watermarks=normalized_watermarks,
    )


def _apply_user(item: ValidatedDomainEvent, now: datetime) -> bool:
    data = item.data
    existing = UserProjection.objects.select_for_update().filter(user_id=item.aggregate_id).first()
    if existing is not None and item.entity_version <= existing.entity_version:
        return False
    values = {
        "email": str(data["email"]).strip().lower(),
        **person_names(data),
        "active": data["active"],
        "assignments": list(data["assignments"]),
        "entity_version": item.entity_version,
        "source_event_id": item.event_id,
        "source_event_at": item.occurred_at,
        "projected_at": now,
    }
    if existing is None:
        UserProjection.objects.create(user_id=item.aggregate_id, **values)
    else:
        for field, value in values.items():
            setattr(existing, field, value)
        existing.save()
    return True


def _apply_product(item: ValidatedDomainEvent, now: datetime) -> bool:
    data = item.data
    existing = (
        ProductProjection.objects.select_for_update().filter(product_id=item.aggregate_id).first()
    )
    if existing is not None and item.entity_version <= existing.entity_version:
        return False
    values = {
        "sku": str(data["sku"]).strip(),
        "name": str(data["name"]).strip(),
        "unit": ProjectionProductUnit.UNIT,
        "stock_on_hand": data["stockOnHand"],
        "active": data["active"],
        "created_by": uuid.UUID(data["createdBy"]),
        "updated_by": uuid.UUID(data["updatedBy"]),
        "entity_version": item.entity_version,
        "source_event_id": item.event_id,
        "source_event_at": item.occurred_at,
        "projected_at": now,
    }
    if existing is None:
        ProductProjection.objects.create(product_id=item.aggregate_id, **values)
    else:
        for field, value in values.items():
            setattr(existing, field, value)
        existing.save()
    return True
