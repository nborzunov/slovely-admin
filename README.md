# chatty-admin

Server-rendered TypeScript/Fastify operator UI for Chatty Slovenian. It calls `chatty-rest` for all data and never connects to PostgreSQL.

## Local development

```bash
cp .env.example .env
# Safe defaults are committed in .env.defaults; keep only secrets and overrides in .env.
npm ci
npm run dev
```

Run the complete verification suite with `npm run check` and verify the generated REST contract with `npm run contract:check`.

## Container and deployment

The default `Dockerfile` builds the TypeScript service on Node.js 22. The container exposes `PORT` (default `8000`) and provides `/health` and `/ready` checks. Railway uses `railway.toml` and the same Dockerfile.

Required production variables are `ADMIN_USERNAME`, either `ADMIN_PASSWORD_HASH` or `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `CHATTY_REST_URL`, and either `ADMIN_REST_API_TOKEN` or `CHATTY_REST_API_TOKEN`. Railway private hostnames may omit the scheme and port; the service adds `http://` and `:8080`.

The TypeScript cutover is accepted; Python runtime and rollback-image sources have been removed.
