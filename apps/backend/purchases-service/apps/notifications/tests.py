import threading
import time
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

from django.conf import settings
from django.core.signals import request_finished
from django.db import close_old_connections
from django.test import TestCase
from django.utils import timezone

from apps.notifications.models import Notification
from apps.orders.models.choices import OrderStatus, ProductUnit
from apps.orders.models.purchase_order import PurchaseOrder
from apps.orders.models.purchase_order_line import PurchaseOrderLine
from apps.projections.consumers import PRODUCTS_CONSUMER_SPEC, USERS_CONSUMER_SPEC
from apps.projections.models import UserProjection
from apps.projections.services import ingest_domain_event
from core.authentication import encode_hs256_jwt

URL = "/api/purchases/me/notifications"
OFFSETS = iter(range(1, 1_000_000))


def _token(user_id: uuid.UUID, *, role: str = "PURCHASES_AGENT", system: str = "PURCHASES") -> str:
    now = int(time.time())
    return encode_hs256_jwt(
        {
            "sub": str(user_id),
            "email": "agente@techdistribution.test",
            "role": role,
            "system": system,
            "iat": now,
            "exp": now + 600,
            "iss": settings.JWT_ISSUER,
            "aud": settings.JWT_AUDIENCE,
        },
        settings.JWT_SECRET,
    )


def _project_user(user_id: uuid.UUID) -> None:
    now = datetime(2026, 12, 14, tzinfo=UTC)
    UserProjection.objects.create(
        user_id=user_id,
        email="agente@techdistribution.test",
        given_names="Agente",
        first_surname="Prueba",
        active=True,
        assignments=[{"system": "PURCHASES", "role": "PURCHASES_AGENT"}],
        entity_version=1,
        source_event_id=uuid.uuid4(),
        source_event_at=now,
        projected_at=now,
    )


def _close(response) -> None:
    """Cierra un flujo como lo hace el cliente de pruebas, sin cerrar la conexión de la prueba."""
    request_finished.disconnect(close_old_connections)
    try:
        response.close()
    finally:
        request_finished.connect(close_old_connections)


def _seed(user_id: uuid.UUID, count: int) -> None:
    """Aviso 1 es el más reciente; cada uno es un minuto más antiguo."""
    now = timezone.now()
    Notification.objects.bulk_create(
        [
            Notification(
                user_id=user_id,
                type="TEST",
                title=f"Aviso {n}",
                body=f"Detalle {n}",
                created_at=now - timedelta(minutes=n),
            )
            for n in range(1, count + 1)
        ]
    )


def _ingest(domain: str, event: dict) -> None:
    spec = USERS_CONSUMER_SPEC if domain == "user" else PRODUCTS_CONSUMER_SPEC
    ingest_domain_event(
        raw_payload=event,
        expected_domain=domain,
        consumer_group=spec.consumer_group,
        topic=spec.topic,
        partition_number=0,
        offset_value=next(OFFSETS),
        partition_key=event["aggregateId"],
    )


def _event(aggregate_id: uuid.UUID, version: int, data: dict, kind: str) -> dict:
    return {
        "eventId": str(uuid.uuid4()),
        "eventType": f"{kind}{'Created' if version == 1 else 'Updated'}",
        "schemaVersion": 1,
        "aggregateId": str(aggregate_id),
        "entityVersion": version,
        "timestamp": "2026-12-14T18:00:00Z",
        "correlationId": str(uuid.uuid4()),
        "data": data,
    }


def _user_event(user_id: uuid.UUID, version: int, *, active: bool, assignments: list) -> dict:
    return _event(
        user_id,
        version,
        {
            "userId": str(user_id),
            "email": "otro@techdistribution.test",
            "givenNames": "Otro",
            "firstSurname": "Prueba",
            "secondSurname": None,
            "active": active,
            "assignments": assignments,
        },
        "User",
    )


def _product_event(product_id: uuid.UUID, version: int, *, active: bool) -> dict:
    actor = str(uuid.uuid4())
    return _event(
        product_id,
        version,
        {
            "productId": str(product_id),
            "sku": "LAP-001",
            "name": "Laptop",
            "unit": "UNIT",
            "stockOnHand": 5,
            "active": active,
            "createdBy": actor,
            "updatedBy": actor,
        },
        "Product",
    )


