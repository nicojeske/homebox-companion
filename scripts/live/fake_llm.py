#!/usr/bin/env python3
"""Fake OpenAI-compatible LLM for live checks (started by `up.sh --fake-llm`).

Every non-streamed completion returns the same two detected items, so Capture > Review >
Summary > Success can be walked (a single-item analysis, such as the item page's Fill empty fields
from photos, gets one flat item with every field filled). A streamed completion (Chat) returns one canned
reply, except when the last user message matches a scripted pattern, which it answers with tool calls so
chat approvals can be walked:
  "lent (the) <item> to <name> [until <date>]"
      -> search_items(<item>), then lend_item(first hit's id, borrower, due_back)
  "threw (the) <item> away"
      -> search_items(<item>), then mark_gone(first hit's id, "Thrown away")
`until` takes an ISO date, otherwise it is passed through as typed (the tool rejects a bad one).
After the write tool's result (or an approval decision) the canned reply comes back.

Every request's messages go to stderr (`.live-env/fake-llm.log`) as one `PROMPT {json}` line,
images as "<image>", so a check can grep what the app told the AI (a note, a rule, a flag).
"""

import json
import re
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
# One item's photos analysed on its own (the item page's "Suggest from photos"): a single flat item.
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
LENT = re.compile(r"\blent (?:the )?(?P<item>.+?) to (?P<who>\w+)(?: until (?P<due>[\w-]+))?\W*$", re.I)
THREW = re.compile(r"\bthrew (?:the )?(?P<item>.+?) away\W*$", re.I)


def _log_prompt(messages: list[dict]) -> None:
    """One PROMPT line per request: each message's role and text, images left out."""
    parts = []
    for m in messages:
        content = m.get("content")
        if isinstance(content, list):
            content = " ".join(c.get("text", "") if c.get("type") == "text" else "<image>" for c in content)
        parts.append({"role": m.get("role"), "content": content})
    sys.stderr.write(f"PROMPT {json.dumps(parts, ensure_ascii=False)}\n")
    sys.stderr.flush()


def _text(message: dict) -> str:
    content = message.get("content")
    return content if isinstance(content, str) else json.dumps(content)


def scripted_call(messages: list[dict]) -> tuple[str, dict] | None:
    """The (tool name, arguments) the fake should call for this conversation, or None for the canned reply."""
    last_user = max((i for i, m in enumerate(messages) if m.get("role") == "user"), default=None)
    if last_user is None:
        return None
    ask = _text(messages[last_user]).strip()
    after = messages[last_user + 1 :]
    lent = LENT.search(ask)
    threw = THREW.search(ask)
    if lent:
        item, final = lent["item"], "lend_item"
    elif threw:
        item, final = threw["item"], "mark_gone"
    else:
        return None
    if not after:
        return "search_items", {"query": item}
    called = [tc["function"]["name"] for m in after for tc in m.get("tool_calls") or []]
    if called != ["search_items"] or after[-1].get("role") != "tool":
        return None  # the write was already proposed and answered
    found = re.search(r'"id":\s*"([^"]+)"', _text(after[-1]))
    if not found:
        return None
    args: dict = {"item_id": found[1]}
    if final == "mark_gone":
        return final, {**args, "reason": "Thrown away"}
    if lent:
        args["borrower"] = lent["who"]
        if lent["due"]:
            args["due_back"] = lent["due"]
    return final, args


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
        _log_prompt(body.get("messages", []))
        if body.get("stream"):
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            chunk = {"id": "x", "object": "chat.completion.chunk", "created": now, "model": model}
            call = scripted_call(body.get("messages", []))
            if call:
                name, args = call
                tool_call = {
                    "index": 0,
                    "id": f"call_{name}",
                    "type": "function",
                    "function": {"name": name, "arguments": json.dumps(args)},
                }
                choices = (
                    {"index": 0, "delta": {"role": "assistant", "tool_calls": [tool_call]}, "finish_reason": None},
                    {"index": 0, "delta": {}, "finish_reason": "tool_calls"},
                )
            else:
                choices = (
                    {"index": 0, "delta": {"role": "assistant", "content": CHAT_REPLY}, "finish_reason": None},
                    {"index": 0, "delta": {}, "finish_reason": "stop"},
                )
            for choice in choices:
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
