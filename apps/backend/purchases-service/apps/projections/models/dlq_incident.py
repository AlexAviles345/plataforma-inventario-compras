from typing import ClassVar

from django.db import models
from django.db.models import CheckConstraint, Q, UniqueConstraint


class DlqIncident(models.Model):
    """Mensaje enviado a la DLQ de un consumidor, pendiente de atención del operador.

    Mientras exista alguno sin resolver, /health/ready informa "degraded". Si la misma
    posición vuelve a la DLQ, el incidente se reabre en lugar de duplicarse.
    """

    consumer_group = models.CharField(max_length=128)
    original_topic = models.CharField(max_length=255)
    partition_number = models.IntegerField()
    offset_value = models.BigIntegerField()
    dlq_topic = models.CharField(max_length=255)
    error_type = models.CharField(max_length=200)
    error_message = models.CharField(max_length=500)
    attempt_count = models.IntegerField()
    failed_at = models.DateTimeField()
    resolved_at = models.DateTimeField(null=True, blank=True, db_index=True)
    resolution_note = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        db_table = "dlq_incidents"
        ordering: ClassVar[list[str]] = ["failed_at", "id"]
        constraints: ClassVar[list[models.BaseConstraint]] = [
            UniqueConstraint(
                fields=["consumer_group", "original_topic", "partition_number", "offset_value"],
                name="uq_dlq_incident_position",
            ),
            CheckConstraint(
                condition=Q(attempt_count__gte=1),
                name="chk_dlq_incident_attempts",
            ),
        ]

    def __str__(self) -> str:
        return (
            f"DlqIncident({self.id}, {self.original_topic}:{self.partition_number}"
            f"@{self.offset_value})"
        )
