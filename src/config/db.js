/**
 * Azure SQL Database access layer.
 *
 * Supports three authentication modes (choose with SQL_AUTH_TYPE):
 *   - sql                                : SQL admin username + password
 *   - azure-active-directory-password    : an Entra ID user's email + password
 *   - azure-active-directory-default     : DefaultAzureCredential
 *        (in Azure App Service this automatically uses the service's
 *         system-assigned Managed Identity — the recommended, password-less
 *         approach in production)
 *
 * A single connection pool is created lazily on first use and reused.
 */
const sql = require('mssql');
const { DefaultAzureCredential } = require('@azure/identity');

let pool = null;

function buildConfig() {
  const authType = (process.env.SQL_AUTH_TYPE || 'sql').toLowerCase();

  const config = {
    server: process.env.SQL_SERVER,
    database: process.env.SQL_DATABASE,
    options: {
      encrypt: String(process.env.SQL_ENCRYPT) !== 'false', // required for Azure SQL
      trustServerCertificate: false,
      connectionTimeout: 15000,
      requestTimeout: 30000,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };

  switch (authType) {
    case 'sql':
      config.user = process.env.SQL_USER;
      config.password = process.env.SQL_PASSWORD;
      break;

    case 'azure-active-directory-password':
      config.authentication = {
        type: 'azure-active-directory-password',
        options: {
          userName: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
        },
      };
      break;

    case 'azure-active-directory-default':
    case 'msi':
      config.authentication = {
        type: 'azure-active-directory-default',
        options: {
          credential: new DefaultAzureCredential(),
        },
      };
      break;

    default:
      throw new Error(
        `Unsupported SQL_AUTH_TYPE "${authType}". Use one of: sql | azure-active-directory-password | azure-active-directory-default`
      );
  }

  if (!config.server || !config.database) {
    throw new Error(
      'SQL_SERVER and SQL_DATABASE must be set. Copy .env.example to .env and fill in your Azure SQL details.'
    );
  }

  return config;
}

async function getPool() {
  if (pool) return pool;

  pool = await new sql.ConnectionPool(buildConfig()).connect();

  // If the pool hits a fatal error, drop it so the next request reconnects.
  pool.on('error', (err) => {
    console.error('[db] connection pool error:', err.message);
    pool = null;
  });

  console.log(
    `[db] connected to ${process.env.SQL_DATABASE} on ${process.env.SQL_SERVER}`
  );
  return pool;
}

/**
 * Run a parameterised query.
 * @param {string} text   T-SQL text
 * @param {Array<{name:string, type:any, value:any}>} inputs  safe parameters
 * @returns {Promise<sql.IResult>}
 */
async function query(text, inputs = []) {
  const p = await getPool();
  const request = p.request();
  for (const input of inputs) {
    request.input(input.name, input.type, input.value);
  }
  return request.query(text);
}

/** Lightweight connectivity check used by the /api/health endpoint. */
async function ping() {
  await query('SELECT 1 AS ok');
}

module.exports = { query, ping, sql };
