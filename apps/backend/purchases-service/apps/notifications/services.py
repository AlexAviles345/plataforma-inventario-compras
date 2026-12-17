import uuid
from dataclasses import dataclass
from typing import Any

from django.db.models import Q
from django.utils import timezone

from apps.notifications.models import Notification, NotificationType
from apps.orders.models.choices import OrderStatus
from apps.orders.models.purchase_order import PurchaseOrder
from core.exceptions import DomainValidationError, FieldErrorDetail, ResourceNotFoundError

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
PURCHASES_ROLES = frozenset({"ADMIN", "PURCHASES_AGENT"})
ROLE_LABELS = {"ADMIN": "Administrador", "PURCHASES_AGENT": "Agente de compras"}


@dataclass(frozen=True, slots=True)
class NotificationPage:
    items: list[dict[str, Any]]
    next_cursor: uuid.UUID | None
    unread_count: int


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    return value.isoformat().replace("+00:00", "Z")


def serialize(notification: Notification) -> dict[str, Any]:
    return {
        "id": str(notification.id),
        "type": notification.type,
        "title": notification.title,
        "body": notification.body,
        "link": notification.link,
        "createdAt": _iso(notification.created_at),
        "readAt": _iso(notification.read_at),
    }


def unread_count(user_id: uuid.UUID) -> int:
    return Notification.objects.filter(user_id=user_id, read_at__isnull=True).count()


def list_notifications(
    user_id: uuid.UUID, cursor: uuid.UUID | None, limit: int
) -> NotificationPage:
    """Avisos propios del más reciente al más antiguo, desde el cursor recibido.

    Se pagina por cursor y no por número de página: si llegan avisos nuevos mientras
    se desplaza la lista, la carga progresiva no repite ni salta ninguno.
    """
    query = Notification.objects.filter(user_id=user_id)
    if cursor is not None:
        anchor = query.filter(id=cursor).values("created_at", "id").first()
        if anchor is None:
            raise DomainValidationError(
                details=[
                    FieldErrorDetail(
                        field="cursor",
                        code="INVALID_CURSOR",
                        message="El cursor no corresponde a un aviso tuyo",
                    )
                ]
            )
        query = query.filter(
            Q(created_at__lt=anchor["created_at"])
            | Q(created_at=anchor["created_at"], id__lt=anchor["id"])
        )
    rows = list(query.order_by("-created_at", "-id")[: limit + 1])
    items = rows[:limit]
    return NotificationPage(
        items=[serialize(row) for row in items],
        next_cursor=items[-1].id if len(rows) > limit else None,
        unread_count=unread_count(user_id),
    )


def mark_read(user_id: uuid.UUID, notification_id: uuid.UUID) -> int:
    notification = Notification.objects.filter(user_id=user_id, id=notification_id).first()
    if notification is None:
        raise ResourceNotFoundError("Aviso no encontrado")
    if notification.read_at is None:
        Notification.objects.filter(pk=notification.pk, read_at__isnull=True).update(
            read_at=timezone.now()
        )
    return unread_count(user_id)


def mark_all_read(user_id: uuid.UUID) -> None:
    Notification.objects.filter(user_id=user_id, read_at__isnull=True).update(
        read_at=timezone.now()
    )


def summary(user_id: uuid.UUID) -> dict[str, Any]:
    """Lo que envía el flujo SSE: no leídos y el aviso más reciente."""
    latest = Notification.objects.filter(user_id=user_id).order_by("-created_at", "-id").first()
    return {
        "unreadCount": unread_count(user_id),
        "latest": serialize(latest) if latest is not None else None,
    }


def notify_product_deactivated(product_id: uuid.UUID, sku: str, name: str) -> None:
    """Avisa a quien tiene un borrador con el producto que Inventario desactivó.

    Un borrador con un producto inactivo ya no puede enviarse; el aviso lleva a la
    orden para quitarlo. Corre en la transacción que aplica la proyección.
    """
    orders = (
        PurchaseOrder.objects.filter(status=OrderStatus.DRAFT, lines__product_id=product_id)
        .values("id", "requester_id", "supplier_name")
        .distinct()
    )
    Notification.objects.bulk_create(
        [
            Notification(
                user_id=order["requester_id"],
                type=NotificationType.PRODUCT_DEACTIVATED,
                title="Producto desactivado en un borrador",
                body=(
                    f"{name} ({sku}) se desactivó en Inventario. Quítalo de tu borrador "
                    f"para {order['supplier_name']} antes de enviarlo."
                )[:500],
                link=f"/ordenes/{order['id']}",
            )
            for order in orders
        ]
    )


def purchases_role(assignments: Any) -> str | None:
    if not isinstance(assignments, list):
        return None
    for entry in assignments:
        if (
            isinstance(entry, dict)
            and entry.get("system") == "PURCHASES"
            and entry.get("role") in PURCHASES_ROLES
        ):
            return str(entry["role"])
    return None


def notify_access_changed(user_id: uuid.UUID, role: str) -> None:
    Notification.objects.create(
        user_id=user_id,
        type=NotificationType.ACCESS_CHANGED,
        title="Tus accesos cambiaron",
        body=(
            f"Ahora tienes el rol {ROLE_LABELS.get(role, role)} en Compras. "
            "Si tu sesión se cerró, vuelve a iniciarla."
        ),
    )
