from typing import Any

from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.preferences.models import Theme, UserPreference
from core.api_response import success_response
from core.exceptions import DomainValidationError, FieldErrorDetail

NO_STORE = {"Cache-Control": "no-store"}
THEMES = [choice.value for choice in Theme]

PREFERENCES_ENVELOPE = inline_serializer(
    "UserPreferencesEnvelope",
    fields={
        "error": serializers.BooleanField(),
        "statusCode": serializers.IntegerField(),
        "message": serializers.CharField(),
        "data": inline_serializer(
            "UserPreferences",
            fields={
                "theme": serializers.ChoiceField(choices=THEMES),
                "updatedAt": serializers.DateTimeField(allow_null=True),
            },
        ),
    },
)


def _serialize(preference: UserPreference | None) -> dict[str, Any]:
    if preference is None:
        return {"theme": Theme.SYSTEM.value, "updatedAt": None}
    return {
        "theme": preference.theme,
        "updatedAt": preference.updated_at.isoformat().replace("+00:00", "Z"),
    }


def _validate_theme(payload: Any) -> str:
    if not isinstance(payload, dict):
        raise DomainValidationError(
            "El cuerpo de la solicitud debe ser un objeto JSON",
            details=[FieldErrorDetail(code="INVALID_BODY", message="Se esperaba un objeto JSON")],
        )
    errors = [
        FieldErrorDetail(field=key, code="UNKNOWN_FIELD", message=f"Campo no permitido: {key}")
        for key in sorted(set(payload) - {"theme"})
    ]
    theme = payload.get("theme")
    if theme is None:
        errors.append(FieldErrorDetail(field="theme", code="REQUIRED", message="Campo obligatorio"))
    elif not isinstance(theme, str) or theme not in THEMES:
        errors.append(
            FieldErrorDetail(
                field="theme", code="INVALID_THEME", message="Debe ser light, dark o system"
            )
        )
    if errors:
        raise DomainValidationError(details=errors)
    return theme


class MyPreferencesView(APIView):
    """Preferencias de interfaz del usuario autenticado en Compras."""

    @extend_schema(
        summary="Preferencias propias en Compras",
        description="Sin preferencias guardadas devuelve el tema system y updatedAt null.",
        responses={200: PREFERENCES_ENVELOPE},
    )
    def get(self, request: Request) -> Response:
        preference = UserPreference.objects.filter(user_id=request.user.user_id).first()
        return success_response(
            data=_serialize(preference),
            message="Preferencias obtenidas exitosamente",
            headers=NO_STORE,
        )

    @extend_schema(
        summary="Guardar preferencias propias en Compras",
        request=inline_serializer(
            "UpdateUserPreferencesRequest",
            fields={"theme": serializers.ChoiceField(choices=THEMES)},
        ),
        responses={200: PREFERENCES_ENVELOPE},
    )
    def put(self, request: Request) -> Response:
        theme = _validate_theme(request.data)
        preference, _ = UserPreference.objects.update_or_create(
            user_id=request.user.user_id,
            defaults={"theme": theme, "updated_at": timezone.now()},
        )
        return success_response(
            data=_serialize(preference),
            message="Preferencias guardadas exitosamente",
            headers=NO_STORE,
        )
