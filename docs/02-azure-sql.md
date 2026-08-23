# 02 — Azure SQL Database

## Create the server + database (CLI)

```bash
az group create -n rg-azure-tasks -l eastus

az sql server create \
  -g rg-azure-tasks \
  -n azure-tasks-sqlserver \
  -l eastus \
  --admin-user sqladmin \
  --admin-password '<StrongPassword123!>'

az sql db create \
  -g rg-azure-tasks \
  -s azure-tasks-sqlserver \
  -n azure-tasks \
  --service-objective Basic   # cheapest tier, fine for learning
```

## Firewall

For **local development**, allow your machine's IP:

```bash
az sql server firewall-rule create \
  -g rg-azure-tasks -s azure-tasks-sqlserver \
  -n allow-my-ip \
  --start-ip-address <your-public-ip> \
  --end-ip-address <your-public-ip>
```

> Find your public IP with `curl ifconfig.me`.

For **App Service**, either add the app's outbound IPs as rules, or (simpler
for a learning lab) allow Azure services in the portal under **Networking →
Public access → Allow Azure services and resources to access this server**.
Using managed identity (below) still requires network reach.

## Run the schema

From the Azure portal: open the database → **Query editor**, sign in, paste
[`../sql/schema.sql`](../sql/schema.sql) and run it. Or with `sqlcmd`:

```bash
sqlcmd -S azure-tasks-sqlserver.database.windows.net \
       -U sqladmin -P '<StrongPassword123!>' \
       -d azure-tasks -i ../sql/schema.sql
```

## Authentication modes (SQL_AUTH_TYPE)

| Mode | Use when | Notes |
| --- | --- | --- |
| `sql` | Learning locally / simplest | SQL admin username + password |
| `azure-active-directory-password` | You want Entra users to connect | Entra user email + password |
| `azure-active-directory-default` | Production on App Service | Uses managed identity — no passwords |

## Managed identity (recommended for App Service)

1. Enable a system-assigned identity on the web app (see docs/03).
2. Grant that identity a database user + role. Run this in the **Query editor
   while authenticated as the Entra admin** (or an account with `CREATE USER`):

```sql
-- The <app-name> must match the App Service name exactly.
CREATE USER [azure-tasks-api] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader  ADD MEMBER [azure-tasks-api];
ALTER ROLE db_datawriter  ADD MEMBER [azure-tasks-api];
```

3. Set `SQL_AUTH_TYPE=azure-active-directory-default` and leave
   `SQL_USER`/`SQL_PASSWORD` empty.

> If the App Service's managed identity cannot create the user because your
> session isn't a privileged Entra user, use the **"Microsoft Entra ID" admin**
> setting on the SQL server (portal → SQL server → Microsoft Entra ID → set an
> admin), then sign into the Query editor as that admin.

## Verify connectivity

```bash
curl http://localhost:3001/api/health
# {"database":"ok", ...}  → good
# {"database":"error: ..."} → check server name, firewall, creds
```
