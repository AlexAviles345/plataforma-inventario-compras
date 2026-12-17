from typing import ClassVar

from django.db import models
from django.db.models import CheckConstraint, Index, Q
from django.utils import timezone


class UserProjection(models.Model):
    user_id = models.UUIDField(primary_key=True, editable=False)
    email = models.CharField(max_length=254)
    given_names = models.CharField(max_length=100)
    first_surname = models.CharField(max_length=100)
    # Cadena vacía cuando la persona no tiene segundo apellido.
    second_surname = models.CharField(max_length=100, blank=True, default="")
    active = models.BooleanField()
    assignments = models.JSONField()
    entity_version = models.BigIntegerField()
    source_event_id = models.UUIDField()
    source_event_at = models.DateTimeField()
    projected_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "user_projections"
        indexes: ClassVar[list[Index]] = [
            Index(fields=["email"], name="idx_user_proj_email"),
        ]
        constraints: ClassVar[list[models.BaseConstraint]] = [
            CheckConstraint(
                condition=Q(entity_version__gte=1),
                name="chk_user_proj_version_gte_one",
            ),
            CheckConstraint(
                condition=~Q(email=""),
                name="chk_user_proj_email_nonempty",
            ),
            CheckConstraint(
                condition=~Q(given_names="") & ~Q(first_surname=""),
                name="chk_user_proj_names_nonempty",
            ),
        ]

    def __str__(self) -> str:
        return f"UserProjection({self.user_id}, email={self.email}, v={self.entity_version})"

    @property
    def full_name(self) -> str:
        """Nombre(s) y apellidos separados por un espacio, como lo muestra Auth."""
        parts = (self.given_names, self.first_surname, self.second_surname)
        return " ".join(part for part in parts if part)
