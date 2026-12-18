# Slovely — Admin

A server-rendered operator dashboard for Slovely, an AI-powered Slovenian language tutor. It provides a separate interface for platform administration and operational monitoring.

## Architecture

The dashboard uses Fastify, Eta templates and strict TypeScript on Node.js. It communicates with [slovely-rest](https://github.com/nborzunov/slovely-rest) through a typed REST client instead of connecting directly to PostgreSQL. This keeps data ownership and business logic in the backend.

- [typescript/src](typescript/src) — HTTP routes, sessions and REST integration
- [typescript/templates](typescript/templates) — server-rendered interface
- [typescript/tests](typescript/tests) — automated tests

**Stack:** Node.js 22, TypeScript, Fastify, Eta, Zod and Vitest.

## Local development

Requires Node.js 22 or later and a running Slovely REST API.

```bash
cp .env.example .env
npm ci
npm run dev
```

Review `.env.example` and `.env.defaults` for the required operator authentication, session configuration and REST connection. The default service port is 8000, with `/health` and `/ready` endpoints. A Dockerfile is provided for container deployment.

## Verification

```bash
npm run check
```

The check suite runs formatting, lint, type checking, tests and the production build. The generated contract is checked in; contract regeneration and full drift verification require access to the separately maintained API specification.

## Related repositories

- [slovely-web](https://github.com/nborzunov/slovely-web) — learner-facing web app
- [slovely-rest](https://github.com/nborzunov/slovely-rest) — backend API
- [slovely-telegram](https://github.com/nborzunov/slovely-telegram) — Telegram client

## License

[MIT](LICENSE)
