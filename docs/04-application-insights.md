# 04 — Application Insights

## Create the resource

```bash
az monitor app-insights component create \
  -g rg-azure-tasks \
  -a azure-tasks-insights \
  -l eastus \
  --application-type web

# Get the connection string
az monitor app-insights component show \
  -g rg-azure-tasks -a azure-tasks-insights \
  --query connectionString -o tsv
```

## Wire it into the backend

Set `APPLICATIONINSIGHTS_CONNECTION_STRING` (locally in `.env`, in Azure as an
app setting). The SDK is initialised **before** the Express app loads
([`src/server.js`](../src/server.js)) so auto-instrumentation covers:

- incoming **requests** (duration, result codes),
- **dependencies** (the SQL queries through `mssql`),
- **exceptions**,
- **performance counters** and **live metrics**.

The API also sends custom **events**: `HealthCheck`, `TaskCreated`,
`TaskUpdated`, `TaskDeleted` (see [`src/config/appinsights.js`](../src/config/appinsights.js)).

### Codeless alternative

On App Service you can also attach Application Insights **without code**: in the
portal go to the web app → **Application Insights → Enable**, and remove the SDK
setup from the code. The code-based approach is used here so telemetry also
works locally.

## Monitor the frontend

Add the **Application Insights JavaScript (web) SDK** to the React app if you
want browser-side telemetry (page views, client errors). This is optional — see
the root README's "next steps".

## Verify telemetry is flowing

1. Sign in to the app and create/update/delete a task.
2. Open the Application Insights resource → **Application map** (shows
   SPA → API → SQL, if both sides are instrumented).
3. **Failures** — any 4xx/5xx the API logged.
4. **Performance** — request + dependency durations.
5. **Live Metrics** — real-time traffic.
6. **Logs** — query, e.g.:

```kusto
// Requests with their result codes
requests
| where timestamp > ago(1h)
| summarize count() by resultCode, bin(timestamp, 1m)
| order by timestamp desc

// Custom events we emit
customEvents
| where timestamp > ago(1h)
| project timestamp, name, tostring(customDimensions.id)
| order by timestamp desc

// Slow SQL dependencies
dependencies
| where type == "SQL" and duration > 500
| project timestamp, name, data, duration
| order by duration desc
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| No data at all | Check the connection string (must end with `IngestionEndpoint=...;LiveEndpoint=...`). |
| Data delayed | Allow 2–5 minutes for the first batch; make some requests. |
| Requests but no SQL deps | Dependency auto-collection must be on (it is, via `setAutoCollectDependencies(true)`). |
