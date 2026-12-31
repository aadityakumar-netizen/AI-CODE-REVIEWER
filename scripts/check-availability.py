"""Read-only production probes: no sign-in, review, credentials, or AI calls."""
import json
import sys
import time
from urllib.request import Request, urlopen

FRONTEND = "https://ai-code-reviewer-beta-five.vercel.app/"
API = "https://ai-code-reviewer-api-three.vercel.app/api"
PROBES = (
    ("frontend", FRONTEND, "html"),
    ("api_liveness", API + "/health", "json"),
    ("database_readiness", API + "/ready", "json"),
)


def probe(url, kind):
    start = time.monotonic()
    try:
        req = Request(url, headers={"User-Agent": "AI-Code-Reviewer-Availability/1.0"})
        with urlopen(req, timeout=12) as response:
            status = response.status
            body = response.read(262145)
            valid = False
            if status == 200 and len(body) <= 262144:
                if kind == "html":
                    valid = b'AI Code Reviewer' in body and b'id="root"' in body
                else:
                    data = json.loads(body)
                    valid = isinstance(data, dict) and data.get("success") is True
        result = "ok" if valid else "unexpected_response"
    except Exception as exc:
        # Never print raw exception strings, headers or response bodies.
        code = getattr(exc, "code", None)
        status = code if isinstance(code, int) else None
        result = "request_failed"
    return {"status": status, "result": result, "durationMs": round((time.monotonic() - start) * 1000)}


def run(check=probe, pause=time.sleep, output=print):
    failed = []
    for label, url, kind in PROBES:
        for attempt in (1, 2):
            result = check(url, kind)
            output(json.dumps({"probe": label, "attempt": attempt, **result}))
            if result["result"] == "ok":
                break
            if attempt == 1:
                pause(5)
        else:
            failed.append(label)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run())
