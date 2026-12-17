from io import StringIO
from unittest.mock import patch

from django.core.exceptions import ImproperlyConfigured
from django.core.management import CommandError, call_command
from django.db import OperationalError
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from apps.projections.models import DlqIncident
from health.management.commands.runserver import Command as RunserverCommand
from purchases_service.settings import build_database_config, resolve_secret


def _incident(offset: int) -> DlqIncident:
    return DlqIncident.objects.create(
        consumer_group="purchases.auth-users.v1",
        original_topic="auth.users.events",
        partition_number=0,
        offset_value=offset,
        dlq_topic="purchases.auth-users.dlq",
        error_type="PermanentEventValidationError",
        error_message="JSON inválido",
        attempt_count=1,
        failed_at=timezone.now(),
    )


class ReadinessAndDlqIncidentTests(TestCase):
    def test_ready_when_database_responds_without_open_incidents(self):
        ready = self.client.get("/health/ready")
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.json(), {"status": "ready", "service": "purchases-service"})

    def test_degraded_until_incidents_are_resolved(self):
        first = _incident(7)
        _incident(8)
        degraded = self.client.get("/health/ready")
        self.assertEqual(degraded.status_code, 200)
        self.assertEqual(degraded.json()["status"], "degraded")
        self.assertEqual(degraded.json()["unresolvedDlqIncidents"], 2)

        listed = StringIO()
        call_command("list_dlq_incidents", stdout=listed)
        self.assertIn("sin resolver: 2", listed.getvalue())
        self.assertIn(f"#{first.id} auth.users.events:0@7", listed.getvalue())

        call_command("resolve_dlq_incidents", id=first.id, note="Reprocesado", stdout=StringIO())
        first.refresh_from_db()
        self.assertIsNotNone(first.resolved_at)
        self.assertEqual(first.resolution_note, "Reprocesado")
        self.assertEqual(self.client.get("/health/ready").json()["unresolvedDlqIncidents"], 1)

        with self.assertRaisesMessage(CommandError, "No hay incidentes abiertos"):
            call_command("resolve_dlq_incidents", id=first.id, stdout=StringIO())

        call_command("resolve_dlq_incidents", all=True, stdout=StringIO())
        self.assertEqual(self.client.get("/health/ready").json()["status"], "ready")

    def test_unavailable_when_the_database_does_not_respond(self):
        with patch(
            "health.views.count_unresolved_dlq_incidents",
            side_effect=OperationalError("connection refused"),
        ):
            response = self.client.get("/health/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable", "service": "purchases-service"})


