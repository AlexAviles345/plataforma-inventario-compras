from typing import ClassVar

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("projections", "0001_initial"),
    ]

    operations: ClassVar[list[migrations.operations.base.Operation]] = [
        migrations.CreateModel(
            name="DlqIncident",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("consumer_group", models.CharField(max_length=128)),
                ("original_topic", models.CharField(max_length=255)),
                ("partition_number", models.IntegerField()),
                ("offset_value", models.BigIntegerField()),
                ("dlq_topic", models.CharField(max_length=255)),
                ("error_type", models.CharField(max_length=200)),
                ("error_message", models.CharField(max_length=500)),
                ("attempt_count", models.IntegerField()),
                ("failed_at", models.DateTimeField()),
                ("resolved_at", models.DateTimeField(blank=True, db_index=True, null=True)),
                ("resolution_note", models.CharField(blank=True, default="", max_length=500)),
            ],
            options={
                "db_table": "dlq_incidents",
                "ordering": ["failed_at", "id"],
                "constraints": [
                    models.UniqueConstraint(
                        fields=(
                            "consumer_group",
                            "original_topic",
                            "partition_number",
                            "offset_value",
                        ),
                        name="uq_dlq_incident_position",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(("attempt_count__gte", 1)),
                        name="chk_dlq_incident_attempts",
                    ),
                ],
            },
        ),
    ]
