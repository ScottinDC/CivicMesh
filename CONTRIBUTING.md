# Contributing to CivicMesh

CivicMesh is an independent-node alpha using synthetic data. Contributions that improve the documented handoff workflow, recovery, accessibility, tests, and operator guidance are welcome. Production deployment and real-person data are outside this repository's current validation.

## Before opening an issue

Search existing GitHub issues first. For a bug, include the behavior you expected, what happened, the steps to reproduce it with synthetic data, your Node.js version, and relevant non-sensitive logs. For an idea, describe the operator problem and the smallest useful change. Do not post staff credentials, private keys, provider tokens, case notes, or real client information. Use the private contact route in [SECURITY.md](SECURITY.md) for a suspected vulnerability.

## Make a change

1. Use Node.js 24.x and run `npm ci` from the repository root.
2. Start with `npm run federation:demo` to see the supported independent-node workflow. The older shared-database demo is documented separately in [docs/legacy-demo.md](docs/legacy-demo.md).
3. Keep changes focused. Preserve node ownership, human approval, idempotent reservation IDs, and the synthetic-data boundary. Update the relevant operator guide when behavior changes.
4. Run `npm run verify` and report any test that could not run. Tests need local loopback sockets. For workflow changes, include a test that would fail before the fix.
5. Open a pull request that explains the change, its tests, and any remaining operational risk. Do not include generated `output/`, local node state, credentials, or the untracked source archive/design folders.

Read the [Code of Conduct](CODE_OF_CONDUCT.md) before participating. Contributions are reviewed by the maintainer; opening a pull request does not guarantee inclusion. By submitting a contribution, you confirm that you have the right to submit it under the repository's license and that you have identified any material from another source.
