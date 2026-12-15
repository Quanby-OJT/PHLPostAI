"""Stand-ins for the end-to-end run tests: a fake RAG service and a fake OpenAI-compatible provider.

FakeRag mimics POST /internal/chat and /internal/retrieve of the patched PHLPost service (evalTrace included),
checks the bearer JWT, and answers from the chunk snapshot with word-overlap retrieval. It never calls a model.
FakeOpenAI mimics /v1/embeddings and /v1/chat/completions so the REAL patched RAG service can run offline.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SECRET = "test-secret-test-secret"


def _verify(token: str, secret: str) -> bool:
    import base64
    try:
        h, b, s = token.split(".")
        want = base64.urlsafe_b64encode(hmac.new(secret.encode(), f"{h}.{b}".encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
        claims = json.loads(base64.urlsafe_b64decode(b + "=" * (-len(b) % 4)))
        return hmac.compare_digest(want, s) and "exp" in claims and "sub" in claims
    except Exception:
        return False


def words(text: str) -> set[str]:
    return set(re.findall(r"\w+", text.lower()))


class FakeRag:
    def __init__(self, chunks: list[dict], *, embedding_model="text-embedding-3-large", translate=True, profile="baseline",
                 cache=False, rerank=False, model="gpt-4o-mini", top_k=5, fail_ids=(), translate_to=None):
        self.chunks = [c for c in chunks]
        self.cfg = dict(embedding_model=embedding_model, translate=translate, profile=profile, cache=cache,
                        rerank=rerank, model=model, top_k=top_k)
        self.fail_ids, self.translate_to = set(fail_ids), translate_to or {}
        self.requests: list[tuple[str, dict]] = []
        self.server = None

    def retrieve(self, query: str):
        qw = words(query)
        scored = sorted(self.chunks, key=lambda c: (-len(qw & words(c["text"])), c["key"]))
        return scored[: self.cfg["top_k"]]

    def start(self) -> str:
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["content-length"])))
                tok = self.headers.get("authorization", "").removeprefix("Bearer ")
                if not _verify(tok, SECRET):
                    return self._send(401, {"detail": "Invalid service token"})
                outer.requests.append((self.path, body))
                if body["query"] in outer.fail_ids:
                    return self._send(502, {"detail": "provider down"})
                cfg = outer.cfg
                if self.path == "/internal/retrieve":
                    got = outer.retrieve(body["query"])
                    return self._send(200, {"chunks": [{"id": f"db-{c['key']}", "contentHash": c["id"], "content": c["text"],
                                                       "score": 0.5} for c in got],
                                            "evalTrace": {"embeddingModel": cfg["embedding_model"], "translatesQuery": False,
                                                          "retrievalTopK": cfg["top_k"]}})
                translated = cfg["translate"] and body.get("language", "en") != "en"
                rq = outer.translate_to.get(body["query"], "translated: " + body["query"]) if translated else body["query"]
                if body.get("replyRules") == "postal-id":  # app/reply_language.py with_retrieval_hint
                    rq = f"{rq} (Postal ID application requirements)"
                got = outer.retrieve(rq)
                answer = (got[0]["text"].split(".")[0] + ". [1]") if got else "I don't know."
                return self._send(200, {
                    "answer": answer, "citations": [{"chunkId": f"db-{got[0]['key']}"}] if got else [],
                    "retrievedChunks": [{"id": f"db-{c['key']}", "content": c["text"], "similarity": 0.5} for c in got],
                    "confidence": 0.5, "retrievalScore": 0.5, "model": cfg["model"], "provider": "openai",
                    "tokenUsage": {"promptTokens": 300, "completionTokens": 30, "totalTokens": 330},
                    "isIDontKnow": not got, "degraded": False,
                    "evalTrace": {"embeddingModel": cfg["embedding_model"], "translateQuery": cfg["translate"],
                                  "translationApplied": translated, "retrievalQuery": rq,
                                  "translationUsage": {"promptTokens": 60, "completionTokens": 12, "totalTokens": 72} if translated else None,
                                  "translationModel": cfg["model"] if translated else None,
                                  "ragProfile": cfg["profile"], "ragMode": "linear", "retrievalTopK": cfg["top_k"],
                                  "cacheEnabled": cfg["cache"], "rerankEnabled": cfg["rerank"]}})

            def _send(self, code, obj):
                data = json.dumps(obj).encode()
                self.send_response(code)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return f"http://127.0.0.1:{self.server.server_address[1]}"

    def stop(self):
        if self.server:
            self.server.shutdown()
            self.server.server_close()


# ---------------------------------------------------------------- fake OpenAI-compatible provider

def hash_embedding(text: str, dims: int = 1536) -> list[float]:
    """Bag-of-words hashing: texts that share words get similar unit vectors."""
    v = [0.0] * dims
    for w in re.findall(r"\w+", text.lower()):
        h = int(hashlib.sha256(w.encode()).hexdigest(), 16)
        v[h % dims] += 1.0
    norm = sum(x * x for x in v) ** 0.5 or 1.0
    return [x / norm for x in v]


class FakeOpenAI:
    """Embeds by hashing; chat: translation returns the text unchanged with a prefix stripped, answers quote
    the first context block, and the classifier/verifier calls are not expected (baseline profile)."""

    def __init__(self):
        self.calls: list[dict] = []
        self.server = None

    def start(self) -> str:
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["content-length"])))
                outer.calls.append({"path": self.path, "body": body})
                if self.path.endswith("/embeddings"):
                    inputs = body["input"] if isinstance(body["input"], list) else [body["input"]]
                    data = [{"object": "embedding", "index": i, "embedding": hash_embedding(t, body.get("dimensions", 1536))}
                            for i, t in enumerate(inputs)]
                    return self._send({"object": "list", "data": data, "model": body["model"],
                                       "usage": {"prompt_tokens": 5 * len(inputs), "total_tokens": 5 * len(inputs)}})
                msgs = body["messages"]
                system = msgs[0]["content"]
                user = msgs[-1]["content"]
                if system.startswith("Translate the PHLPost customer question"):
                    text, usage = "translated " + user, (40, 8)
                else:
                    m = re.search(r"\[1\]\n(.+?)(?:\n\n|\n*Question:)", user, re.S)
                    text = (m.group(1).split(".")[0] + ". [1]") if m else "I don't know."
                    usage = (300, 30)
                return self._send({"id": "x", "object": "chat.completion", "model": body["model"], "created": 0,
                                   "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": text}}],
                                   "usage": {"prompt_tokens": usage[0], "completion_tokens": usage[1], "total_tokens": sum(usage)}})

            def _send(self, obj):
                data = json.dumps(obj).encode()
                self.send_response(200)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return f"http://127.0.0.1:{self.server.server_address[1]}/v1"

    def stop(self):
        if self.server:
            self.server.shutdown()
            self.server.server_close()
