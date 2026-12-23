"""Telegram delivery. Optional: without TELEGRAM_BOT_TOKEN alerts only appear in the app."""
import logging
import os
import threading
import time

import httpx

from . import db

TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
log = logging.getLogger("notify")


def _api(method, **params):
    # the URL holds the bot token, so errors are logged by type only
    r = httpx.post(f"https://api.telegram.org/bot{TOKEN}/{method}", json=params, timeout=35)
    r.raise_for_status()
    return r.json()["result"]


def _deliver(messages):
    try:
        with db.connect() as conn:
            users = conn.execute("SELECT role, plant, chat_id FROM users WHERE chat_id IS NOT NULL").fetchall()
        for m in messages:
            for u in users:
                if u["role"] == m["role"] and (m["plant"] is None or u["plant"] == m["plant"]):
                    _api("sendMessage", chat_id=u["chat_id"], text=m["text"])
    except Exception as e:  # a failed send must never affect a site or payment action
        log.warning("telegram send failed: %s", type(e).__name__)


def send(messages):
    if TOKEN and messages:
        threading.Thread(target=_deliver, args=(messages,), daemon=True).start()


def poll_links(stop):
    """Link a chat to a user when they send '/start <code>' to the bot."""
    offset = 0
    while TOKEN and not stop.is_set():
        try:
            for update in _api("getUpdates", offset=offset, timeout=25):
                offset = update["update_id"] + 1
                msg = update.get("message") or {}
                words = msg.get("text", "").split()
                if len(words) == 2 and words[0] == "/start":
                    with db.connect() as conn:
                        row = conn.execute(
                            "UPDATE users SET chat_id=%s, link_code=NULL WHERE link_code=%s RETURNING role",
                            (msg["chat"]["id"], words[1]),
                        ).fetchone()
                    if row:
                        _api("sendMessage", chat_id=msg["chat"]["id"], text=f"Linked. You will get {row['role']} alerts.")
        except Exception as e:
            log.warning("telegram poll failed: %s", type(e).__name__)
            time.sleep(10)
