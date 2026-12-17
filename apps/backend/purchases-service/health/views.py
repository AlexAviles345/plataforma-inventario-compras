import logging

from django.db import DatabaseError, connection, transaction
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.projections.services.dlq_incidents import count_unresolved_dlq_incidents

SERVICE_NAME = "purchases-service"
READY_STATEMENT_TIMEOUT = "2s"

logger = logging.getLogger(__name__)


class LiveHealthView(APIView):
    authentication_classes = ()
    permission_classes = ()

    @extend_schema(exclude=True)
    def get(self, request):
        return Response({"status": "ok", "service": SERVICE_NAME})


def _unresolved_dlq_incidents() -> int:
    """Consulta PostgreSQL (con connect_timeout de 5 s y consulta limitada a 2 s)."""
    with transaction.atomic():
        if connection.vendor == "postgresql":
            with connection.cursor() as cursor:
                cursor.execute(f"SET LOCAL statement_timeout = '{READY_STATEMENT_TIMEOUT}'")
        return count_unresolved_dlq_incidents()


class ReadyHealthView(APIView):
    """503 si la base no responde; 200 "degraded" con incidentes de DLQ abiertos."""

    authentication_classes = ()
    permission_classes = ()

    @extend_schema(exclude=True)
    def get(self, request):
        try:
            unresolved = _unresolved_dlq_incidents()
        except DatabaseError as exc:
            logger.warning("Readiness: la base de datos no responde (%s)", exc)
            return Response({"status": "unavailable", "service": SERVICE_NAME}, status=503)
        if unresolved:
            return Response(
                {
                    "status": "degraded",
                    "service": SERVICE_NAME,
                    "unresolvedDlqIncidents": unresolved,
                }
            )
        return Response({"status": "ready", "service": SERVICE_NAME})
