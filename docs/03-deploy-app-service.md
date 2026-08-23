# 03 — Deploying the backend to Azure App Service

## 1. Create the App Service

```bash
az appservice plan create -g rg-azure-tasks -n asp-azure-tasks --is-linux --sku B1
az webapp create \
  -g rg-azure-tasks -p asp-azure-tasks \
  -n azure-tasks-api \
  --runtime "NODE:20-lts"
```

> App Service injects `PORT` (default 8080); our code honours
> `process.env.PORT || 3001`, so no change is needed.

## 2. Configure app settings

App settings become environment variables at runtime — this is how you keep
secrets out of the codebase.

```bash
az webapp config appsettings set -g rg-azure-tasks -n azure-tasks-api --settings \
  AZURE_AD_TENANT_ID="<tenant-id>" \
  AZURE_AD_CLIENT_ID="<client-id>" \
  SQL_AUTH_TYPE="azure-active-directory-default" \
  SQL_SERVER="azure-tasks-sqlserver.database.windows.net" \
  SQL_DATABASE="azure-tasks" \
  APPLICATIONINSIGHTS_CONNECTION_STRING="<your-conn-string>" \
  CORS_ORIGINS="http://localhost:5173,https://<your-swa>.azurestaticapps.net" \
  NODE_ENV="production"
```

If you prefer SQL auth for the lab, instead set:

```bash
  SQL_AUTH_TYPE="sql" \
  SQL_USER="sqladmin" \
  SQL_PASSWORD="<password>"
```

## 3. Enable managed identity + SQL access

```bash
az webapp identity assign -g rg-azure-tasks -n azure-tasks-api
```

Then create the database user as shown in
[docs/02-azure-sql.md](02-azure-sql.md#managed-identity-recommended-for-app-service).

## 4. Deploy the code

### Option A — zip deploy (quick)

```bash
cd backend
zip -r ../api.zip . -x "node_modules/*" ".env" ".git/*"
az webapp deployment source config-zip \
  -g rg-azure-tasks -n azure-tasks-api --src ../api.zip
```

### Option B — local Git

```bash
az webapp deployment source config-local-git -g rg-azure-tasks -n azure-tasks-api
# follow the printed git remote instructions
```

### Option C — GitHub Actions

A ready-to-adapt workflow is provided at
[`../../.github/workflows/deploy-backend-app-service.yml`](../../.github/workflows/deploy-backend-app-service.yml).

## 5. Verify

```bash
curl https://azure-tasks-api.azurewebsites.net/api/health
```

Expected:

```json
{"status":"ok","app":"todo-api-backend","environment":"production",
 "appInsights":"enabled","database":"ok", ...}
```

## Notes

- **Always On**: for long-running Node apps, enable **Configuration → General
  settings → Always On = On** so the app doesn't idle out.
- **Startup command**: not needed — Azure detects `npm start` from
  `package.json`.
- The `.env` file is **not** deployed (gitignored); everything comes from app
  settings.
