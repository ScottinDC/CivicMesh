# Optional Airtable preview on an independent node

The first operational pilot connector is the [provider-neutral file export](file-export.md). This OAuth path remains an optional **read-only preview** for organizations already using Airtable; preview rows are never published as offers. The older PAT/Keychain path is retained for existing test installations.

The organization desk now supports **Connect Airtable → consent in Airtable → choose inventory base/table/fields → preview → disconnect**. Each organization's node receives its own callback and keeps its own credentials. No CivicMesh central server, shared token broker, blockchain, or discovery registry is required. Airtable remains the centralized provider of its own service.

This is a macOS/Linux local, synthetic-data pilot; the vault requires Unix ownership and permission checks. Windows credential-store support is deferred. Operator access uses [individual node-local staff accounts](staff-access.md). Only administrators can manage Airtable connections; OAuth replaces manual Airtable token handling. Remote HTTPS deployment and production SSO/MFA remain future work.

## One-time node administrator setup

1. Install Node.js 24 and run `npm ci --ignore-scripts`. Initialize the independent nodes with `npm run federation:init` if they do not exist. Never reinitialize existing identities.
2. In [Airtable Builder Hub](https://airtable.com/create/oauth), register an OAuth integration for this organization. Register the **exact** callback `http://127.0.0.1:8800/airtable/oauth/callback` for Harbor, or the corresponding node's configured port. Use the same hostname when opening the dashboard. Each node can have its own OAuth registration; a shared registration is not required.
3. Enable **only** `data.records:read` and `schema.bases:read`. The second read-only scope lets staff select base, table and field names in the dashboard. No write, webhook, comment or user-profile scopes are requested. In Airtable's consent screen, grant only the dedicated synthetic inventory base, not all current/future bases. Airtable controls which resources the user can grant; CivicMesh cannot force its consent picker to choose a single base.
4. Create `data/federation/harbor/airtable-oauth-client.json` (or the other node's directory) with owner-only permissions, 0600, inside an owner-only directory. The file has this shape:

```json
{
  "clientId": "YOUR_REGISTERED_CLIENT_ID",
  "redirectUri": "http://127.0.0.1:8800/airtable/oauth/callback"
}
```

Airtable supports clients without a client secret. That mode suits an installed, local pilot with PKCE. If the registration has a client secret, add `clientSecret` through a secure local editor; never paste it into chat, command arguments or source control. Airtable recommends a client secret for server deployments. Do not generate one in Airtable without updating the node configuration. Registration files are ignored by Git.

5. Start `npm run node -- harbor`. Open `http://127.0.0.1:8800`, unlock the desk using an administrator staff credential for this node, and select **Connect Airtable**. Consent occurs in the same browser tab. The callback page links back to the desk; unlock again because the staff credential intentionally does not survive page navigation. Choose **Choose inventory fields**, then a base, table, and six distinct fields. Save and preview. See [accepted inventory values](airtable-readonly.md) for the six-field contract. No Keychain helper, system password or manually copied PAT is used by OAuth.

For ordinary staff, only step 5 is the connection workflow. OAuth registration and node hosting remain administrator tasks. This implementation does not register applications automatically. Registering with Airtable and completing real provider consent are still required to verify OAuth against a real account; automated tests use synthetic provider responses.

## Credential storage and independence

The node creates `airtable-oauth/` beside its database, with directory mode 0700 and files 0600. Access/refresh tokens and the selected mapping are stored in an authenticated AES-256-GCM vault. A random, node-local 256-bit key lives in `oauth.key`; encryption is bound to the organization ID. The provider's records remain in Airtable. Inventory previews are neither persisted nor shared with peers and do not become reservable offers.

The local key file avoids OS password prompts and supports unattended local reads. It is **not** protection against compromise of the node's OS account or a backup containing both key and vault. Use an isolated OS account and protected disk/backups. A production secret manager or hardware-backed key service is a deployment requirement, not implemented here. Credentials are never sent to the browser, AI tool results, peer nodes, or application logs. Do not log callback query strings in a future proxy.

Only this node's authenticated operator can initiate consent, choose fields or disconnect. One-time OAuth state expires after ten minutes and is bound to an HttpOnly, SameSite=Lax browser cookie, the node's callback and its connection generation. PKCE uses S256. Callback errors return generic text; provider descriptions and codes are not reflected. The current server binds loopback and validates Host/Origin. It does not trust forwarded headers or support public reverse-proxy deployment.

## MCP access

When a node has an OAuth registration file, its existing `mcp:federation` entry point exposes the argument-free `preview_airtable_inventory` tool. It uses the same node-local OAuth vault and field projection as the dashboard. Each organization's MCP entry point remains independent. The AI cannot connect, approve consent, choose a resource, change scopes, or disconnect through MCP.

OAuth takes precedence over the legacy `CIVICMESH_AIRTABLE_CONFIG` PAT setting; a disconnected OAuth connection never silently falls back to a PAT. OAuth reads run the shared read-only adapter inside the node MCP process. The optional legacy PAT path still uses the dedicated stdio child. This is an explicit implementation distinction: OAuth does not claim separate-process credential isolation. Both paths still trust the node OS account; neither is a sandbox. See [ADR 003](architecture-decision-003.md).

## Refresh, disconnect and revocation

Refresh uses the latest token pair, a filesystem lock shared by dashboard/MCP processes, and an atomic generation-checked vault update. A concurrent refresher fails closed; no ambiguous refresh is automatically retried. Any failed refresh requires reconnecting, avoiding reuse of a potentially rotated token. If a process crashes while holding a lock, the lock is not stolen: stop all consumers, disconnect/clear the affected authorization, and remove stale lock directories only after verifying no consumer is running. Reconnect before reusing the connector; never restore an old refresh token to recover a rotation.

**Disconnect from this node** immediately deletes the active vault credentials and mapping and invalidates pending/in-flight results. Already transmitted provider requests cannot be recalled. Provider 401/403 responses clear the authorization and require reconnecting. A stale or partial preview is never substituted. Network failures and rate limits return errors; they do not publish cached stock. Already displayed/exported results and filesystem backups cannot be recalled or securely erased by this action.

Airtable does not expose a dedicated OAuth revocation endpoint. Local disconnect therefore does **not** claim provider revocation. Use **Manage provider access in Airtable**, then account → Integrations → Third-party integrations → the integration → Revoke access. Reconnect creates a new consent flow. Revoke superseded provider grants to avoid accumulating unused authorizations.

## Verification and limits

Run `npm run verify`. OAuth tests cover state/cookie binding, PKCE, rejected or replayed callbacks, exact scopes, encrypted persistence, organization separation, refresh concurrency/failure, disconnect during token exchange/read, selected-field projection, provider rejection, operator/Origin checks and private-file permissions. No real credentials or provider requests are required. The full OAuth flow has not yet completed real-account consent; the preceding PAT live checks do not establish OAuth interoperability. The [November 16 OAuth/vault/native-helper security review](verification.md#airtable-oauth-vault-and-keychain-security-scan--november-16-2026) found no reportable vulnerabilities in scope: 141 project tests, eight additional OAuth/vault probes and seven stubbed native-helper cases passed. Real consent, optional client-secret authentication, token rotation and provider revocation interoperability remain to be verified with synthetic test data. Installed-helper authorization was not exercised; OAuth does not use it. This is not production clearance.

Current bounds include 1 MiB provider responses, 15-second provider timeouts, 100 bases, 100 tables and 500 fields per table. Paginated base lists are rejected; narrow the provider grant. Inventory retains the existing 500-record cap and six-field allowlist. UI names are rendered as text, never HTML. The request for schema read access is a deliberate change from the original PAT preview, whose schema requests were denied.

Official references: [registration](https://airtable.com/developers/web/guides/oauth-integrations), [OAuth protocol and refresh](https://airtable.com/developers/web/api/oauth-reference), [provider revocation limitations](https://support.airtable.com/articles/6811769763-third-party-integrations-via-oauth-overview).
