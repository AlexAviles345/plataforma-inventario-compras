import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from django.db import DatabaseError, connection, transaction
from django.test import TestCase

from apps.orders.models import OrderCurrency, OrderStatus, PurchaseOrder
from apps.orders.services import create_purchase_order
from apps.orders.tests.test_orders import _mint_jwt
from apps.projections.models import ProductProjection, ProjectionProductUnit, UserProjection
from core.authentication import AuthenticatedActor

CLIENT_IP = "203.0.113.7"
USER_AGENT = "Pruebas/1.0"


def _logbook(**filters: Any) -> list[dict[str, Any]]:
    """Filas de la bitácora en orden de inserción, con los filtros por igualdad."""
    where = " AND ".join(f"{column} = %s" for column in filters) or "true"
    with connection.cursor() as cursor:
        cursor.execute(
            f"SELECT *, previous_data::text AS previous_json, new_data::text AS new_json "
            f"FROM logbook WHERE {where} ORDER BY id",
            list(filters.values()),
        )
        names = [column.name for column in cursor.description]
        rows = [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]
    for row in rows:
        row["previous_data"] = json.loads(row.pop("previous_json") or "null")
        row["new_data"] = json.loads(row.pop("new_json") or "null")
    return rows


class LogbookTestCase(TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 15, 10, 0, 0, tzinfo=UTC)
        self.agent_id = uuid.uuid4()
        self.other_agent_id = uuid.uuid4()
        self.admin_id = uuid.uuid4()
        for user_id, email, name, role in (
            (self.agent_id, "agente1@techdistribution.com", "Uno", "PURCHASES_AGENT"),
            (self.other_agent_id, "agente2@techdistribution.com", "Dos", "PURCHASES_AGENT"),
            (self.admin_id, "admin@techdistribution.com", "Admin", "ADMIN"),
        ):
            UserProjection.objects.create(
                user_id=user_id,
                email=email,
                given_names="Agente",
                first_surname=name,
                active=True,
                assignments=[{"system": "PURCHASES", "role": role}],
                entity_version=1,
                source_event_id=uuid.uuid4(),
                source_event_at=self.now,
                projected_at=self.now,
            )
        self.product = ProductProjection.objects.create(
            product_id=uuid.uuid4(),
            sku="LAP-PRO-16",
            name="Laptop Pro 16",
            unit=ProjectionProductUnit.UNIT,
            stock_on_hand=30,
            active=True,
            created_by=self.admin_id,
            updated_by=self.admin_id,
            entity_version=1,
            source_event_id=uuid.uuid4(),
            source_event_at=self.now,
            projected_at=self.now,
        )
        self.tokens = {
            self.agent_id: _mint_jwt(user_id=self.agent_id, email="agente1@techdistribution.com"),
            self.other_agent_id: _mint_jwt(
                user_id=self.other_agent_id, email="agente2@techdistribution.com"
            ),
            self.admin_id: _mint_jwt(
                user_id=self.admin_id, email="admin@techdistribution.com", role="ADMIN"
            ),
        }

    def _request(self, method: str, path: str, user_id: uuid.UUID, body: Any = None):
        return getattr(self.client, method)(
            path,
            data=json.dumps(body) if body is not None else None,
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {self.tokens[user_id]}",
            HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
            HTTP_X_CLIENT_IP=CLIENT_IP,
            HTTP_USER_AGENT=USER_AGENT,
        )

    def _create_order(self, quantity: int = 2) -> tuple[dict[str, Any], str]:
        response = self._request(
            "post",
            "/api/purchases/orders",
            self.agent_id,
            {
                "supplierName": "Mayorista Cómputo MX",
                "lines": [
                    {
                        "productId": str(self.product.product_id),
                        "quantity": quantity,
                        "unitPrice": "100.00",
                    }
                ],
            },
        )
        self.assertEqual(response.status_code, 201)
        return response.json()["data"], response["X-Request-Id"]