class MyNotificationsEndpointTests(TestCase):
    def setUp(self) -> None:
        self.user_id = uuid.uuid4()
        _project_user(self.user_id)
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {_token(self.user_id)}"}

    def _list(self, **params):
        return self.client.get(URL, params, **self.auth)

    def _post(self, path: str):
        return self.client.post(f"{URL}/{path}", **self.auth)

    def test_lists_nothing_without_notifications(self):
        response = self._list()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(
            response.json()["data"], {"items": [], "nextCursor": None, "unreadCount": 0}
        )

    def test_pages_by_cursor_from_newest_to_oldest(self):
        _seed(self.user_id, 25)
        first = self._list(limit=10).json()["data"]
        self.assertEqual(
            [item["title"] for item in first["items"]], [f"Aviso {n}" for n in range(1, 11)]
        )
        self.assertEqual(first["unreadCount"], 25)
        self.assertEqual(first["nextCursor"], first["items"][9]["id"])

        second = self._list(limit=10, cursor=first["nextCursor"]).json()["data"]
        self.assertEqual(second["items"][0]["title"], "Aviso 11")
        third = self._list(limit=10, cursor=second["nextCursor"]).json()["data"]
        self.assertEqual(
            [item["title"] for item in third["items"]], [f"Aviso {n}" for n in range(21, 26)]
        )
        self.assertIsNone(third["nextCursor"])

        self.assertEqual(len(self._list().json()["data"]["items"]), 20)

    def test_marks_one_or_all_as_read(self):
        _seed(self.user_id, 3)
        newest = self._list().json()["data"]["items"][0]["id"]

        response = self._post(f"{newest}/read")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"], {"unreadCount": 2})
        self.assertEqual(self._post(f"{newest}/read").status_code, 200)
        self.assertIsNotNone(self._list().json()["data"]["items"][0]["readAt"])

        response = self._post("read-all")
        self.assertEqual(response.json()["data"], {"unreadCount": 0})
        self.assertEqual(self._list().json()["data"]["unreadCount"], 0)

    def test_does_not_expose_notifications_of_other_users(self):
        other = uuid.uuid4()
        _seed(other, 1)
        foreign = str(Notification.objects.get(user_id=other).id)

        response = self._post(f"{foreign}/read")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["code"], "RESOURCE_NOT_FOUND")
        response = self._list(cursor=foreign)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["details"][0]["code"], "INVALID_CURSOR")
        self.assertIsNone(Notification.objects.get(user_id=other).read_at)

    def test_validates_cursor_limit_and_unknown_parameters(self):
        response = self._list(cursor="no-es-uuid", limit=0, page=2)
        self.assertEqual(response.status_code, 400)
        codes = {detail["field"]: detail["code"] for detail in response.json()["details"]}
        self.assertEqual(
            codes, {"cursor": "INVALID_UUID", "limit": "OUT_OF_RANGE", "page": "UNKNOWN_FIELD"}
        )
        self.assertEqual(self._list(limit=51).status_code, 400)
        self.assertEqual(self._post("no-es-uuid/read").status_code, 400)

    def test_requires_a_purchases_token(self):
        self.assertEqual(self.client.get(URL).status_code, 401)
        self.assertEqual(self.client.get(f"{URL}/stream").status_code, 401)
        inventory = _token(self.user_id, role="INVENTORY_MANAGER", system="INVENTORY")
        other_system = {"HTTP_AUTHORIZATION": f"Bearer {inventory}"}
        self.assertEqual(self.client.get(URL, **other_system).status_code, 403)


