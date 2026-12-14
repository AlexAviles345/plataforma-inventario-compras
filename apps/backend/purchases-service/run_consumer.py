"""Supervisa un consumidor y renueva el proceso cuando pierde su grupo Kafka."""

import signal
import subprocess
import sys
import time
from pathlib import Path

RECOVER_CONSUMER = 75


def supervise(command: list[str], cwd: Path) -> int:
    stopping = False
    child: subprocess.Popen[bytes] | None = None

    def stop(_signum, _frame):
        nonlocal stopping
        stopping = True
        if child is not None and child.poll() is None:
            try:
                child.terminate()
            except ProcessLookupError:
                pass

    previous = {sig: signal.signal(sig, stop) for sig in (signal.SIGINT, signal.SIGTERM)}
    try:
        while not stopping:
            child = subprocess.Popen(command, cwd=cwd)
            code = child.wait()
            if stopping:
                return 0
            if code != RECOVER_CONSUMER:
                return code
            print("Recreando el proceso consumidor tras perder la membresía Kafka.", flush=True)
            time.sleep(1)
        return 0
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)


if __name__ == "__main__":
    directory = Path(__file__).resolve().parent
    raise SystemExit(
        supervise(
            [
                sys.executable,
                "-u",
                str(directory / "manage.py"),
                "consume_projections",
                *sys.argv[1:],
            ],
            directory,
        )
    )
