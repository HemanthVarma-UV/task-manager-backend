# 01 — App Registration (Microsoft Entra ID)

This project uses **one app registration** that acts as both the SPA client and
the API resource. That keeps the learning curve small; production apps often use
two registrations (one per tier).

## Portal steps

1. Go to **Microsoft Entra ID → App registrations → New registration**.
2. Name: `azure-tasks-app`.
3. Supported account types: **Accounts in any organizational directory and
  personal Microsoft accounts**. This is required for users from other Entra
  directories and personal accounts such as Gmail accounts registered with
  Microsoft.
4. **Redirect URI**: choose **Single-page application (SPA)** and enter
   `http://localhost:5173`. You can add the deployed Static Web App URL
   (`https://<name>.azurestaticapps.net`) after deployment.
5. Click **Register**.

After creation, note two values:

- **Application (client) ID** → `AZURE_AD_CLIENT_ID` (backend) and
  `VITE_AAD_CLIENT_ID` (frontend).
- **Directory (tenant) ID** → `AZURE_AD_TENANT_ID` (backend) and
  `VITE_AAD_TENANT_ID` (frontend).

## Expose an API scope

1. In the registration, go to **Expose an API**.
2. **Application ID URI**: keep the default `api://<client-id>`.
3. **Add a scope**:
   - Scope name: `access_as_user`
   - Who can consent: **Admins and users**
   - Admin/user consent display names/descriptions: anything clear, e.g.
     "Access Azure Tasks as the user".
4. Click **Add scope**. The full scope is `api://<client-id>/access_as_user`
   → this becomes `VITE_API_SCOPE` in the frontend.

## Configure the SPA platform

1. Go to **Authentication**.
2. Under **Platform configurations → Single-page application**, make sure:
   - Redirect URIs include `http://localhost:5173` (and later your SWA URL).
   - **Redirect URIs**: MSAL uses the auth-code flow with PKCE, so no implicit
     grant tokens are needed — leave **ID tokens**/Access tokens unchecked.
3. Save.

## Grant the SPA permission to call the API

Because the SPA and API share one registration, calling your own scope needs a
self-consent entry:

1. Go to **API permissions → Add a permission → My APIs**.
2. Select `azure-tasks-app` and the `access_as_user` scope.
3. Click **Add permissions**, then **Grant admin consent** (if you have the
   rights) so users aren't prompted each time.

## Azure CLI equivalent

```bash
# Create the registration with an SPA redirect URI and multi-tenant support
az ad app create \
  --display-name azure-tasks-app \
  --sign-in-audience AzureADMultipleOrgs \
  --enable-access-token-issuance false \
  --enable-id-token-issuance false

# Add the SPA redirect URI (also add your SWA URL later)
az ad app update --id <client-id> \
  --web-redirect-uris "http://localhost:5173"

# (Scopes and API permissions are easiest to finish in the portal.)
```

If the app was originally created as single-tenant, update its manifest or run:

```bash
az ad app update --id e8dfcb93-1639-4cf9-8d56-e22ee6955b21 \
  --sign-in-audience AzureADandPersonalMicrosoftAccount
```

The app registration must have `signInAudience` set to
`AzureADandPersonalMicrosoftAccount`; changing the frontend authority alone
cannot allow a personal account. After changing it, redeploy the frontend so
the deployed bundle contains the `common` authority.

## How the backend validates the token

See [`src/middleware/auth.js`](../src/middleware/auth.js):

- **Signature**: Microsoft's public keys at
  `https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`.
- **Issuer**: `https://login.microsoftonline.com/<token-tenant>/v2.0`.

For a multi-tenant app, set the backend's `AZURE_AD_ALLOWED_TENANTS` only when
you want to restrict access to a known list of customer tenants. Users from a
new tenant may also need admin consent for the `access_as_user` API scope.
- **Audience**: the client id and/or `api://<client-id>` (both are accepted by
  default; override with `AZURE_AD_AUDIENCE`).
