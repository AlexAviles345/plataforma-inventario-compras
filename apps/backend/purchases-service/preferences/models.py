from typing import ClassVar

from django.db import models
from django.db.models import CheckConstraint, Q
from django.utils import timezone


class Theme(models.TextChoices):
    LIGHT = "light", "Claro"
    DARK = "dark", "Oscuro"
    SYSTEM = "system", "Según el sistema"


class UserPreference(models.Model):
    """Preferencias de interfaz de cada usuario en la aplicación de Compras.

    Son propias de este sistema: Inventario y la consola guardan las suyas por separado.
    Sin fila, la API responde los valores predeterminados.
    """

    user_id = models.UUIDField(primary_key=True)
    theme = models.CharField(max_length=16, choices=Theme.choices, default=Theme.SYSTEM)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "user_preferences"
        constraints: ClassVar[list[models.BaseConstraint]] = [
            CheckConstraint(
                condition=Q(theme__in=[Theme.LIGHT, Theme.DARK, Theme.SYSTEM]),
                name="ck_user_preferences_theme",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user_id}: {self.theme}"
