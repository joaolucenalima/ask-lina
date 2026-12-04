"""Anonymous owner cookie: isolates each person's conversations without a login.

On the first request the server creates a random token (`secrets.token_urlsafe(32)`) and sends
it in an HttpOnly, SameSite=Lax cookie. Conversations are tied to sha256(token): Redis never
stores the token itself. Whoever holds the cookie owns the conversations, so it works like a
password kept by the browser: losing it (other browser, cleared cookies) loses the history.

Pure ASGI middleware, so the cookie also goes out on the SSE chat stream.
"""

from __future__ import annotations

import hashlib
import re
import secrets

from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

OWNER_COOKIE = "lina_owner"
OWNER_TOKEN = re.compile(r"^[A-Za-z0-9_-]{43}$")
MAX_AGE_SECONDS = 365 * 24 * 3600


def owner_key_of(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


class OwnerCookieMiddleware:
    def __init__(self, app: ASGIApp, secure: bool = False) -> None:
        self.app = app
        self.secure = secure

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        token = Request(scope).cookies.get(OWNER_COOKIE)
        is_new = token is None or not OWNER_TOKEN.match(token)
        if is_new:  # missing or tampered: a new anonymous owner
            token = secrets.token_urlsafe(32)
        scope.setdefault("state", {})["owner_token"] = token
        issues_cookie = (scope["method"], scope["path"]) in {
            ("GET", "/api/sessions"),
            ("POST", "/api/chat"),
        }
        if not is_new or not issues_cookie:
            await self.app(scope, receive, send)
            return

        cookie = (
            f"{OWNER_COOKIE}={token}; Max-Age={MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax"
            + ("; Secure" if self.secure else "")
        )

        async def send_with_cookie(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).append("set-cookie", cookie)
            await send(message)

        await self.app(scope, receive, send_with_cookie)


def owner_key(request: Request) -> str:
    """FastAPI dependency: the hashed owner of this request (set by the middleware)."""
    token: str = request.state.owner_token
    return owner_key_of(token)