class LogbookCaptureTests(LogbookTestCase):
    def test_http_changes_are_logged_with_the_request_context(self):
        order, request_id = self._create_order()
        line_id = order["lines"][0]["id"]

        created = _logbook(action="ORDER_CREATED")
        self.assertEqual(
            [(row["affected_table"], row["operation"], row["record_id"]) for row in created],
            [
                ("purchase_orders", "INSERT", order["id"]),
                ("purchase_order_lines", "INSERT", f"{order['id']}:{line_id}"),
            ],
        )
        header = created[0]
        self.assertEqual(header["source"], "SYSTEM")
        self.assertEqual(header["module"], "Órdenes de compra")
        self.assertEqual(header["entity"], "Orden de compra")
        self.assertEqual(header["description"], "Alta de una orden para Mayorista Cómputo MX")
        self.assertEqual(str(header["request_id"]), request_id)
        self.assertEqual(header["user_application"], str(self.agent_id))
        self.assertEqual(header["user_role"], "PURCHASES:PURCHASES_AGENT")
        self.assertEqual(header["ip"], CLIENT_IP)
        self.assertEqual(header["user_agent"], USER_AGENT)
        self.assertEqual(header["db_user"], connection.settings_dict["USER"])
        self.assertTrue(header["is_successful"])
        self.assertIsNone(header["previous_data"])
        self.assertEqual(header["new_data"]["status"], "DRAFT")
        self.assertIsNotNone(header["transaction_id"])

        response = self._request(
            "put",
            f"/api/purchases/orders/{order['id']}",
            self.agent_id,
            {
                "expectedVersion": 1,
                "supplierName": "Mayorista Cómputo MX",
                "lines": [
                    {
                        "productId": str(self.product.product_id),
                        "quantity": 5,
                        "unitPrice": "100.00",
                    }
                ],
            },
        )
        self.assertEqual(response.status_code, 200)
        updated = _logbook(action="ORDER_UPDATED")
        self.assertEqual(
            [(row["affected_table"], row["operation"]) for row in updated],
            [
                ("purchase_order_lines", "DELETE"),
                ("purchase_order_lines", "INSERT"),
                ("purchase_orders", "UPDATE"),
            ],
        )
        order_change = updated[2]
        # En UPDATE solo se guardan las columnas que cambiaron.
        self.assertEqual(
            set(order_change["previous_data"]), {"total_amount", "version", "updated_at"}
        )
        self.assertEqual(order_change["previous_data"]["version"], 1)
        self.assertEqual(order_change["new_data"]["version"], 2)
        self.assertEqual(order_change["description"], "Edición de la orden de Mayorista Cómputo MX")

        response = self._request(
            "post",
            f"/api/purchases/orders/{order['id']}/cancel",
            self.agent_id,
            {"expectedVersion": 2, "reason": "Ya no se necesita"},
        )
        self.assertEqual(response.status_code, 200)
        (cancelled,) = _logbook(action="ORDER_CANCELLED")
        self.assertEqual(
            cancelled["description"],
            "Cancelación de la orden de Mayorista Cómputo MX: Ya no se necesita",
        )
        self.assertEqual(cancelled["new_data"]["status"], "CANCELLED")

    def test_rejected_operations_are_logged_as_failures(self):
        order, _ = self._create_order()

        foreign = self._request(
            "post",
            f"/api/purchases/orders/{order['id']}/submit",
            self.other_agent_id,
            {"expectedVersion": 1},
        )
        self.assertEqual(foreign.status_code, 403)
        stale = self._request(
            "post",
            f"/api/purchases/orders/{order['id']}/cancel",
            self.agent_id,
            {"expectedVersion": 7},
        )
        self.assertEqual(stale.status_code, 409)

        (submit_failure,) = _logbook(action="ORDER_SUBMIT_FAILED")
        self.assertFalse(submit_failure["is_successful"])
        self.assertEqual(submit_failure["record_id"], order["id"])
        self.assertEqual(submit_failure["user_application"], str(self.other_agent_id))
        self.assertEqual(submit_failure["source"], "SYSTEM")
        self.assertEqual(submit_failure["new_data"], {"code": "FORBIDDEN"})
        self.assertIsNotNone(submit_failure["error_message"])
        self.assertIsNone(submit_failure["affected_table"])

        (cancel_failure,) = _logbook(action="ORDER_CANCEL_FAILED")
        self.assertEqual(cancel_failure["new_data"], {"code": "VERSION_CONFLICT"})
        self.assertEqual(cancel_failure["user_application"], str(self.agent_id))
        # El rechazo no deja cambios de filas.
        self.assertEqual(PurchaseOrder.objects.get(id=order["id"]).status, OrderStatus.DRAFT)
        self.assertEqual(len(_logbook(record_id=order["id"], operation="UPDATE")), 0)

    def test_service_outside_a_request_is_logged_as_job(self):
        actor = AuthenticatedActor(
            user_id=self.agent_id,
            email="agente1@techdistribution.com",
            role="PURCHASES_AGENT",
            system="PURCHASES",
            iat=0,
            exp=0,
        )
        request_id = uuid.uuid4()
        create_purchase_order(
            actor=actor,
            raw_idempotency_key=str(uuid.uuid4()),
            raw_payload={
                "supplierName": "Proveedor Nocturno",
                "lines": [
                    {"productId": str(self.product.product_id), "quantity": 1, "unitPrice": "9.50"}
                ],
            },
            request_id=request_id,
        )
        rows = _logbook(action="ORDER_CREATED")
        self.assertEqual({row["source"] for row in rows}, {"JOB"})
        self.assertEqual({row["request_id"] for row in rows}, {request_id})
        self.assertEqual({row["ip"] for row in rows}, {None})

    def test_changes_without_context_are_logged_as_database(self):
        with transaction.atomic():
            order = PurchaseOrder.objects.create(
                requester_id=self.agent_id,
                supplier_name="Cambio directo",
                currency=OrderCurrency.MXN,
                status=OrderStatus.DRAFT,
                total_amount=Decimal("10.00"),
                last_modified_by=self.agent_id,
            )
            PurchaseOrder.objects.filter(id=order.id).update(supplier_name="Cambio directo")
            PurchaseOrder.objects.filter(id=order.id).update(supplier_name="Otro nombre")

        rows = _logbook(record_id=str(order.id))
        # La actualización sin cambios reales no deja fila.
        self.assertEqual([row["operation"] for row in rows], ["INSERT", "UPDATE"])
        for row in rows:
            self.assertEqual(row["source"], "DATABASE")
            self.assertEqual(row["action"], row["operation"])
            self.assertIsNone(row["user_application"])
            self.assertIsNone(row["description"])
        self.assertEqual(rows[1]["previous_data"], {"supplier_name": "Cambio directo"})

    def test_logbook_only_accepts_inserts(self):
        self._create_order()
        for statement in ("UPDATE logbook SET action = 'X'", "DELETE FROM logbook"):
            with self.assertRaises(DatabaseError), transaction.atomic(), connection.cursor() as c:
                c.execute(statement)

        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO logbook (source, module, action, db_user) "
                "VALUES ('SYSTEM', 'Pruebas', 'MANUAL', 'impostor') RETURNING db_user"
            )
            self.assertEqual(cursor.fetchone()[0], connection.settings_dict["USER"])
            with self.assertRaises(DatabaseError), transaction.atomic():
                cursor.execute(
                    "INSERT INTO logbook (source, module, action, is_successful) "
                    "VALUES ('SYSTEM', 'Pruebas', 'MANUAL', false)"
                )


