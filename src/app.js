/**
 * Express application — middleware, public health endpoint, protected routes,
 * 404 handler and centralised error handler.
 */
const express = require('express');
const cors = require('cors');
const { authenticate } = require('./middleware/auth');
const tasksRouter = require('./routes/tasks');
const { ping } = require('./config/db');
const { isEnabled, trackEvent, trackException, trackMetric } = require('./config/appinsights');

const app = express();

app.disable('x-powered-by');
app.use(express.json());

// CORS — allow the React dev server and/or Static Web App origin.
const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: corsOrigins.length ? corsOrigins : true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  })
);

// ---------------------------------------------------------------------------
// PUBLIC: health check — used by Azure to probe the App Service, and by you to
// verify the SQL connection and Application Insights wiring.
// ---------------------------------------------------------------------------
app.get('/api/health', async (_req, res) => {
  let database = 'not checked';
  const started = Date.now();
  try {
    await ping();
    database = 'ok';
  } catch (err) {
    database = `error: ${err.message}`;
  }
  trackEvent('HealthCheck', { database });
  trackMetric('HealthCheckLatencyMs', Date.now() - started);

  res.json({
    status: 'ok',
    app: 'todo-api-backend',
    environment: process.env.NODE_ENV || 'development',
    appInsights: isEnabled() ? 'enabled' : 'disabled',
    database,
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// PROTECTED: all /api/tasks routes require a valid Entra ID access token.
// ---------------------------------------------------------------------------
app.use('/api/tasks', authenticate, tasksRouter);

// 404 for anything else
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Centralised error handler
app.use((err, _req, res, _next) => {
  console.error('[error]', err.message);
  trackException(err);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error.' : err.message,
    detail: status === 500 ? err.message : undefined,
  });
});

module.exports = app;
