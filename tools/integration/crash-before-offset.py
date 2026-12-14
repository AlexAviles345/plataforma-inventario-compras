"""Fallo exclusivo de integración: termina después del commit SQL y antes del offset."""

import os
import sys

import confluent_kafka

Consumer = confluent_kafka.Consumer


class CrashBeforeOffsetConsumer(Consumer):
    def commit(self, *args, **kwargs):
        # El worker solicita este commit solo después de confirmar inbox/proyección.
        # _exit evita close/finally y cualquier commit implícito durante el cierre.
        os._exit(73)


confluent_kafka.Consumer = CrashBeforeOffsetConsumer
sys.path.insert(0, "/app")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "purchases_service.settings")

import django
from django.core.management import call_command

django.setup()
call_command("consume_projections", domain="product", max_messages=1)
