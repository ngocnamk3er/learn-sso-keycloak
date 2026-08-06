import os
import time

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

KEYCLOAK_URL = os.getenv("KEYCLOAK_URL", "http://localhost:8081")
REALM = os.getenv("KEYCLOAK_REALM", "learning")
AUDIENCE = os.getenv("KEYCLOAK_AUDIENCE", "calculator-backend")
ISSUER = f"{KEYCLOAK_URL}/realms/{REALM}"
JWKS_URL = f"{ISSUER}/protocol/openid-connect/certs"
JWKS_TTL_SECONDS = 300

security = HTTPBearer()

_jwks_cache: dict = {"keys": [], "fetched_at": 0.0}


def _get_jwks(force_refresh: bool = False) -> list[dict]:
    now = time.time()
    if force_refresh or now - _jwks_cache["fetched_at"] > JWKS_TTL_SECONDS:
        response = httpx.get(JWKS_URL, timeout=5.0)
        response.raise_for_status()
        _jwks_cache["keys"] = response.json()["keys"]
        _jwks_cache["fetched_at"] = now
    return _jwks_cache["keys"]


def _find_key(kid: str) -> dict | None:
    for key in _get_jwks():
        if key["kid"] == kid:
            return key
    for key in _get_jwks(force_refresh=True):
        if key["kid"] == kid:
            return key
    return None


class CurrentUser:
    def __init__(self, claims: dict):
        self.claims = claims
        self.username: str = claims.get("preferred_username", "")
        self.sub: str = claims.get("sub", "")


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> CurrentUser:
    token = credentials.credentials
    try:
        kid = jwt.get_unverified_header(token)["kid"]
        key = _find_key(kid)
        if key is None:
            raise JWTError("Signing key not found for this token")

        claims = jwt.decode(
            token,
            key,
            algorithms=[key.get("alg", "RS256")],
            audience=AUDIENCE,
            issuer=ISSUER,
        )
        return CurrentUser(claims)
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
