import json
import time
import uuid
from datetime import UTC, datetime

from django.conf import settings
from django.test import TestCase

from apps.preferences.models import UserPreference
from apps.projections.models import UserProjection
from core.authentication import encode_hs256_jwt

URL = "/api/purchases/me/preferences"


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


class MyPreferencesEndpointTests(TestCase):
    def setUp(self) -> None:
        self.user_id = uuid.uuid4()
        now = datetime(2026, 12, 14, tzinfo=UTC)
        UserProjection.objects.create(
            user_id=self.user_id,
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
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {_token(self.user_id)}"}

    def _put(self, body: object):
        return self.client.put(
            URL, data=json.dumps(body), content_type="application/json", **self.auth
        )

    def test_returns_defaults_when_nothing_was_saved(self):
        response = self.client.get(URL, **self.auth)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(response.json()["data"], {"theme": "system", "updatedAt": None})

    def test_saves_and_replaces_the_theme_of_the_authenticated_user(self):
        response = self._put({"theme": "dark"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["theme"], "dark")
        self.assertTrue(response.json()["data"]["updatedAt"].endswith("Z"))
        self.assertEqual(self._put({"theme": "light"}).status_code, 200)

        response = self.client.get(URL, **self.auth)
        self.assertEqual(response.json()["data"]["theme"], "light")
        self.assertEqual(
            list(UserPreference.objects.values_list("user_id", "theme")),
            [(self.user_id, "light")],
        )

    def test_rejects_unknown_themes_fields_and_bodies(self):
        response = self._put({"theme": "blue", "x": 1})
        self.assertEqual(response.status_code, 400)
        payload = response.json()
        self.assertEqual(payload["code"], "VALIDATION_ERROR")
        self.assertEqual(
            {(d["field"], d["code"]) for d in payload["details"]},
            {("theme", "INVALID_THEME"), ("x", "UNKNOWN_FIELD")},
        )
        self.assertEqual(self._put({}).json()["details"][0]["code"], "REQUIRED")
        self.assertEqual(self._put([]).json()["details"][0]["code"], "INVALID_BODY")
        self.assertFalse(UserPreference.objects.exists())

    def test_requires_a_purchases_token(self):
        self.assertEqual(self.client.get(URL).status_code, 401)
        inventory = _token(self.user_id, role="INVENTORY_MANAGER", system="INVENTORY")
        response = self.client.get(URL, HTTP_AUTHORIZATION=f"Bearer {inventory}")
        self.assertEqual(response.status_code, 403)
