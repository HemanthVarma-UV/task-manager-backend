# Azure Tasks — Backend API

REST API for the **Azure Tasks** learning project. It demonstrates how to run a
Node.js + Express API on **Azure App Service**, authenticate callers with
**Microsoft Entra ID (Azure AD)**, store data in **Azure SQL Database**, and
emit telemetry to **Application Insights**.

---

## Contents

1. [What this API does](#what-this-api-does)
2. [Architecture](#architecture)
3. [Tech stack](#tech-stack)
4. [Project structure](#project-structure)
5. [Prerequisites](#prerequisites)
6. [Local setup](#local-setup)
7. [Environment variables](#environment-variables)
8. [API reference](#api-reference)
9. [Authentication flow](#authentication-flow)
10. [Azure SQL data layer](#azure-sql-data-layer)
11. [Application Insights](#application-insights)
12. [Deploying to Azure App Service](#deploying-to-azure-app-service)
13. [Troubleshooting](#troubleshooting)

Deep-dive guides live in [`docs/`](docs/).

---

## What this API does

- Exposes a protected CRUD API for a task list under `/api/tasks`.
- Validates every incoming **Entra ID access token** (signature, issuer, audience).
- Reads/writes a `dbo.Tasks` table in **Azure SQL Database** using parameterised
  queries (no SQL injection).
- Sends requests, dependencies, exceptions and **custom events** to
  **Application Insights**.
- Publishes a public `/api/health` endpoint that also checks SQL connectivity —
  handy for the App Service health probe and for verifying your monitoring.

## Architecture

```
┌───────────────┐   Bearer token   ┌──────────────────────┐   T-SQL   ┌───────────────┐
│  React SPA    │ ───────────────▶ │  Node.js + Express   │ ────────▶ │  Azure SQL    │
│  (Static Web  │   /api/tasks     │  (App Service)       │           │  Database     │
│   App)        │                  │   • jose JWT check   │           └───────────────┘
└───────┬───────┘                  │   • mssql pool       │
        │ login (MSAL)             └──────────┬───────────┘
        ▼                                     ▼ telemetry
┌──────────────────────────────┐    ┌──────────────────────────┐
│  Microsoft Entra ID          │    │  Application Insights    │
│  (app registration)          │    │  (requests, deps,        │
└──────────────────────────────┘    │   events, failures)      │
                                    └──────────────────────────┘
```

## Tech stack

| Concern           | Library                                  |
| ----------------- | ---------------------------------------- |
| HTTP framework    | Express 4                                |
| JWT validation    | `jose` (JWKS against `login.microsoftonline.com`) |
| Database driver   | `mssql` (connection pool)                |
| Managed identity  | `@azure/identity` (DefaultAzureCredential) |
| Monitoring        | `applicationinsights` (Node.js SDK)      |
| Config            | `dotenv`                                 |

## Project structure

```
backend/
├── package.json
├── .env.example          # template — copy to .env
├── .gitignore
├── sql/
│   └── schema.sql        # CREATE TABLE + sample data
├── src/
│   ├── server.js         # entry point: App Insights first, then listen
│   ├── app.js            # Express app, CORS, health, routes, error handler
│   ├── config/
│   │   ├── appinsights.js  # telemetry init + trackEvent/trackException helpers
│   │   └── db.js           # mssql pool, 3 auth modes
│   ├── middleware/
│   │   └── auth.js         # Entra ID token validation (jose)
│   └── routes/
│       └── tasks.js        # CRUD handlers
└── docs/                 # detailed Azure setup guides
```

## Prerequisites

- Node.js 18+ and npm
- An Azure subscription
- An **app registration** (Entra ID) — see [`docs/01-app-registration.md`](docs/01-app-registration.md)
- An **Azure SQL Database** — see [`docs/02-azure-sql.md`](docs/02-azure-sql.md)
- An **Application Insights** resource (optional for local dev) — see [`docs/04-application-insights.md`](docs/04-application-insights.md)

## Local setup

```bash
cd backend
cp .env.example .env        # then edit .env with your real values
npm install
npm run dev                 # nodemon, restarts on change
# or: npm start
```

Verify:

```bash
curl http://localhost:3001/api/health
# → {"status":"ok","database":"ok", ...}
```

> Without a token, `/api/tasks` returns `401`. Get a token from the React app
> (see `frontend/`) or paste a token into the curl examples below.

## Environment variables

All configuration comes from environment variables (see [`.env.example`](.env.example)).

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | no | Port to listen on (App Service sets this automatically). Default `3001`. |
| `CORS_ORIGINS` | no | Comma-separated allowed origins, e.g. `http://localhost:5173,https://myapp.azurestaticapps.net`. |
| `AZURE_AD_TENANT_ID` | no | Kept for deployment compatibility; multi-tenant validation uses the token tenant. |
| `AZURE_AD_CLIENT_ID` | yes | App registration client ID — used as the expected token audience. |
| `AZURE_AD_ALLOWED_TENANTS` | no | Comma-separated Entra tenant IDs to allow. Leave empty for any organizational tenant. |
| `AZURE_AD_AUDIENCE` | no | Override the audience (defaults to `client id` + `api://client id`). |
| `SQL_AUTH_TYPE` | yes | `sql` · `azure-active-directory-password` · `azure-active-directory-default`. |
| `SQL_SERVER` | yes | e.g. `myserver.database.windows.net`. |
| `SQL_DATABASE` | yes | Database name. |
| `SQL_USER` | conditional | Required for `sql` and `azure-active-directory-password`. |
| `SQL_PASSWORD` | conditional | Required for `sql` and `azure-active-directory-password`. |
| `SQL_ENCRYPT` | no | `true` by default (required by Azure SQL). |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | no | Enables telemetry. Leave empty to disable. |
| `REQUIRED_SCOPE` | no | If set, tokens must contain this scope (e.g. `access_as_user`). |

## API reference

All `/api/tasks` routes require an `Authorization: Bearer <token>` header.

### `GET /api/health` — public

Health + SQL + App Insights status.

```bash
curl http://localhost:3001/api/health
```

### `GET /api/tasks` — list tasks

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/tasks
```

### `POST /api/tasks` — create a task

```bash
curl -X POST http://localhost:3001/api/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Ship the demo","description":"Deploy everything","priority":"High"}'
```

Fields: `title` (required, ≤200 chars), `description` (optional), `status`
(`Pending`|`InProgress`|`Completed`, default `Pending`), `priority`
(`Low`|`Medium`|`High`, default `Medium`). `CreatedBy` / `CreatedByOid` are
taken automatically from the token.

### `GET /api/tasks/:id`

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/tasks/<id>
```

### `PUT /api/tasks/:id` — partial update

```bash
curl -X PUT http://localhost:3001/api/tasks/<id> \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"Completed"}'
```

### `DELETE /api/tasks/:id` — returns `204 No Content`

```bash
curl -X DELETE -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/tasks/<id>
```

## Authentication flow

1. The React app signs the user in with MSAL using the **authorization code
   flow + PKCE** and requests the API scope you exposed on the app registration.
2. The SPA attaches the resulting **access token** to every API call.
3. This backend's [`auth.js`](src/middleware/auth.js) middleware:
  - fetches Microsoft's multi-tenant public keys (JWKS),
  - verifies the signature, `iss` (`login.microsoftonline.com/<token-tenant>/v2.0`)
     and `aud` (client id and/or `api://client-id`),
   - exposes user info (`oid`, `name`, `preferred_username`, scopes, roles) as
     `req.auth`.
4. Optionally checks `REQUIRED_SCOPE` for coarse authorization.

## Azure SQL data layer

[`db.js`](src/config/db.js) manages a single lazy `mssql` connection pool and
supports three auth modes via `SQL_AUTH_TYPE`:

- **`sql`** — SQL admin username/password. Simplest for learning.
- **`azure-active-directory-password`** — an Entra ID user's email + password.
- **`azure-active-directory-default`** — `DefaultAzureCredential`, which in
  Azure App Service resolves to the **system-assigned managed identity** — the
  password-less approach recommended in production.

All queries are parameterised (`request.input(...)`). The schema lives in
[`sql/schema.sql`](sql/schema.sql).

## Application Insights

[`appinsights.js`](src/config/appinsights.js) is loaded **first** in
`server.js` so the SDK can auto-instrument requests, dependencies (e.g. SQL
calls), exceptions and performance counters. On top of auto-collection, the API
emits custom events for observability:

| Event | Where it fires |
| --- | --- |
| `HealthCheck` | `/api/health` |
| `TaskCreated` | `POST /api/tasks` |
| `TaskUpdated` | `PUT /api/tasks/:id` |
| `TaskDeleted` | `DELETE /api/tasks/:id` |

You can find these in the portal under **Application Insights → Events**, or
with KQL in **Logs**:

```kusto
customEvents
| where timestamp > ago(1h)
| project timestamp, name, tostring(customDimensions.id)
| order by timestamp desc
```

## Deploying to Azure App Service

Full steps: [`docs/03-deploy-app-service.md`](docs/03-deploy-app-service.md).
Quick version with the Azure CLI:

```bash
# 1. Create the App Service plan + web app (Linux, Node 20)
az group create -n rg-azure-tasks -l eastus
az appservice plan create -g rg-azure-tasks -n asp-azure-tasks --is-linux --sku B1
az webapp create -g rg-azure-tasks -p asp-azure-tasks -n azure-tasks-api --runtime "NODE:20-lts"

# 2. Configure environment variables (app settings)
az webapp config appsettings set -g rg-azure-tasks -n azure-tasks-api --settings \
  AZURE_AD_TENANT_ID="<tenant>" \
  AZURE_AD_CLIENT_ID="<client>" \
  SQL_AUTH_TYPE="azure-active-directory-default" \
  SQL_SERVER="<server>.database.windows.net" \
  SQL_DATABASE="<db>" \
  APPLICATIONINSIGHTS_CONNECTION_STRING="<conn-string>" \
  CORS_ORIGINS="https://<your-swa>.azurestaticapps.net"

# 3. Enable managed identity and grant it SQL access (password-less)
az webapp identity assign -g rg-azure-tasks -n azure-tasks-api
# then run the SQL in docs/03 to add the identity as a contained user

# 4. Deploy the code
cd backend
zip -r ../api.zip . -x "node_modules/*" ".env"
az webapp deployment source config-zip -g rg-azure-tasks -n azure-tasks-api --src ../api.zip
```

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| `/api/tasks` returns `401 Invalid or expired access token` | Wrong tenant/audience, or token expired. Check `AZURE_AD_TENANT_ID`/`AZURE_AD_CLIENT_ID` match the app registration. |
| `403 missing required scope` | The token was requested without the scope — check the SPA's `VITE_API_SCOPE`. |
| `SQL_SERVER and SQL_DATABASE must be set` | App settings not configured (or `.env` missing locally). |
| `Login failed for user '<token-identified principal>'` | Managed identity not added as a database user — see `docs/03`. |
| `Cannot open server '<server>' requested by the login` | SQL firewall — add the App Service outbound IPs or enable "Allow Azure services". |
| Health says `database: error` | SQL unreachable/creds wrong; the API still serves 200 so App Service probes pass. |