class FoundationTests(SimpleTestCase):
    def test_live_endpoint(self):
        live = self.client.get("/health/live")

        self.assertEqual(live.status_code, 200)
        self.assertEqual(
            live.json(),
            {"status": "ok", "service": "purchases-service"},
        )

    @override_settings(DOCS_ENABLED=True)
    def test_development_documentation(self):
        schema_response = self.client.get("/api/purchases/openapi.json")
        swagger_response = self.client.get("/docs")

        self.assertEqual(schema_response.status_code, 200)
        self.assertEqual(
            schema_response["Content-Type"],
            "application/vnd.oai.openapi+json",
        )
        schema = schema_response.json()
        self.assertEqual(schema["info"]["title"], "TechDistribution Purchases Service")
        self.assertEqual(schema["servers"], [{"url": "/"}])
        self.assertIn("/api/purchases/orders", schema["paths"])
        self.assertIn("/api/purchases/orders/{id}", schema["paths"])
        self.assertIn("/api/purchases/orders/{id}/submit", schema["paths"])
        self.assertIn("/api/purchases/orders/{id}/cancel", schema["paths"])
        self.assertIn("/api/purchases/orders/{id}/history", schema["paths"])
        self.assertIn("bearerAuth", schema["components"]["securitySchemes"])
        self.assertEqual(swagger_response.status_code, 200)

    def test_unmapped_routes_and_protected_orders_route(self):
        self.assertEqual(self.client.get("/").status_code, 404)
        self.assertEqual(self.client.get("/api/purchases").status_code, 404)
        self.assertEqual(self.client.get("/api/purchases/orders/").status_code, 404)
        self.assertEqual(self.client.get("/api/purchases/orders").status_code, 401)

    @override_settings(DOCS_ENABLED=False)
    def test_documentation_can_be_disabled(self):
        self.assertEqual(self.client.get("/docs").status_code, 404)
        self.assertEqual(self.client.get("/api/purchases/openapi.json").status_code, 404)
        self.assertEqual(self.client.get("/health/live").status_code, 200)

    def test_postgresql_is_default_runtime_database(self):
        with patch.dict(
            "os.environ",
            {
                "DB_HOST": "localhost",
                "DB_PORT": "5433",
                "DB_NAME": "purchases_db",
                "DB_USER": "purchases_user",
                "DB_PASSWORD": "purchases_password",
                "DB_CONN_MAX_AGE": "60",
            },
            clear=True,
        ):
            config = build_database_config(debug=True, argv=["manage.py", "runserver"])

        self.assertEqual(config["ENGINE"], "django.db.backends.postgresql")
        self.assertEqual(config["HOST"], "localhost")
        self.assertEqual(config["PORT"], 5433)
        self.assertEqual(config["NAME"], "purchases_db")
        self.assertEqual(config["USER"], "purchases_user")
        self.assertEqual(config["CONN_MAX_AGE"], 60)

    def test_production_rejects_sqlite_or_missing_password(self):
        with (
            patch.dict("os.environ", {"DB_ENGINE": "sqlite3"}, clear=True),
            self.assertRaises(ImproperlyConfigured),
        ):
            build_database_config(debug=False, argv=["gunicorn"])

        with (
            patch.dict("os.environ", {"DB_ENGINE": "postgresql", "DB_PASSWORD": ""}, clear=True),
            self.assertRaises(ImproperlyConfigured),
        ):
            build_database_config(debug=False, argv=["gunicorn"])

    def test_development_secrets_only_apply_in_debug_or_local_commands(self):
        options = {
            "debug": False,
            "fallback": "development-only-secret-0000000000000000000000",
            "error_message": "JWT_SECRET debe contener al menos 32 bytes",
        }
        with patch.dict("os.environ", {}, clear=True):
            with self.assertRaisesMessage(ImproperlyConfigured, "JWT_SECRET"):
                resolve_secret("JWT_SECRET", argv=["gunicorn"], **options)
            with self.assertRaises(ImproperlyConfigured):
                resolve_secret("JWT_SECRET", argv=["manage.py", "runserver"], **options)
            for command in ("test", "check", "makemigrations"):
                self.assertEqual(
                    resolve_secret("JWT_SECRET", argv=["manage.py", command], **options),
                    options["fallback"],
                )
            self.assertEqual(
                resolve_secret("JWT_SECRET", argv=["gunicorn"], **{**options, "debug": True}),
                options["fallback"],
            )

        with patch.dict("os.environ", {"JWT_SECRET": "corto"}, clear=True):
            with self.assertRaises(ImproperlyConfigured):
                resolve_secret("JWT_SECRET", argv=["manage.py", "test"], **options)

    def test_api_responds_only_with_json_even_for_browsers(self):
        response = self.client.get(
            "/api/purchases/orders", HTTP_ACCEPT="text/html,application/xhtml+xml,*/*;q=0.8"
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response["Content-Type"], "application/json")

    @override_settings(DOCS_ENABLED=True)
    def test_runserver_displays_swagger_and_openapi_links_on_bind(self):
        stdout = StringIO()
        cmd = RunserverCommand(stdout=stdout)
        cmd.addr = "localhost"
        cmd.protocol = "http"
        cmd._raw_ipv6 = False

        cmd.on_bind(8000)
        output = stdout.getvalue()

        self.assertIn("http://localhost:8000/docs", output)
        self.assertIn("http://localhost:8000/api/purchases/openapi.json", output)
        self.assertIn("http://localhost:8000/health/live", output)
