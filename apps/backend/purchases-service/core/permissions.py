import uuid
from typing import Any

from rest_framework.permissions import BasePermission
from rest_framework.request import Request

from apps.projections.models import UserProjection
from core.authentication import AuthenticatedActor
from core.exceptions import ForbiddenDomainError, ProjectionNotReadyError

PURCHASES_SYSTEM_CODE = "PURCHASES"
ALLOWED_PURCHASES_ROLES = frozenset({"ADMIN", "PURCHASES_AGENT"})


def _projected_purchases_role(assignments: Any) -> str | None:
    """Rol PURCHASES válido de la proyección local, o None si no tiene asignación."""
    if not isinstance(assignments, list):
        return None
    for entry in assignments:
        if (
            isinstance(entry, dict)
            and entry.get("system") == PURCHASES_SYSTEM_CODE
            and entry.get("role") in ALLOWED_PURCHASES_ROLES
        ):
            return str(entry["role"])
    return None


class PurchasesAccessPermission(BasePermission):
    """Verifica RBAC del token para PURCHASES y estado/asignación en user_projections.

    El rol del token no puede superar al proyectado: un token ADMIN emitido antes de
    bajar de rol al usuario deja de servir en cuanto llega el evento de Auth.
    """

    def has_permission(self, request: Request, view: Any) -> bool:
        actor = request.user
        if not isinstance(actor, AuthenticatedActor):
            return False

        if actor.system != PURCHASES_SYSTEM_CODE or actor.role not in ALLOWED_PURCHASES_ROLES:
            raise ForbiddenDomainError("El token fue emitido para otro sistema o rol no autorizado")

        projection = UserProjection.objects.filter(user_id=actor.user_id).first()
        if projection is None:
            raise ProjectionNotReadyError("La proyección local del usuario aún no está disponible")

        if not projection.active:
            raise ForbiddenDomainError("El usuario se encuentra inactivo")

        projected_role = _projected_purchases_role(projection.assignments)
        if projected_role is None:
            raise ForbiddenDomainError(
                "El usuario no tiene una asignación activa para el sistema de compras"
            )

        if actor.role == "ADMIN" and projected_role != "ADMIN":
            raise ForbiddenDomainError(
                "Tu rol en el sistema de compras cambió. Vuelve a iniciar sesión"
            )

        request.user_projection = projection  # type: ignore[attr-defined]
        return True


def ensure_order_ownership(actor: AuthenticatedActor, order_requester_id: uuid.UUID) -> None:
    if actor.role == "ADMIN":
        return
    if actor.role == "PURCHASES_AGENT" and actor.user_id == order_requester_id:
        return
    raise ForbiddenDomainError(
        "No cuenta con permisos para consultar o modificar órdenes de otro usuario"
    )
