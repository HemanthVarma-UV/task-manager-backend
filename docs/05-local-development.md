# 05 — Local development walkthrough

Run the whole stack locally before touching Azure.

## 1. Prerequisites

- Node 18+ / npm
- An Entra ID app registration (docs/01) — required even locally, because auth
  tokens come from Microsoft.
- An Azure SQL Database you can reach from your IP (docs/02) — or skip SQL and
  just test auth/health (the API still boots; `/api/tasks` will 500 on DB calls).

## 2. Backend

```bash
cd backend
cp .env.example .env
# edit .env: tenant id, client id, SQL server/db/user/password, (optional) App Insights
npm install
npm run dev        # http://localhost:3001
curl http://localhost:3001/api/health
```

## 3. Frontend

```bash
cd frontend
cp .env.example .env
# edit .env: VITE_AAD_CLIENT_ID, VITE_AAD_TENANT_ID, VITE_API_SCOPE, VITE_API_BASE_URL
npm install
npm run dev        # http://localhost:5173
```

## 4. Sign in and test

1. Open `http://localhost:5173` → **Sign in with Microsoft**.
2. You may be asked to consent to the `access_as_user` scope the first time.
3. Add / complete / delete tasks and watch the backend logs.

## 5. (Optional) Get a token for curl

In the browser devtools (Network tab), copy the `Authorization` header from any
`/api/tasks` request, then:

```bash
TOKEN="<paste token here>"
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/tasks
```

## Common local issues

| Issue | Fix |
| --- | --- |
| `AADSTS50011` redirect URI mismatch | Add `http://localhost:5173` to the SPA redirect URIs. |
| `401 Invalid or expired access token` from the API | Tenant/client ID mismatch between frontend and backend `.env`. |
| `SQL_SERVER and SQL_DATABASE must be set` | `.env` missing or not loaded (restart after editing). |
| SQL login fails | Firewall rule for your IP; or wrong user/password. |
| CORS error in console | Add `http://localhost:5173` to `CORS_ORIGINS` (default is set). |
