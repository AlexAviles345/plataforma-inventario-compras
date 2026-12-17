import sys
import tempfile
from pathlib import Path

from django.test import SimpleTestCase

from apps.projections.consumers.membership import MembershipWatch
from run_consumer import supervise


class ConsumerRecoveryTests(SimpleTestCase):
    def test_only_sustained_loss_of_membership_requests_recovery(self):
        now = [0.0]
        watch = MembershipWatch(clock=lambda: now[0])
        now[0] = 59
        self.assertFalse(watch.needs_recovery(None))
        now[0] = 60
        self.assertTrue(watch.needs_recovery(None))
        self.assertFalse(watch.needs_recovery("new-member"))
        now[0] = 119
        self.assertFalse(watch.needs_recovery(None))
        # Un miembro sin mensajes o sin particiones sigue siendo un miembro válido.
        now[0] = 3600
        self.assertFalse(watch.needs_recovery("idle-member"))

    def test_supervisor_restarts_recovery_exit_and_propagates_other_errors(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            script = folder / "worker.py"
            script.write_text(
                "import sys\nfrom pathlib import Path\n"
                "p=Path(sys.argv[1])\n"
                "count=int(p.read_text()) if p.exists() else 0\n"
                "p.write_text(str(count+1))\n"
                "sys.exit(75 if count == 0 else 0)\n",
                encoding="utf-8",
            )
            counter = folder / "count"
            self.assertEqual(supervise([sys.executable, str(script), str(counter)], folder), 0)
            self.assertEqual(counter.read_text(), "2")
            script.write_text("raise SystemExit(9)\n", encoding="utf-8")
            self.assertEqual(supervise([sys.executable, str(script)], folder), 9)
