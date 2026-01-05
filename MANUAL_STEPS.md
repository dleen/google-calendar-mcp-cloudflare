# Manual Configuration Steps

These steps cannot be automated via Auth0 Deploy CLI and must be done in the Auth0 Dashboard.

## 1. Enable My Account API for the SPA Client

The My Account API requires per-application authorization that's separate from client grants. This is needed for `connectAccountWithRedirect()` to work.

1. Go to **Auth0 Dashboard** → **Applications** → **APIs**
2. Click on **"Auth0 My Account API"**
3. Go to the **"Applications"** tab
4. Find **"Google Calendar Connect SPA"** and **toggle it ON**
5. Expand the scopes section and enable:
   - `create:me:connected_accounts`
   - `read:me:connected_accounts`
   - `delete:me:connected_accounts`

## 2. (If needed) Request My Account API Access

The My Account API may be in "Limited Early Access" for some tenants. If you don't see it:
- Contact Auth0 support or your account manager to enable it

## Notes

### Token Vault Client Linking (Automatic)

The Token Vault client (`app_type: "resource_server"`) is automatically linked to the MCP API when the `resource_server_identifier` in the client config matches the `identifier` in the resource server config. **No manual step required** - just ensure the identifiers match exactly (including any path like `/mcp`).

If you change the API identifier after the Token Vault client is created, you must delete and recreate the Token Vault client because `resource_server_identifier` is immutable.

### Google OAuth2 Connection for Login (Automatic)

The `google-oauth2` connection with `is_domain_connection: true` is automatically available to all clients (including DCR-created clients like Claude Code). No manual step required.

## Verification

After completing the manual steps:

1. **Connect SPA** should be able to:
   - Sign in users via Auth0 (google-oauth2)
   - Use `connectAccountWithRedirect()` to link Google Calendar
   - Store the Google refresh token in Auth0's Token Vault

2. **Claude Code** should be able to:
   - Discover Auth0 via `/.well-known/oauth-protected-resource`
   - Register via DCR at `/oidc/register`
   - Authenticate users via google-oauth2
   - Call the MCP server, which exchanges tokens via Token Vault
