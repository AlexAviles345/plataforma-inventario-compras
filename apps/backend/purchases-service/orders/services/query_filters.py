import re
from datetime import datetime
from typing import Any

from django.utils.dateparse import parse_datetime
from django.utils.timezone import is_aware

from core.exceptions import DomainValidationError, FieldErrorDetail


def validate_query(params: Any, allowed: set[str]) -> None:
    for key in params:
        if key not in allowed:
            invalid_query(key, "UNKNOWN_QUERY_PARAMETER", "Parámetro no permitido")
        if hasattr(params, "getlist") and len(params.getlist(key)) != 1:
            invalid_query(key, "DUPLICATE_QUERY_PARAMETER", "El parámetro no puede repetirse")


def invalid_query(field: str, code: str, message: str) -> None:
    raise DomainValidationError(
        "Los parámetros de consulta son inválidos",
        details=[FieldErrorDetail(field=field, code=code, message=message)],
    )


def search_text(params: Any) -> str:
    value = str(params.get("search", ""))
    if len(value) > 200:
        invalid_query("search", "SEARCH_TOO_LONG", "Máximo 200 caracteres")
    return re.sub(r"[\x00-\x1f\x7f]", " ", value).strip()


def instant(params: Any, field: str) -> datetime | None:
    raw = params.get(field)
    if raw is None:
        return None
    try:
        value = parse_datetime(str(raw))
    except ValueError:
        value = None
    if value is None or not is_aware(value):
        invalid_query(field, "INVALID_DATETIME", "Debe ser un instante ISO 8601 con zona horaria")
    return value
