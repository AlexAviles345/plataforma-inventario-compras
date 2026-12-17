import json
from pathlib import Path
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.projections.consumers import offsets
from apps.projections.consumers.config import CONSUMER_SPECS_BY_DOMAIN
from apps.projections.services.bootstrap_service import (
    SnapshotValidationError,
    import_projection_snapshot,
)


class Command(BaseCommand):
    help = (
        "Importa un snapshot JSON consistente de proyecciones (user o product) con "
        "versión monotónica y deja el grupo del consumidor después de los watermarks. "
        "Ejecutar con los consumidores de Purchases detenidos."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--domain",
            type=str,
            required=True,
            choices=["user", "product"],
            help="Dominio de proyección a importar ('user' o 'product').",
        )
        parser.add_argument(
            "--file",
            type=str,
            required=True,
            help="Ruta al archivo JSON con las claves 'items' y opcionalmente 'watermarks'.",
        )
        parser.add_argument(
            "--skip-offsets",
            action="store_true",
            help="No mover el grupo del consumidor aunque el snapshot traiga watermarks.",
        )
        parser.add_argument(
            "--bootstrap-servers",
            type=str,
            default=None,
            help="Servidores bootstrap de Kafka (por defecto settings.KAFKA_BOOTSTRAP_SERVERS).",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        domain = str(options["domain"])
        spec = CONSUMER_SPECS_BY_DOMAIN[domain]
        file_path = Path(str(options["file"]))
        if not file_path.is_file():
            raise CommandError(f"El archivo de snapshot no existe: {file_path}")

        try:
            # utf-8-sig: Windows PowerShell 5.1 agrega BOM al guardar en UTF-8.
            payload = json.loads(file_path.read_text(encoding="utf-8-sig"))
        except Exception as exc:
            raise CommandError(f"No se pudo leer el archivo JSON de snapshot: {exc}") from exc

        if isinstance(payload, list):
            items = payload
            watermarks = None
        elif isinstance(payload, dict):
            raw_items = payload.get("items")
            if not isinstance(raw_items, list):
                raise CommandError("El objeto JSON debe incluir una lista en 'items'.")
            items = raw_items
            watermarks = payload.get("watermarks")
        else:
            raise CommandError("El snapshot JSON debe ser una lista o un objeto con 'items'.")

        try:
            report = import_projection_snapshot(domain=domain, items=items, watermarks=watermarks)
        except SnapshotValidationError as exc:
            raise CommandError(f"Snapshot inválido: {exc}. No se importó nada.") from exc
        except Exception as exc:
            raise CommandError(f"Error al importar snapshot de proyecciones: {exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(
                f"Snapshot '{report.domain}' importado: applied={report.applied_count}, "
                f"skipped_stale={report.skipped_stale_count}, watermarks={report.watermarks}"
            )
        )

        if options["skip_offsets"] or not report.watermarks:
            self.stdout.write("Offsets del consumidor sin cambios.")
            return

        bootstrap_servers = str(
            options.get("bootstrap_servers") or settings.KAFKA_BOOTSTRAP_SERVERS
        )
        try:
            moved = offsets.move_consumer_group_offsets(
                spec=spec,
                watermarks=report.watermarks,
                bootstrap_servers=bootstrap_servers,
            )
        except offsets.OffsetMoveError as exc:
            raise CommandError(
                "Las proyecciones se importaron, pero no se pudo mover el grupo "
                f"'{spec.consumer_group}' (¿el consumidor sigue en ejecución?): {exc}. "
                "Detén los consumidores y repite la importación; es idempotente."
            ) from exc
        self.stdout.write(
            self.style.SUCCESS(
                f"Grupo '{spec.consumer_group}' posicionado en {moved} sobre '{spec.topic}'."
            )
        )
