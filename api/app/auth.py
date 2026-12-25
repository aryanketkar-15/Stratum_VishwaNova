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


DUMMY = hash_password(secrets.token_hex(16))  # checked for unknown users, so timing does not reveal who exists


def _sign(body):
    return hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).hexdigest()


def password_tag(stored):
    """Ties a token to the current password: changing the password ends every session."""
    return _sign(stored)[:16]


def make_token(username, stored):
    body = base64.urlsafe_b64encode(f"{username}|{int(time.time()) + TOKEN_SECONDS}|{password_tag(stored)}".encode()).decode()
    return f"{body}.{_sign(body)}"


def read_token(token):
    """(username, password tag), or None. The caller compares the tag with the stored password."""
    body, _, sig = token.partition(".")
    if not sig or not hmac.compare_digest(sig.encode(), _sign(body).encode()):
        return None
    username, expires, tag = base64.urlsafe_b64decode(body).decode().rsplit("|", 2)
    return (username, tag) if int(expires) > time.time() else None
