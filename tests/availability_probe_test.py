import importlib.util
import io
import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("availability", Path(__file__).resolve().parents[1] / "scripts/check-availability.py")
availability = importlib.util.module_from_spec(spec)
spec.loader.exec_module(availability)


class Response(io.BytesIO):
    status = 200


class AvailabilityTests(unittest.TestCase):
    def test_valid_frontend_and_json(self):
        with patch.object(availability, "urlopen", side_effect=[
            Response(b'<title>AI Code Reviewer</title><div id="root"></div>'),
            Response(b'{"success":true}'),
        ]):
            self.assertEqual(availability.probe("https://example.test", "html")["result"], "ok")
            self.assertEqual(availability.probe("https://example.test", "json")["result"], "ok")

    def test_bad_response_does_not_leak_body(self):
        with patch.object(availability, "urlopen", return_value=Response(b'{"success":false,"private":"HIDDEN"}')):
            result = availability.probe("https://example.test", "json")
        self.assertEqual(result["result"], "unexpected_response")
        self.assertNotIn("HIDDEN", json.dumps(result))

    def test_exception_does_not_leak_details(self):
        with patch.object(availability, "urlopen", side_effect=RuntimeError("PRIVATE DATA")):
            result = availability.probe("https://example.test", "json")
        self.assertEqual(result["result"], "request_failed")
        self.assertNotIn("PRIVATE", json.dumps(result))

    def test_recovers_on_retry_and_keeps_running(self):
        check = Mock(side_effect=[{"result": "request_failed"}, {"result": "ok"}, {"result": "ok"}, {"result": "ok"}])
        pause, output = Mock(), Mock()
        self.assertEqual(availability.run(check, pause, output), 0)
        self.assertEqual(check.call_count, 4)
        pause.assert_called_once_with(5)

    def test_persistent_failure_exits_nonzero_but_checks_every_service(self):
        check = Mock(side_effect=[{"result": "request_failed"}, {"result": "request_failed"}, {"result": "ok"}, {"result": "ok"}])
        self.assertEqual(availability.run(check, Mock(), Mock()), 1)
        self.assertEqual(check.call_count, 4)


if __name__ == "__main__":
    unittest.main()
