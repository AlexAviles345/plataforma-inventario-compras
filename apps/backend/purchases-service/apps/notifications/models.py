import uuid
from typing import ClassVar

from django.db import models
from django.utils import timezone


class NotificationType(models.TextChoices):
    PRODUCT_DEACTIVATED = "PRODUCT_DEACTIVATED", "Producto desactivado"
    ACCESS_CHANGED = "ACCESS_CHANGED", "Acceso cambiado"


class Notification(models.Model):
    """Aviso de la aplicación de Compras para un usuario.

    Son propios de este sistema: la consola e Inventario guardan los suyos en sus
    bases. El id también es el cursor de la carga progresiva.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField()
    type = models.CharField(max_length=40)
    title = models.CharField(max_length=200)
    body = models.CharField(max_length=500)
    link = models.CharField(max_length=300, null=True, blank=True)  # noqa: DJ001
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notifications"
        indexes: ClassVar[list[models.Index]] = [
            models.Index(
                fields=["user_id", "created_at", "id"], name="ix_notifications_user_created"
            ),
        ]

    def __str__(self) -> str:
        return f"Notification({self.id}, {self.type})"
