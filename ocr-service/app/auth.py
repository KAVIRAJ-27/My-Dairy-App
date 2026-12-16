import hmac
from dataclasses import dataclass

import httpx
from fastapi import Depends, Header, HTTPException, status

from app.config import Settings, get_settings


@dataclass(frozen=True)
class AuthenticatedCaller:
    auth_method: str
    subject_id: str | None


async def verify_supabase_access_token(
    token: str,
    supabase_url: str,
    supabase_anon_key: str,
) -> str | None:
    """Validates a Supabase Auth JWT via /auth/v1/user without needing any service-role key."""
    if not supabase_url or not supabase_anon_key:
        return None

    endpoint = f"{supabase_url.rstrip('/')}/auth/v1/user"
    headers = {
        "apikey": supabase_anon_key,
        "Authorization": f"Bearer {token}",
    }

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(endpoint, headers=headers)
        if resp.status_code != 200:
            return None
        payload = resp.json()
        user_id = payload.get("id")
        return str(user_id) if user_id else None
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify Supabase session right now.",
        )


async def require_authenticated_caller(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedCaller:
    if not settings.ocr_require_auth:
        return AuthenticatedCaller(auth_method="disabled", subject_id=None)

    configured_api_key = settings.ocr_api_key.strip()
    if x_api_key and configured_api_key:
        if hmac.compare_digest(x_api_key.strip(), configured_api_key):
            return AuthenticatedCaller(auth_method="api_key", subject_id="service_client")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid OCR API key.",
        )

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing Bearer token.",
            )

        if configured_api_key and hmac.compare_digest(token, configured_api_key):
            return AuthenticatedCaller(auth_method="bearer_api_key", subject_id="service_client")

        if settings.supabase_url and settings.supabase_anon_key:
            user_id = await verify_supabase_access_token(
                token=token,
                supabase_url=settings.supabase_url,
                supabase_anon_key=settings.supabase_anon_key,
            )
            if user_id:
                return AuthenticatedCaller(auth_method="supabase_jwt", subject_id=user_id)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication is required. Sign in with Google or provide a valid API key.",
    )
