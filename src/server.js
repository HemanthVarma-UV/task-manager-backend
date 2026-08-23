/**
 * Entry point.
 *
 * IMPORTANT: Application Insights is initialised first so the SDK can
 * auto-instrument the Express server and downstream dependencies (like the
 * mssql calls to Azure SQL).
 */
require('dotenv').config();

const { init } = require('./config/appinsights');
init();

const app = require('./app');

const port = process.env.PORT || 3001;

const server = app.listen(port, () => {
  console.log(`[server] Azure Tasks API listening on http://localhost:${port}`);
  console.log(`[server] health check: http://localhost:${port}/api/health`);
});

// Graceful shutdown
async function shutdown(signal) {
  console.log(`[server] ${signal} received — shutting down.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Log uncaught errors to Application Insights before exiting.
process.on('uncaughtException', (err) => {
  console.error('[fatal] uncaught exception:', err);
  const { trackException } = require('./config/appinsights');
  trackException(err);
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[fatal] unhandled rejection:', reason);
  const { trackException } = require('./config/appinsights');
  trackException(reason instanceof Error ? reason : new Error(String(reason)));
});
