import uuid
from collections.abc import Callable
from contextvars import ContextVar
from dataclasses import dataclass

from django.http import HttpRequest, HttpResponse

_request_id_ctx: ContextVar[uuid.UUID | None] = ContextVar("request_id", default=None)
_actor_id_ctx: ContextVar[uuid.UUID | None] = ContextVar("actor_id", default=None)
_actor_role_ctx: ContextVar[str | None] = ContextVar("actor_role", default=None)

REQUEST_ID_HEADER = "X-Request-Id"
META_REQUEST_ID_KEY = "HTTP_X_REQUEST_ID"
CLIENT_IP_HEADER = "X-Client-Ip"


@dataclass(frozen=True, slots=True)
class ClientInfo:
    """Origen de una petición HTTP. El gateway envía la IP real en X-Client-Ip."""

    ip: str | None
    user_agent: str | None


def _client_info(request: HttpRequest) -> ClientInfo:
    raw_ip = request.headers.get(CLIENT_IP_HEADER) or request.META.get("REMOTE_ADDR") or ""
    ip = raw_ip.strip().removeprefix("::ffff:")[:45] or None
    user_agent = (request.headers.get("User-Agent") or "")[:500] or None
    return ClientInfo(ip=ip, user_agent=user_agent)


_client_ctx: ContextVar[ClientInfo | None] = ContextVar("client", default=None)


def parse_or_generate_request_id(raw_value: str | None) -> uuid.UUID:
    if raw_value:
        candidate = raw_value.strip()
        try:
            return uuid.UUID(candidate)
        except ValueError, AttributeError, TypeError:
            pass
    return uuid.uuid4()


def get_current_request_id() -> uuid.UUID:
    current = _request_id_ctx.get()
    if current is not None:
        return current
    generated = uuid.uuid4()
    _request_id_ctx.set(generated)
    return generated


def set_current_request_id(request_id: uuid.UUID | None) -> None:
    _request_id_ctx.set(request_id)


def get_current_actor_id() -> uuid.UUID | None:
    return _actor_id_ctx.get()


def set_current_actor_id(actor_id: uuid.UUID | None) -> None:
    _actor_id_ctx.set(actor_id)


def get_current_actor_role() -> str | None:
    return _actor_role_ctx.get()


def set_current_actor_role(role: str | None) -> None:
    _actor_role_ctx.set(role)


def get_current_client() -> ClientInfo | None:
    """Datos del cliente HTTP; None fuera de una petición (consumidores, comandos)."""
    return _client_ctx.get()


class RequestContextMiddleware:
    """Propaga o genera X-Request-Id por petición y limpia el contexto al finalizar."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        raw_header = request.headers.get(REQUEST_ID_HEADER) or request.META.get(META_REQUEST_ID_KEY)
        request_id = parse_or_generate_request_id(raw_header)
        request.request_id = request_id  # type: ignore[attr-defined]

        req_token = _request_id_ctx.set(request_id)
        actor_token = _actor_id_ctx.set(None)
        role_token = _actor_role_ctx.set(None)
        client_token = _client_ctx.set(_client_info(request))
        try:
            response = self.get_response(request)
            response[REQUEST_ID_HEADER] = str(request_id)
            return response
        finally:
            _client_ctx.reset(client_token)
            _actor_role_ctx.reset(role_token)
            _actor_id_ctx.reset(actor_token)
            _request_id_ctx.reset(req_token)
