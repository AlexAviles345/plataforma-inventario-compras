from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.projections.services.dlq_incidents import resolve_dlq_incidents


class Command(BaseCommand):
    help = (
        "Marca como atendidos incidentes de DLQ después de reprocesar el evento o "
        "reconciliar la proyección. No reenvía nada a Kafka."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        target = parser.add_mutually_exclusive_group(required=True)
        target.add_argument("--id", type=int, help="Identificador del incidente a resolver.")
        target.add_argument("--all", action="store_true", help="Resuelve todos los abiertos.")
        parser.add_argument("--note", type=str, default=None, help="Nota opcional del operador.")

    def handle(self, *args: Any, **options: Any) -> None:
        incident_id = options["id"]
        if incident_id is not None and incident_id < 1:
            raise CommandError("--id debe ser un entero positivo")
        resolved = resolve_dlq_incidents(incident_id=incident_id, note=options["note"])
        if resolved == 0:
            raise CommandError("No hay incidentes abiertos que coincidan.")
        self.stdout.write(self.style.SUCCESS(f"Incidentes resueltos: {resolved}"))
