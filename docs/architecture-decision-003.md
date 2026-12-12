# ADR 003: Organization-owned Airtable OAuth

Status: accepted direction; local pilot implemented. November 12, 2026.

Manual PAT and Keychain setup proved too difficult for ordinary staff. The user authorized a dashboard Connect Airtable flow while retaining independent organization nodes.

Each node owns its OAuth registration configuration, callback, consent state, encrypted credential vault and approved field mapping. There is no shared CivicMesh authorization service. The existing local operator gate controls connection management; OAuth authenticates provider access, not staff roles. Airtable remains the operational source of record. The node stores only credentials and coordination configuration; preview rows do not enter its inventory or peer network.

Request `data.records:read` and `schema.bases:read`, enabling friendly table/field selection without writes. Require provider consent and encourage a dedicated-base grant. Enforce selected resource IDs and the six-field inventory projection in the adapter. Browser connection management is not available as an AI tool.

Reuse the same adapter in the dashboard and node's MCP entry point. In the OAuth path it executes in the node process, with filesystem locks coordinating refresh across processes. The earlier PAT path retains its dedicated stdio MCP child. This revises ADR 002's universal child-process diagram for OAuth only; independent MCP entry points and optional Activepieces are unchanged. Neither implementation is an OS security boundary.

The local-development vault uses AES-GCM and an owner-only key file to avoid interactive password prompts. This trades Keychain-backed protection for a portable node-local store; same-user compromise and combined key/vault backups remain risks. Individual node-local staff controls are implemented. Production deployments still need managed secrets, production identity/MFA, HTTPS hosting and deployment-specific security review. No platform-wide token service is introduced to hide these administrator responsibilities.

Disconnect invalidates local authorization generations and discards late results. Airtable provider revocation remains a separate user action because there is no dedicated OAuth revocation endpoint. Live OAuth registration/consent verification is separate from the successfully completed PAT tests.

At this decision's date, blockchain, broader peer discovery, operational imports, automated publication, live writes and additional providers were deferred. A later [provider-neutral file-export path](file-export.md) adds reviewed local import without changing this OAuth preview or providing automated provider synchronization. Setup, security boundaries and verification are in [the OAuth guide](airtable-oauth.md).

The [November 16, 2026 scoped security review](verification.md#airtable-oauth-vault-and-keychain-security-scan--november-16-2026) found no reportable vulnerabilities at `3a72d52`. Individual node-local staff roles are implemented. This review does not verify live OAuth interoperability, the installed Keychain helper or production deployment, and does not change this architectural decision.
