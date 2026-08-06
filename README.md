# Learn Keycloak

A small SSO playground: one Keycloak realm (`learning`) fronting two independent
apps — a calculator and a snake game — each with a React frontend and a FastAPI
backend. Logging into either app logs you into both (real Keycloak SSO, not a
shared cookie hack).

## Layout

```
keycloak-service/     docker-compose.yml for Keycloak + Postgres
calculator-app/
  frontend/           React (Vite) SPA, port 5173
  backend/            FastAPI, port 8002
snake-game-app/
  frontend/           React (Vite) SPA, port 5174
  backend/            FastAPI, port 8001
```

## Keycloak setup (already done)

- Realm: `learning`
- Admin console: http://localhost:8081 (admin login: `ngocnamk3er`)
- Clients:
  - `calculator-frontend` — public SPA client (PKCE), used by the calculator React app
  - `calculator-backend` — resource-only client; exists purely as a token audience target
  - `snake-frontend` — public SPA client (PKCE), used by the snake game React app
  - `snake-backend` — resource-only client; token audience target for the snake backend
- Test user: `testuser` / `TestPass123!`

Each frontend client has an **audience mapper** that stamps its matching backend's
client ID into the `aud` claim of issued access tokens. The FastAPI backends
verify that claim, so a token minted for the calculator can't be replayed
against the snake API and vice versa — even though both logins go through the
same Keycloak session.

## Running everything

1. Start Keycloak (if not already running):
   ```bash
   cd keycloak-service && docker compose up -d
   ```

2. Backends (each in its own terminal):
   ```bash
   cd calculator-app/backend
   python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
   .venv/bin/uvicorn app.main:app --port 8002

   cd snake-game-app/backend
   python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
   .venv/bin/uvicorn app.main:app --port 8001
   ```

3. Frontends (each in its own terminal):
   ```bash
   cd calculator-app/frontend && npm install && npm run dev   # http://localhost:5173
   cd snake-game-app/frontend && npm install && npm run dev   # http://localhost:5174
   ```

## Trying out SSO

1. Open http://localhost:5173 — you'll be redirected to the Keycloak login
   form. Sign in as `testuser` / `TestPass123!`.
2. Now open http://localhost:5174 in the **same browser**. You will *not* see
   a login form — Keycloak silently recognizes the existing session and logs
   you straight into the snake game as the same user. That's SSO.
3. Log out from either app (`Log out` button) and both apps' sessions end,
   since it's one shared Keycloak session underneath.

## How auth works, end to end

- Each SPA uses `keycloak-js` with `onLoad: 'login-required'` — on load it
  checks for a Keycloak session and redirects to the login page if none
  exists (or silently passes through if one already does, which is the SSO
  behavior above).
- After login, the SPA holds a short-lived JWT access token and refreshes it
  in the background (`keycloak.updateToken`).
- API calls attach the token as `Authorization: Bearer <token>`.
- Each FastAPI backend fetches Keycloak's JWKS (`/realms/learning/protocol/openid-connect/certs`),
  verifies the token's signature, issuer, and — critically — that its own
  client ID is present in the `aud` claim, before trusting `preferred_username`
  from the token.

## Notes

- Keycloak is running in **dev mode** (`start-dev`) — fine for learning, not
  for production.
- Port 8080 was already taken on this machine (Jenkins), so Keycloak runs on
  **8081** instead.
- The snake backend persists scores to a local SQLite file
  (`snake-game-app/backend/app/scores.db`) — delete it to reset the
  leaderboard.
