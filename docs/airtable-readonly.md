# Read-only Airtable MCP preview

This opt-in integration reads a dedicated test base. It does not import offers, share records with peers, approve reservations, or change any database. This page describes the legacy PAT path through a local CLI and node MCP entry point. The first operational pilot path is the [provider-neutral file export](file-export.md); if staff want an Airtable read-only preview, use the [dashboard OAuth flow](airtable-oauth.md). The PAT path is retained for existing test installations and developer verification, not as the recommended new setup. No account connection is required for tests. Do not use personal/client records or treat previews as reservable stock.

## Requirements and credential setup

Use Node.js 24, `npm ci --ignore-scripts`, macOS Keychain, and Apple Command Line Tools to build the small native helper (`npm run keychain:build`). The helper is compiled from `native/keychain-reader.c` into the ignored, owner-only `data/bin` directory and locally ad-hoc signed; it is not a downloaded binary. Legacy PAT live reads are macOS-only. The separate OAuth path supports macOS/Linux; Windows credential-store support is deferred. No plaintext token or environment-token fallback exists.

1. Create a dedicated Airtable test base containing only synthetic inventory. Create a Personal Access Token with **only `data.records:read`** and access to **only that base**. No schema scope is required because field/table IDs are configured explicitly. Prefer a dedicated provider identity with read-only base access. See [Airtable token administration](https://support.airtable.com/docs/creating-personal-access-tokens) and [GET records requirements](https://airtable.com/developers/web/api/list-records).
2. In macOS **Keychain Access**, create a password item with service/item name `org.civicmesh.airtable.read`, account equal to the node ID (for example `harbor`), and the PAT as its password. Use the login keychain of the dedicated OS account running the connector. Do not paste the PAT into shell commands, terminal output, source files, MCP configuration, or this project's database. Approve access only for the intended service identity; avoid “allow all applications.” The earlier experimental `authorize` command did not reliably save macOS signing-partition permissions and has been removed from source; do not retry it. Existing validated installations may continue using `read`/`check`. New users should use OAuth rather than this manual setup. A retained PAT installation needs an administrator to authorize the exact helper application and signing hash for only this item using macOS's supported controls, preserving existing ACL entries. Confirm with `data/bin/civicmesh-keychain check harbor`. Never grant all applications access. Locked/unavailable Keychain access fails without displaying a password prompt.

3. Create the six source fields below, then copy `examples/airtable.connection.json` into `data/federation/harbor/airtable.json`. Use actual `app…`, `tbl…`, and six distinct `fld…` IDs. Keep `organization` equal to the node ID; set `enabled` to true after reviewing the mapping. Protect the file/directory against other users (0600/0700). There are no secrets in this file. Do not put these settings into `node.json`.

| Mapped field | Accepted values |
| --- | --- |
| category | pantry_boxes, prepared_meals, produce, transport, storage, dining_seats, meal_batch |
| unit | Respectively box, meal, kg, trip, slot, seat, meal |
| zone | Alameda or Oakland |
| quantity | Integer 0–100000; explicitly populated |
| availableFrom | UTC ISO date-time, e.g. `2026-12-01T12:00:00Z` |
| availableUntil | UTC ISO date-time strictly after availableFrom |

Use single-select/text fields for approved vocabulary, a number field for quantity, and date-time fields with time enabled. Missing required values invalidate the whole preview. Extra fields are requested out and independently discarded if returned. Field IDs remain local; output record IDs are organization/resource-bound hashes. No names, addresses, notes, attachments, source URLs, formulas, record IDs or arbitrary free text are returned. Dates may describe expired rows: this is an observation preview, not an availability claim.

Provider PAT restrictions are base-level; table/field restrictions here are enforced by adapter code, not by a narrower Airtable PAT. A dedicated base limits the residual exposure of a compromised credential. The adapter cannot introspect or prove a PAT's actual scopes; the administrator must verify the grant. Never grant broader permissions to troubleshoot a failed preview.

## Run the preview

```sh
npm run airtable:preview -- /absolute/path/to/CivicMesh/data/federation/harbor/airtable.json harbor
```

This starts one MCP child, requests one preview, prints the approved projection and closes the child. The credential is fetched only when reading. Runtime reads use the fixed native helper in noninteractive mode; they never invoke interactive authorization or fall back to `/usr/bin/security`. The output is not stored by CivicMesh; terminal/MCP host retention is controlled by your host. Avoid logging or exporting previews unnecessarily.

To expose the same preview through the existing independent node's MCP server, add the following non-secret environment setting to that node's existing MCP host configuration and restart its MCP session:

```json
{"CIVICMESH_AIRTABLE_CONFIG":"/absolute/path/to/CivicMesh/data/federation/harbor/airtable.json"}
```

Keep its existing `CIVICMESH_NODE_CONFIG` or `CIVICMESH_ORG` settings. The new `preview_airtable_inventory` tool accepts **no arguments**. Organization/resource/credential changes cannot be supplied by the AI. Without the setting, the node exposes no live Airtable tool. Standalone MCP hosts can run `node /absolute/path/to/CivicMesh/src/connectors/airtable-entry.js /absolute/path/to/airtable.json harbor` directly. The server has one read-only tool and no HTTP listener.

## Failure, disconnect and recovery

Each read reloads configuration before credential access, before every page and before accepting results. To disconnect, set `enabled: false` and increment `generation`; to rotate/reconfigure, disable first, update Keychain/mapping, increment generation again and explicitly enable. Use an atomic file replacement when editing. Changes during a read discard its results. An already transmitted read cannot be undone, and already delivered previews cannot be recalled. Delete/revoke the PAT in Airtable's developer hub and remove its Keychain item for permanent revocation; local disabling does not revoke it at Airtable. Never reuse an earlier generation when reconnecting.

Limits: one read at a time per node MCP process; 5 pages × 100 rows maximum, 1 MiB per response, 15-second API deadline, and a 25-second client tool timeout. Multiple independent clients share provider quotas; this is not a global rate limiter. No automatic retries: 401/403, rate limits, redirects, outages, malformed data, duplicate records/cursors, size limits and incomplete pagination all return a generic failure, without provider bodies or cached results. Wait for provider rate limits to recover before retrying. Check mapping, Keychain access and provider permissions locally. No partial snapshot is accepted. Pagination does not provide transactional snapshot isolation across concurrent Airtable edits.

The integration holds no source cache/checkpoint, has no writeback, and never replenishes network inventory. Future publishing requires allocation approval, freshness checks on holds/commits, persisted reconciliation and individual staff access controls. The separate [Airtable security scan](verification.md#airtable-codex-security-scan) covers the read-only connector at commit `14eb0f2`; it found no reportable vulnerabilities. It does not validate actual provider grants or Keychain access controls.

## Tests and maintenance

```sh
node --test --test-concurrency=1 test/airtable.test.js
npm run verify
```

Tests inject synthetic provider responses (no real PAT, Keychain reads or Airtable traffic), exercise real MCP protocol validation and a real stdio subprocess, verify scope overrides/write-tool rejection, field filtering, redaction, pagination/response limits, failures and in-flight configuration changes. They do not establish real-account interoperability or Keychain ACL correctness. Before a test-account pilot, verify those manually under the intended OS identity, including revocation and a locked keychain. Before real operational data, satisfy the full [connector security contract](live-connector-security.md).

No new runtime dependencies are added. Maintain the server with CivicMesh, review MCP SDK/API changes and advisories, and run this suite before updates. Activepieces remains optional under [ADR 002](architecture-decision-002.md).

The scoped scan reran all 24 connector tests and passed four additional checks for streamed-response revocation, the actual API timeout, disabled-connection behavior and malformed provider fields. See the [verification summary and test-account checklist](verification.md#airtable-codex-security-scan) before connecting a dedicated test account.

## Prompt-free Keychain operation

The native helper disables Keychain interaction before runtime reads, restores the prior interaction setting afterward, and fails closed if the keychain is locked, the item is missing, or the helper lacks access. The helper source now exposes only noninteractive `read` and `check` modes; it has no permission-changing setup mode. A missing/unapproved helper is a configuration error, not a reason to start an interactive retry.

Keep the helper path stable. Rebuilding or replacing its executable can require explicit reauthorization; runtime must still fail without a prompt. If the login keychain locks after logout/restart, unlock it through macOS when appropriate. CivicMesh does not store your login password, automatically unlock the keychain, change global lock settings, or give all applications access. An unattended server needs a separately reviewed service identity/secret-store deployment.

The helper uses Apple's legacy file-keychain APIs for compatibility with the existing login-keychain item. These APIs are deprecated; migration to a signed application using modern Keychain APIs remains maintenance work. The local ad-hoc signature is not a production signing/distribution identity. Processes running as the same OS user remain inside the documented trust boundary.

The live checks on November 12 used the already-authorized local helper binary. Its runtime read path was not rebuilt or replaced during verification, avoiding another signing-authorization prompt. The simplified source removes the unsuccessful setup modes; it was syntax-checked separately. Rebuilding changes the executable identity and may require a new administrator grant. OAuth uses neither this binary nor Keychain.
