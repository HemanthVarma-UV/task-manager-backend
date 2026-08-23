/**
 * Application Insights bootstrap + telemetry helpers.
 *
 * Application Insights is initialised BEFORE any other module is required so
 * that auto-instrumentation can wrap the HTTP server and dependencies.
 * If APPLICATIONINSIGHTS_CONNECTION_STRING is not set, telemetry is a no-op so
 * the API still runs fine during local development.
 */
let defaultClient = null;
let enabled = false;

function init() {
  const connectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING;

  if (!connectionString) {
    console.warn(
      '[appinsights] APPLICATIONINSIGHTS_CONNECTION_STRING is not set — telemetry is DISABLED.'
    );
    return false;
  }

  const appInsights = require('applicationinsights');

  appInsights
    .setup(connectionString)
    .setAutoCollectConsole(true, true)
    .setAutoCollectDependencies(true)
    .setAutoCollectExceptions(true)
    .setAutoCollectPerformance(true, true)
    .setAutoCollectRequests(true)
    .setSendLiveMetrics(true)
    .setAutoDependencyCorrelation(true)
    .start();

  defaultClient = appInsights.defaultClient;

  // Tag every telemetry item with a readable cloud role name.
  try {
    defaultClient.context.tags[defaultClient.context.keys.cloudRole] =
      'todo-api-backend';
  } catch (err) {
    console.warn('[appinsights] could not set cloudRole tag:', err.message);
  }

  enabled = true;
  console.log('[appinsights] telemetry ENABLED.');
  return true;
}

function isEnabled() {
  return enabled;
}

/** Send a custom event (visible in Application Insights -> Events / Logs). */
function trackEvent(name, properties = {}) {
  if (!defaultClient) return;
  try {
    defaultClient.trackEvent({ name, properties });
  } catch (err) {
    console.error('[appinsights] trackEvent failed:', err.message);
  }
}

/** Send an exception (visible in Application Insights -> Failures). */
function trackException(error) {
  if (!defaultClient) return;
  try {
    defaultClient.trackException({ exception: error });
  } catch (err) {
    console.error('[appinsights] trackException failed:', err.message);
  }
}

/** Send a custom metric. */
function trackMetric(name, value) {
  if (!defaultClient) return;
  try {
    defaultClient.trackMetric({ name, value });
  } catch (err) {
    console.error('[appinsights] trackMetric failed:', err.message);
  }
}

module.exports = { init, isEnabled, trackEvent, trackException, trackMetric };
