from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from django.utils import timezone

from apps.projections.models import DlqIncident

if TYPE_CHECKING:
    # Solo como tipo: importar consumers aquí crearía un ciclo con consumer_worker.
    from apps.projections.consumers.dlq_publisher import DlqEnvelope


def record_dlq_incident(*, dlq_topic: str, envelope: DlqEnvelope) -> DlqIncident:
    """Registra (o reabre) el incidente de un mensaje ya confirmado por la DLQ."""
    incident, _ = DlqIncident.objects.update_or_create(
        consumer_group=envelope.consumer_group,
        original_topic=envelope.original_topic,
        partition_number=envelope.partition,
        offset_value=envelope.offset,
        defaults={
            "dlq_topic": dlq_topic,
            "error_type": envelope.error_type[:200],
            "error_message": envelope.error_message[:500],
            "attempt_count": envelope.attempt_count,
            "failed_at": datetime.fromisoformat(envelope.failed_at.replace("Z", "+00:00")),
            "resolved_at": None,
            "resolution_note": "",
        },
    )
    return incident


def count_unresolved_dlq_incidents() -> int:
    return DlqIncident.objects.filter(resolved_at__isnull=True).count()


def resolve_dlq_incidents(*, incident_id: int | None, note: str | None) -> int:
    """Resuelve un incidente abierto, o todos si incident_id es None. Devuelve cuántos cerró."""
    pending = DlqIncident.objects.filter(resolved_at__isnull=True)
    if incident_id is not None:
        pending = pending.filter(id=incident_id)
    clean_note = note.strip()[:500] if note else ""
    return pending.update(resolved_at=timezone.now(), resolution_note=clean_note)