class LogbookEndpointTests(LogbookTestCase):
    def _list(self, user_id: uuid.UUID | None = None, **params: str):
        return self.client.get(
            "/api/purchases/logbook",
            params,
            HTTP_AUTHORIZATION=f"Bearer {self.tokens[user_id or self.admin_id]}",
        )

    def test_admin_lists_the_newest_first_with_the_user(self):
        _, request_id = self._create_order()

        response = self._list(limit="1")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["meta"]["total"], 2)
        (entry,) = body["data"]
        self.assertEqual(entry["affectedTable"], "purchase_order_lines")
        self.assertEqual(entry["requestId"], request_id)
        self.assertEqual(
            entry["user"],
            {
                "id": str(self.agent_id),
                "fullName": "Agente Uno",
                "email": "agente1@techdistribution.com",
            },
        )
        self.assertEqual(entry["newData"]["quantity"], 2)
        self.assertIsNone(entry["previousData"])
        self.assertTrue(entry["createdAt"].endswith("Z"))

    def test_filters_combine(self):
        order, _ = self._create_order()
        self._request(
            "post",
            f"/api/purchases/orders/{order['id']}/submit",
            self.other_agent_id,
            {"expectedVersion": 1},
        )

        by_record = self._list(recordId=order["id"]).json()
        self.assertEqual(by_record["meta"]["total"], 3)
        failures = self._list(success="false").json()["data"]
        self.assertEqual([entry["action"] for entry in failures], ["ORDER_SUBMIT_FAILED"])
        self.assertEqual(
            self._list(table="purchase_orders", source="SYSTEM").json()["meta"]["total"], 1
        )
        self.assertEqual(self._list(userId=str(self.other_agent_id)).json()["meta"]["total"], 1)
        self.assertEqual(self._list(search="agente1@").json()["meta"]["total"], 2)
        self.assertEqual(self._list(search="o%M").json()["meta"]["total"], 0)
        self.assertEqual(self._list(source="DATABASE").json()["meta"]["total"], 0)

        # Una operación: la entrada y las demás filas de su misma transacción.
        line = next(
            entry for entry in by_record["data"] if entry["affectedTable"] == "purchase_order_lines"
        )
        operation = self._list(operationOf=line["id"]).json()["data"]
        self.assertEqual(
            sorted(entry["affectedTable"] for entry in operation),
            ["purchase_order_lines", "purchase_orders"],
        )
        # Un rechazo no tiene transacción: es una operación por sí solo.
        alone = self._list(operationOf=failures[0]["id"]).json()["data"]
        self.assertEqual([entry["id"] for entry in alone], [failures[0]["id"]])

    def test_invalid_filters_are_rejected(self):
        for params in (
            {"source": "OTHER"},
            {"userId": "no-es-uuid"},
            {"success": "si"},
            {"from": "2026-12-01"},
            {"desconocido": "1"},
            {"operationOf": "abc"},
        ):
            with self.subTest(params=params):
                response = self._list(**params)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["code"], "VALIDATION_ERROR")

    def test_only_admins_can_read_it(self):
        response = self._list(self.agent_id)
        self.assertEqual(response.status_code, 403)