class NotificationStreamTests(TestCase):
    def setUp(self) -> None:
        self.user_id = uuid.uuid4()
        _project_user(self.user_id)
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {_token(self.user_id)}"}

    @patch("apps.notifications.views.STREAM_POLL_SECONDS", 0.01)
    def test_streams_the_summary_and_pushes_new_notifications(self):
        response = self.client.get(f"{URL}/stream", HTTP_ACCEPT="text/event-stream", **self.auth)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith("text/event-stream"))
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(response["X-Accel-Buffering"], "no")
        chunks = iter(response.streaming_content)
        try:
            self.assertEqual(next(chunks), b"retry: 5000\n\n")
            self.assertEqual(
                next(chunks),
                b'event: notifications\ndata: {"unreadCount":0,"latest":null}\n\n',
            )
            _seed(self.user_id, 1)
            update = next(chunks).decode()
            self.assertIn('"unreadCount":1', update)
            self.assertIn('"title":"Aviso 1"', update)
        finally:
            _close(response)

    def test_frees_its_slot_when_the_response_closes(self):
        with patch("apps.notifications.views._stream_slots", threading.BoundedSemaphore(1)):
            first = self.client.get(f"{URL}/stream", **self.auth)
            self.assertEqual(first.status_code, 200)

            second = self.client.get(f"{URL}/stream", **self.auth)
            self.assertEqual(second.status_code, 429)
            self.assertEqual(second["Content-Type"], "application/json")
            self.assertEqual(second["Retry-After"], "30")
            self.assertEqual(second.json()["code"], "RATE_LIMITED")

            # Cerrar sin haber leído nada también libera el lugar.
            _close(first)
            third = self.client.get(f"{URL}/stream", **self.auth)
            self.assertEqual(third.status_code, 200)
            _close(third)


class NotificationTriggerTests(TestCase):
    def test_warns_requesters_of_drafts_when_a_product_is_deactivated(self):
        product_id = uuid.uuid4()
        _ingest("product", _product_event(product_id, 1, active=True))
        draft_owner, submitted_owner = uuid.uuid4(), uuid.uuid4()
        draft = self._order(draft_owner, product_id, OrderStatus.DRAFT)
        self._order(submitted_owner, product_id, OrderStatus.SUBMITTED)

        _ingest("product", _product_event(product_id, 2, active=False))

        notice = Notification.objects.get(user_id=draft_owner)
        self.assertEqual(notice.type, "PRODUCT_DEACTIVATED")
        self.assertEqual(notice.link, f"/ordenes/{draft.id}")
        self.assertIn("Laptop (LAP-001) se desactivó en Inventario", notice.body)
        self.assertFalse(Notification.objects.filter(user_id=submitted_owner).exists())

        # Repetir el estado inactivo no vuelve a avisar.
        _ingest("product", _product_event(product_id, 3, active=False))
        self.assertEqual(Notification.objects.count(), 1)

    def test_warns_the_user_when_their_purchases_access_changes(self):
        user_id = uuid.uuid4()
        agent = [{"system": "PURCHASES", "role": "PURCHASES_AGENT"}]
        admin = [{"system": "PURCHASES", "role": "ADMIN"}]
        _ingest("user", _user_event(user_id, 1, active=True, assignments=agent))
        self.assertFalse(Notification.objects.exists())

        _ingest("user", _user_event(user_id, 2, active=True, assignments=admin))
        notice = Notification.objects.get(user_id=user_id)
        self.assertEqual(notice.type, "ACCESS_CHANGED")
        self.assertEqual(
            notice.body,
            "Ahora tienes el rol Administrador en Compras. "
            "Si tu sesión se cerró, vuelve a iniciarla.",
        )

        _ingest("user", _user_event(user_id, 3, active=True, assignments=admin))
        _ingest("user", _user_event(user_id, 4, active=False, assignments=admin))
        self.assertEqual(Notification.objects.count(), 1)
        _ingest("user", _user_event(user_id, 5, active=True, assignments=admin))
        self.assertEqual(Notification.objects.count(), 2)

    @staticmethod
    def _order(requester: uuid.UUID, product_id: uuid.UUID, status: str) -> PurchaseOrder:
        order = PurchaseOrder.objects.create(
            requester_id=requester,
            supplier_name="Proveedor Norte",
            status=status,
            total_amount=Decimal("100.00"),
            last_modified_by=requester,
            submitted_at=timezone.now() if status == OrderStatus.SUBMITTED else None,
        )
        PurchaseOrderLine.objects.create(
            order=order,
            position=1,
            product_id=product_id,
            sku_snapshot="LAP-001",
            name_snapshot="Laptop",
            unit=ProductUnit.UNIT,
            quantity=1,
            unit_price=Decimal("100.00"),
            line_total=Decimal("100.00"),
        )
        return order
