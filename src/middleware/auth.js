/**
 * Entra ID (Azure AD) access-token validation middleware.
 *
 * Uses the `jose` library to validate the JWT signature against Microsoft's
 * JSON Web Key Set (JWKS) endpoint, and checks the issuer + audience claims.
 *
 * Flow:
 *   React SPA  --MSAL (auth code + PKCE)-->  Entra ID
 *   React SPA  --Bearer access token----->  this middleware -> route handler
 *
 * The token must be:
 *   - signed by Microsoft's multi-tenant and consumer keys (JWKS)
 *   - issued by https://login.microsoftonline.com/<token-tenant>/v2.0
 *   - intended for this API (audience = client id and/or api://<client id>)
 */
const { createRemoteJWKSet, decodeJwt, jwtVerify } = require('jose');

let jwks = null;

function getJwks() {
  if (!jwks) {
    const jwksUri = 'https://login.microsoftonline.com/common/discovery/v2.0/keys';
    jwks = createRemoteJWKSet(new URL(jwksUri));
  }
  return jwks;
}

/**
 * Accepted audiences. Entra can emit either the plain client id or the
 * `api://<client-id>` application ID URI depending on how the scope is exposed.
 */
function audiences() {
  const clientId = process.env.AZURE_AD_CLIENT_ID;
  const list = [];
  if (clientId) {
    list.push(clientId, `api://${clientId}`);
  }
  if (process.env.AZURE_AD_AUDIENCE) {
    list.push(process.env.AZURE_AD_AUDIENCE);
  }
  return [...new Set(list)];
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({
      error: 'Missing or invalid Authorization header. Expected "Bearer <token>".',
    });
  }

  try {
    const unverifiedClaims = decodeJwt(token);
    const tenantId = unverifiedClaims.tid;
    if (!tenantId || !/^[0-9a-f-]{36}$/i.test(tenantId)) {
      throw new Error('Access token does not contain a valid tenant id.');
    }

    const allowedTenants = (process.env.AZURE_AD_ALLOWED_TENANTS || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    if (allowedTenants.length && !allowedTenants.includes(tenantId.toLowerCase())) {
      return res.status(403).json({ error: 'This tenant is not allowed to access the API.' });
    }

    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
      audience: audiences(),
      algorithms: ['RS256'],
    });

    // Normalise the claims into a handy `req.auth` object.
    req.auth = {
      oid: payload.oid, // object id of the user
      name: payload.name,
      username: payload.preferred_username,
      email: payload.email || payload.preferred_username,
      scopes: (payload.scp || '').split(' ').filter(Boolean),
      roles: payload.roles || [],
      claims: payload,
    };

    // Optional: require a specific scope to be present in the token.
    const requiredScope = process.env.REQUIRED_SCOPE;
    if (requiredScope && !req.auth.scopes.includes(requiredScope)) {
      return res.status(403).json({
        error: `Token is missing the required scope '${requiredScope}'.`,
      });
    }

    return next();
  } catch (err) {
    console.error('[auth] token validation failed:', err.message);
    return res.status(401).json({
      error: 'Invalid or expired access token.',
      detail: err.message,
    });
  }
}

module.exports = { authenticate };
