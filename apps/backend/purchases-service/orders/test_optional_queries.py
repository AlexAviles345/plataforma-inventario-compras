import uuid
from datetime import UTC, datetime
from decimal import Decimal

from django.test import TestCase

from core.authentication import AuthenticatedActor
from core.exceptions import DomainValidationError
from orders import test_product_catalog as catalog_tests
from orders.models import PurchaseOrder
from orders.services.order_service import list_purchase_orders


class OrderQueryTests(TestCase):
    def setUp(self):
        self.user_id = uuid.uuid4()
        self.actor = AuthenticatedActor(
            user_id=self.user_id,
            email="agent@example.com",
            role="PURCHASES_AGENT",
            system="PURCHASES",
            iat=1,
            exp=9999999999,
        )
        self.start = datetime(2026, 12, 1, tzinfo=UTC)
        self.end = datetime(2026, 12, 2, tzinfo=UTC)
        for requester, created, supplier in [
            (self.user_id, self.start, "Acme"),
            (self.user_id, self.end, "Acme"),
            (uuid.uuid4(), self.start, "Acme"),
        ]:
            PurchaseOrder.objects.create(
                requester_id=requester,
                last_modified_by=requester,
                supplier_name=supplier,
                total_amount=Decimal("10.00"),
                created_at=created,
            )

    def test_half_open_dates_and_search_preserve_ownership(self):
        result = list_purchase_orders(
            actor=self.actor,
            query_params={
                "search": "aCm",
                "createdFrom": self.start.isoformat(),
                "createdTo": self.end.isoformat(),
            },
        )
        self.assertEqual(result.total, 1)

    def test_invalid_dates_ranges_and_unknown_fields(self):
        for params in [
            {"createdFrom": "2026-12-01"},
            {"createdFrom": "2026-12-01T00:00:00"},
            {"createdFrom": "bad"},
            {"createdFrom": self.end.isoformat(), "createdTo": self.start.isoformat()},
            {"search": "a" * 201},
            {"unknown": "x"},
        ]:
            with self.subTest(params=params), self.assertRaises(DomainValidationError):
                list_purchase_orders(actor=self.actor, query_params=params)


class SupplierQueryTests(TestCase):
    setUp = catalog_tests.ProductCatalogEndpointsTests.setUp
    _create_user = catalog_tests.ProductCatalogEndpointsTests._create_user
    _create_product = catalog_tests.ProductCatalogEndpointsTests._create_product

    # Reutiliza identidades/proyecciones reales y los JWT de la prueba de catálogo.
    def test_suggestions_are_scoped_counted_and_validated(self):
        for requester, name in [
            (self.agent_id, "Acme"),
            (self.agent_id, "Acme"),
            (self.admin_id, "Privado"),
        ]:
            PurchaseOrder.objects.create(
                requester_id=requester,
                last_modified_by=requester,
                supplier_name=name,
                total_amount=Decimal("10.00"),
            )
        response = self.client.get(
            "/api/purchases/suppliers?search=ac", HTTP_AUTHORIZATION=f"Bearer {self.agent_token}"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"][0]["orderCount"], 2)
        response = self.client.get(
            "/api/purchases/suppliers", HTTP_AUTHORIZATION=f"Bearer {self.agent_token}"
        )
        self.assertEqual([row["supplierName"] for row in response.json()["data"]], ["Acme"])
        response = self.client.get(
            "/api/purchases/suppliers", HTTP_AUTHORIZATION=f"Bearer {self.admin_token}"
        )
        self.assertEqual(len(response.json()["data"]), 2)
        for query in ["limit=0", "limit=21", "limit=abc", "unknown=x", "limit=1&limit=2"]:
            self.assertEqual(
                self.client.get(
                    f"/api/purchases/suppliers?{query}",
                    HTTP_AUTHORIZATION=f"Bearer {self.agent_token}",
                ).status_code,
                400,
            )
        self.assertEqual(
            self.client.get(
                "/api/purchases/suppliers", HTTP_AUTHORIZATION=f"Bearer {self.inventory_token}"
            ).status_code,
            403,
        )
