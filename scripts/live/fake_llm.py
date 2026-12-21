#!/usr/bin/env python3
"""Fake OpenAI-compatible LLM for live checks (started by `up.sh --fake-llm`).

Every non-streamed completion returns the same two detected items, so Capture > Review >
Summary > Success can be walked (a single-item analysis, such as the item page's Fill empty fields
from photos, gets one flat item with every field filled). Every streamed completion (Chat) returns one canned reply.
It cannot call tools, so chat approvals stay untestable with it.
"""

import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DETECTIONS = {
    "items": [
        {
            "name": "Cordless Screwdriver Bosch IXO",
            "quantity": 1,
            "description": "Blue and green cordless screwdriver with charging cable",
            "manufacturer": "Bosch",
            "modelNumber": "IXO 6",
            "tagIds": [],
        },
        {
            "name": "Measuring Tape Stanley 5m",
            "quantity": 2,
            "description": "Yellow 5 metre measuring tape",
            "manufacturer": "Stanley",
            "tagIds": [],
        },
    ]
}
# One item's photos analysed on its own (the item page's "Fill empty fields from photos"): a single flat item.
ANALYSIS = {
    "name": "Cordless Screwdriver Bosch IXO",
    "description": "Blue and green cordless screwdriver with charging cable",
    "manufacturer": "Bosch",
    "modelNumber": "IXO 6",
    "serialNumber": "SN-4711",
    "purchasePrice": 39.9,
    "purchaseFrom": "Hardware store",
    "notes": "Charger and two bits in the case",
    "tagIds": [],
    "suggestedTags": ["Power Tools", "Garage Stuff"],
}
CHAT_REPLY = "I am a fake model used for a live check. You have a few locations: Garage, Kitchen and Office."


class Handler(BaseHTTPRequestHandler):
    def _json(self, payload: dict) -> None:
        out = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def do_POST(self) -> None:  # noqa: N802
        n = int(self.headers.get("content-length", 0))
        body = json.loads(self.rfile.read(n) or b"{}")
        model = body.get("model", "gpt-5-mini")
        now = int(time.time())
        if body.get("stream"):
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            chunk = {"id": "x", "object": "chat.completion.chunk", "created": now, "model": model}
            for choice in (
                {"index": 0, "delta": {"role": "assistant", "content": CHAT_REPLY}, "finish_reason": None},
                {"index": 0, "delta": {}, "finish_reason": "stop"},
            ):
                self.wfile.write(f"data: {json.dumps({**chunk, 'choices': [choice]})}\n\n".encode())
            self.wfile.write(b"data: [DONE]\n\n")
            return
        analysis = any("Analyze all images" in str(m.get("content")) for m in body.get("messages", []))
        self._json(
            {
                "id": "x",
                "object": "chat.completion",
                "created": now,
                "model": model,
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": json.dumps(ANALYSIS if analysis else DETECTIONS)},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 10, "completion_tokens": 10, "total_tokens": 20},
            }
        )

    def do_GET(self) -> None:  # noqa: N802
        self._json({"data": [{"id": "gpt-5-mini", "object": "model"}]})

    def log_message(self, format: str, *args: object) -> None:
        sys.stderr.write(f"{self.command} {self.path}\n")


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
