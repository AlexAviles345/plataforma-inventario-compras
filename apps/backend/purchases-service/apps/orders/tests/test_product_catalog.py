import time
import uuid
from datetime import UTC, datetime

from django.conf import settings
from django.test import TestCase, override_settings

from apps.projections.models import ProductProjection, ProjectionProductUnit, UserProjection
from core.authentication import encode_hs256_jwt


def _mint_token(
    *,
    user_id: uuid.UUID,
    email: str,
    role: str,
    system: str,
) -> str:
    now = int(time.time())
    return encode_hs256_jwt(
        {
            "sub": str(user_id),
            "email": email,
            "role": role,
            "system": system,
            "iat": now,
            "exp": now + 600,
            "iss": settings.JWT_ISSUER,
            "aud": settings.JWT_AUDIENCE,
        },
        settings.JWT_SECRET,
    )


class ProductCatalogEndpointsTests(TestCase):
    def setUp(self) -> None:
        self.now = datetime(2026, 12, 4, 16, 0, 0, tzinfo=UTC)
        self.agent_id = uuid.uuid4()
        self.admin_id = uuid.uuid4()
        self.inventory_manager_id = uuid.uuid4()

        self._create_user(
            user_id=self.agent_id,
            email="agent@techdistribution.com",
            role="PURCHASES_AGENT",
            system="PURCHASES",
        )
        self._create_user(
            user_id=self.admin_id,
            email="admin@techdistribution.com",
            role="ADMIN",
            system="PURCHASES",
        )
        self._create_user(
            user_id=self.inventory_manager_id,
            email="inventory@techdistribution.com",
            role="INVENTORY_MANAGER",
            system="INVENTORY",
        )

        self.agent_token = _mint_token(
            user_id=self.agent_id,
            email="agent@techdistribution.com",
            role="PURCHASES_AGENT",
            system="PURCHASES",
        )
        self.admin_token = _mint_token(
            user_id=self.admin_id,
            email="admin@techdistribution.com",
            role="ADMIN",
            system="PURCHASES",
        )
        self.inventory_token = _mint_token(
            user_id=self.inventory_manager_id,
            email="inventory@techdistribution.com",
            role="INVENTORY_MANAGER",
            system="INVENTORY",
        )

        self.alpha = self._create_product(
            sku="DOCK-A1",
            name="Alpha Dock",
            stock=7,
            active=True,
        )
        self.monitor = self._create_product(
            sku="MON-4K",
            name="Monitor Profesional",
            stock=12,
            active=True,
        )
        self.mouse = self._create_product(
            sku="MOUSE-ERG",
            name="Mouse Ergonómico",
            stock=20,
            active=True,
        )
        self.retired = self._create_product(
            sku="LEGACY-01",
            name="Producto Retirado",
            stock=0,
            active=False,
        )

    def _create_user(
        self,
        *,
        user_id: uuid.UUID,
        email: str,
        role: str,
        system: str,
    ) -> UserProjection:
        return UserProjection.objects.create(
            user_id=user_id,
            email=email,
            given_names=email.split("@", maxsplit=1)[0],
            first_surname="Prueba",
            active=True,
            assignments=[{"system": system, "role": role}],
            entity_version=1,
            source_event_id=uuid.uuid4(),
            source_event_at=self.now,
            projected_at=self.now,
        )

    def _create_product(
        self,
        *,
        sku: str,
        name: str,
        stock: int,
        active: bool,
    ) -> ProductProjection:
        return ProductProjection.objects.create(
            product_id=uuid.uuid4(),
            sku=sku,
            name=name,
            unit=ProjectionProductUnit.UNIT,
            stock_on_hand=stock,
            active=active,
            created_by=self.admin_id,
            updated_by=self.admin_id,
            entity_version=2,
            source_event_id=uuid.uuid4(),
            source_event_at=self.now,
            projected_at=self.now,
        )

    @staticmethod
    def _headers(token: str) -> dict[str, str]:
        return {"HTTP_AUTHORIZATION": f"Bearer {token}"}

    def test_agent_and_admin_can_list_active_products(self) -> None:
        for token in (self.agent_token, self.admin_token):
            with self.subTest(token=token[:20]):
                response = self.client.get(
                    "/api/purchases/products",
                    **self._headers(token),
                )

                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertFalse(body["error"])
                self.assertEqual(body["statusCode"], 200)
                self.assertEqual(
                    body["meta"], {"page": 1, "limit": 20, "total": 3, "totalPages": 1}
                )
                self.assertEqual(
                    [item["name"] for item in body["data"]],
                    ["Alpha Dock", "Monitor Profesional", "Mouse Ergonómico"],
                )
                self.assertEqual(
                    body["data"][0],
                    {
                        "productId": str(self.alpha.product_id),
                        "sku": "DOCK-A1",
                        "name": "Alpha Dock",
                        "unit": "UNIT",
                        "stockOnHand": 7,
                        "active": True,
                        "entityVersion": 2,
                        "projectedAt": "2026-12-04T16:00:00.000Z",
                    },
                )

    def test_requires_purchases_identity(self) -> None:
        unauthenticated = self.client.get("/api/purchases/products")
        wrong_system = self.client.get(
            "/api/purchases/products",
            **self._headers(self.inventory_token),
        )

        self.assertEqual(unauthenticated.status_code, 401)
        self.assertEqual(unauthenticated.json()["code"], "AUTHENTICATION_REQUIRED")
        self.assertEqual(wrong_system.status_code, 403)
        self.assertEqual(wrong_system.json()["code"], "FORBIDDEN")

    def test_search_is_case_insensitive_and_normalizes_control_characters(self) -> None:
        by_sku = self.client.get(
            "/api/purchases/products",
            {"search": "mon-4k"},
            **self._headers(self.agent_token),
        )
        normalized = self.client.get(
            "/api/purchases/products",
            {"search": "Alpha\tDock"},
            **self._headers(self.agent_token),
        )

        self.assertEqual(by_sku.status_code, 200)
        self.assertEqual([item["sku"] for item in by_sku.json()["data"]], ["MON-4K"])
        self.assertEqual(normalized.status_code, 200)
        self.assertEqual(
            [item["productId"] for item in normalized.json()["data"]],
            [str(self.alpha.product_id)],
        )

    def test_can_filter_inactive_products_and_paginate(self) -> None:
        inactive = self.client.get(
            "/api/purchases/products",
            {"active": "false"},
            **self._headers(self.agent_token),
        )
        second_page = self.client.get(
            "/api/purchases/products",
            {"page": "2", "limit": "2"},
            **self._headers(self.agent_token),
        )

        self.assertEqual(inactive.status_code, 200)
        self.assertEqual(inactive.json()["meta"]["total"], 1)
        self.assertEqual(inactive.json()["data"][0]["productId"], str(self.retired.product_id))
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(
            second_page.json()["meta"], {"page": 2, "limit": 2, "total": 3, "totalPages": 2}
        )
        self.assertEqual(
            [item["productId"] for item in second_page.json()["data"]],
            [str(self.mouse.product_id)],
        )

    def test_returns_empty_page_as_valid_response(self) -> None:
        ProductProjection.objects.all().delete()

        response = self.client.get(
            "/api/purchases/products",
            **self._headers(self.agent_token),
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"], [])
        self.assertEqual(response.json()["meta"]["total"], 0)
        self.assertEqual(response.json()["meta"]["totalPages"], 0)

    def test_rejects_malformed_or_unknown_query_parameters(self) -> None:
        cases = [
            ("?page=0", "page", "INVALID_PAGE"),
            ("?limit=101", "limit", "INVALID_LIMIT"),
            ("?active=", "active", "INVALID_BOOLEAN"),
            ("?active=yes", "active", "INVALID_BOOLEAN"),
            (f"?search={'x' * 201}", "search", "SEARCH_TOO_LONG"),
            ("?sort=name", "sort", "UNKNOWN_QUERY_PARAMETER"),
            ("?page=1&page=2", "page", "DUPLICATE_QUERY_PARAMETER"),
        ]

        for query, field, code in cases:
            with self.subTest(query=query):
                response = self.client.get(
                    f"/api/purchases/products{query}",
                    **self._headers(self.agent_token),
                )

                self.assertEqual(response.status_code, 400)
                body = response.json()
                self.assertEqual(body["code"], "VALIDATION_ERROR")
                self.assertIn(
                    {"field": field, "code": code},
                    [
                        {"field": detail.get("field"), "code": detail["code"]}
                        for detail in body["details"]
                    ],
                )

    def test_only_read_methods_are_exposed(self) -> None:
        response = self.client.post(
            "/api/purchases/products",
            data={},
            content_type="application/json",
            **self._headers(self.admin_token),
        )

        self.assertEqual(response.status_code, 405)
        self.assertEqual(response.json()["code"], "METHOD_NOT_ALLOWED")

    @override_settings(DOCS_ENABLED=True)
    def test_openapi_includes_product_catalog_contract(self) -> None:
        response = self.client.get(
            "/api/purchases/openapi.json",
            **self._headers(self.admin_token),
        )

        self.assertEqual(response.status_code, 200)
        operation = response.json()["paths"]["/api/purchases/products"]["get"]
        self.assertEqual(
            {parameter["name"] for parameter in operation["parameters"]},
            {"page", "limit", "search", "active"},
        )
        self.assertEqual(operation["security"], [{"bearerAuth": []}])
