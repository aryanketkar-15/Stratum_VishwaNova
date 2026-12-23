"""Passwords (scrypt) and signed, expiring tokens. Standard library only."""
import base64
import hashlib
import hmac
import os
import secrets
import time

DEMO_MODE = os.getenv("DEMO_MODE") == "1"
SECRET = os.getenv("SECRET_KEY") or (secrets.token_hex(32) if DEMO_MODE else "")
TOKEN_SECONDS = 7 * 24 * 3600  # long enough for a phone that works offline


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    return salt.hex() + ":" + hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def check_password(password, stored):
    return hmac.compare_digest(hash_password(password, bytes.fromhex(stored.split(":")[0])), stored)


def _sign(body):
    return hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).hexdigest()


def make_token(username):
    body = base64.urlsafe_b64encode(f"{username}|{int(time.time()) + TOKEN_SECONDS}".encode()).decode()
    return f"{body}.{_sign(body)}"


def read_token(token):
    body, _, sig = token.partition(".")
    if not sig or not hmac.compare_digest(sig.encode(), _sign(body).encode()):
        return None
    username, _, expires = base64.urlsafe_b64decode(body).decode().rpartition("|")
    return username if int(expires) > time.time() else None
