"""/api/advise with the model calls stubbed: who may ask, and no invented answers."""
import io
import json
import urllib.error

import pytest

from app import ai

GOOD = {"evidence": ["on time 92%"], "risks": [], "reason": "Best record.", "choice": "A", "confidence": "medium"}


def login(client, name):
    r = client.post("/api/login", json={"username": name, "password": "demo1234"})
    return {"Authorization": "Bearer " + r.json()["token"]}


def ask(client, headers, topic="supplier", facts=None, options=("A", "B")):
    return client.post("/api/advise", headers=headers,
                       json={"topic": topic, "facts": facts or {"x": 1}, "options": list(options)})


@pytest.fixture
def reply(monkeypatch):
    """Set what the fake Ollama says; returns the list of request bodies it received."""
    said, sent = {"content": json.dumps(GOOD)}, []

    def fake(request, timeout):
        sent.append(json.loads(request.data))
        return io.BytesIO(json.dumps({"message": {"content": said["content"]}}).encode())

    monkeypatch.setattr(ai.opener, "open", fake)
    return said, sent


def test_advise(client, reply):
    said, sent = reply
    builder, plant = login(client, "builder"), login(client, "plant")
    assert ask(client, {}).status_code == 401
    for topic in ai.PLANT_ONLY:
        assert ask(client, builder, topic).status_code == 403
        assert ask(client, plant, topic).status_code == 200
    assert not ask(client, builder, "weather").is_success
    assert ask(client, builder, facts={"x": "y" * 9000}).status_code == 413
    assert ask(client, builder, options=["A"]).status_code == 422

    sent.clear()
    r = ask(client, builder)
    assert r.status_code == 200 and r.json() == GOOD | {"model": ai.MODEL}
    assert sent[0]["format"]["properties"]["choice"]["enum"] == ["A", "B"] and sent[0]["stream"] is False

    for bad in ("not json", json.dumps(GOOD | {"choice": "C"}), json.dumps({"choice": "A"}), None):
        said["content"] = bad
        assert ask(client, builder).status_code == 503, bad


def test_unreachable(client, monkeypatch):
    monkeypatch.setattr(ai, "OLLAMA_URL", "http://127.0.0.1:1")
    r = ask(client, login(client, "builder"))
    assert r.status_code == 503 and "unavailable" in r.json()["detail"]


def test_a_figure_that_was_not_sent_is_rejected():
    facts = '{"cost": 193620, "pass": 97}'
    assert ai.quotes_only_known_figures("Costs Rs 1,93,620 and passes 97%", facts)
    assert not ai.quotes_only_known_figures("Costs Rs 1,936,200", facts)


def test_gemini(client, monkeypatch):
    sent, outcome = [], {}

    def fake(request, timeout):
        sent.append(request)
        if "error" in outcome:
            raise urllib.error.HTTPError(request.full_url, outcome["error"], "secret-key was refused", {}, io.BytesIO(b"secret-key"))
        return io.BytesIO(json.dumps(outcome["reply"]).encode())

    monkeypatch.setattr(ai, "GEMINI_KEY", "secret-key")
    monkeypatch.setattr(ai, "MODEL", "gemini-test")
    monkeypatch.setattr(ai.web, "open", fake)
    monkeypatch.setattr(ai.opener, "open", lambda *a, **k: pytest.fail("Ollama was called"))
    builder = login(client, "builder")
    text = json.dumps(GOOD)
    outcome["reply"] = {"steps": [{"type": "thought", "signature": "x"}, {"type": "model_output", "content": [
        {"type": "text", "text": text[:20]}, {"type": "text", "text": text[20:]}]}]}
    r = ask(client, builder)
    assert r.status_code == 200 and r.json() == GOOD | {"model": "gemini-test"}
    body = json.loads(sent[0].data)
    assert sent[0].get_header("X-goog-api-key") == "secret-key" and "secret-key" not in sent[0].full_url
    assert body["store"] is False and body["response_format"]["schema"]["properties"]["choice"]["enum"] == ["A", "B"]

    for bad in ({}, {"steps": []}, {"steps": [{"type": "model_output"}]}, {"steps": None}, []):
        outcome["reply"] = bad
        assert ask(client, builder).status_code == 503, bad
    for code, hint in ((400, "GEMINI_API_KEY"), (403, "GEMINI_API_KEY"), (429, "limit"), (500, "did not answer")):
        outcome["error"] = code
        r = ask(client, builder)
        assert r.status_code == 503 and hint in r.json()["detail"] and "secret-key" not in r.text
