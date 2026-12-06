import time
from collections.abc import Callable


class MembershipWatch:
    """Detecta pérdida sostenida de membresía, incluso con poll() aún activo."""

    def __init__(self, timeout: float = 60.0, clock: Callable[[], float] = time.monotonic) -> None:
        self.timeout = timeout
        self.clock = clock
        self.last_member_at = clock()

    def needs_recovery(self, member_id: str | None) -> bool:
        now = self.clock()
        if member_id:
            self.last_member_at = now
            return False
        return now - self.last_member_at >= self.timeout
