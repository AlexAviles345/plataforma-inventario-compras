from typing import ClassVar

from django.db import migrations, models
from django.db.models import Q


def split_display_name(apps, schema_editor):
    """Reparte el nombre visible: la primera palabra a nombre(s) y el resto a primer apellido.

    El siguiente evento de cada usuario sustituye estos valores con los datos de Auth.
    """
    user_projection = apps.get_model("projections", "UserProjection")
    for projection in user_projection.objects.all().only("user_id", "display_name"):
        given_names, _, surnames = projection.display_name.strip().partition(" ")
        projection.given_names = given_names[:100] or "Sin nombre"
        projection.first_surname = surnames.strip()[:100] or "Sin apellido"
        projection.save(update_fields=["given_names", "first_surname"])


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("projections", "0002_dlq_incidents"),
    ]

    operations: ClassVar[list[migrations.operations.base.Operation]] = [
        migrations.AddField(
            model_name="userprojection",
            name="given_names",
            field=models.CharField(max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="userprojection",
            name="first_surname",
            field=models.CharField(max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="userprojection",
            name="second_surname",
            field=models.CharField(blank=True, default="", max_length=100),
        ),
        migrations.RunPython(split_display_name, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="userprojection",
            name="given_names",
            field=models.CharField(max_length=100),
        ),
        migrations.AlterField(
            model_name="userprojection",
            name="first_surname",
            field=models.CharField(max_length=100),
        ),
        migrations.RemoveConstraint(
            model_name="userprojection",
            name="chk_user_proj_name_nonempty",
        ),
        migrations.RemoveField(
            model_name="userprojection",
            name="display_name",
        ),
        migrations.AddConstraint(
            model_name="userprojection",
            constraint=models.CheckConstraint(
                condition=~Q(given_names="") & ~Q(first_surname=""),
                name="chk_user_proj_names_nonempty",
            ),
        ),
    ]
