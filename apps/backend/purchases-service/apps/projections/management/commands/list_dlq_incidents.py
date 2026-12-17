from typing import Any

from django.core.management.base import BaseCommand

from apps.projections.models import DlqIncident


class Command(BaseCommand):
    help = "Lista los incidentes de DLQ sin resolver (los que dejan /health/ready en degraded)."

    def handle(self, *args: Any, **options: Any) -> None:
        pending = list(DlqIncident.objects.filter(resolved_at__isnull=True))
        self.stdout.write(f"Incidentes de DLQ sin resolver: {len(pending)}")
        for incident in pending:
            self.stdout.write(
                f"#{incident.id} {incident.original_topic}:{incident.partition_number}"
                f"@{incident.offset_value} {incident.error_type} "
                f"({incident.attempt_count} intentos, {incident.failed_at.isoformat()}): "
                f"{incident.error_message}"
            )
