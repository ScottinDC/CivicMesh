# ADR 002: organization-owned MCP integrations

Status: accepted November 12, 2026. Implements the user's decision to use individual MCP servers and keep Activepieces optional. Extends [ADR 001](architecture-decision-001.md).

## Decision

Each organization retains its own CivicMesh MCP entry point, signing identity, coordination journal and approval authority. Its node may be an MCP client to a local provider server. No shared integration hub, Activepieces instance, credential database or global MCP gateway is required.

Prefer narrowly scoped, individually vetted open-source MCP servers. Evaluate each pinned implementation, transport, dependencies, permissions and maintenance history; MCP compatibility is not security approval. Broad third-party servers may be reused only behind equivalent restrictions. Activepieces remains an optional organization-operated integration backend for visual workflows; it must obey the same connector contract and cannot grant CivicMesh approvals.

For Airtable's first preview we implement a small dedicated stdio server in this repository, using the already pinned MCP SDK and Airtable's documented GET records endpoint. This is a deliberately maintained CivicMesh implementation, not installation or endorsement of the previously evaluated third-party Airtable package. Its small surface avoids shipping unused write/schema/discovery tools or unauthenticated HTTP transport. The tradeoff is that CivicMesh owns its API compatibility, security updates and tests. A future separately distributed open-source package needs an explicit license/release decision; this private repository does not itself establish a public open-source release.

## Placement and limits

AI → organization CivicMesh MCP → fixed local Airtable MCP child → Airtable API.

The optional node tool and standalone preview command return validated, unshared previews. There is no source-to-offer import, database write, shared availability change, polling worker or reservation dependency. Existing mock integrations are unchanged. Real inventory allocation is gated on the reconciliation/freshness and staff identity requirements in the [security contract](live-connector-security.md).

The provider process receives a configuration path and fixed organization ID, not the node's private key/admin token. It loads its credential from macOS Keychain. This is process separation, not an OS security sandbox: use a dedicated service account and do not grant general-purpose AI shell access to that identity. Linux/Windows secret stores are deferred and fail closed.

## Why not require Activepieces CE?

Its recommended [self-host deployment](https://www.activepieces.com/docs/install/options/docker-compose) operates app, worker, PostgreSQL and Redis (documented minimum 2 vCPU/4 GB). That is useful for extensive visual automation, but adds operating and backup responsibilities for every small node. Its [paid-feature documentation](https://github.com/activepieces/activepieces/blob/main/docs/install/configure-operate/enterprise-license.mdx) lists SSO, roles, audit logs and secret managers; CE must not be assumed to supply them.

Individual servers reduce mandatory infrastructure but introduce per-project maintenance risk. Keep versions pinned, review changes, run provider contract tests, and replace abandoned servers behind the same narrow adapter interface. A future Activepieces adapter must meet those same tests, with per-organization credential/data isolation and controlled execution-log retention.

Both choices leave SaaS providers centralized. Neither requires a central CivicMesh authority. Blockchain, live writeback, other live providers and broader peer discovery remain deferred.

## OAuth follow-up

[ADR 003](architecture-decision-003.md) adds per-node OAuth and dashboard field selection. Its shared adapter runs in the node process, while the legacy PAT path retains this ADR’s stdio child. OAuth requests read-only schema access for the picker. No central MCP entry point or credential broker is introduced.
