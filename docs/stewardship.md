# Stewardship and release checklist

The nonprofit steward maintains the open-source application contracts, compatibility guidance and release signatures. Local administrators decide whom to trust, what to share and when to update. Food remains the reference workflow for all ten profiles.

## Release responsibilities

1. Review changes in the open repository. Record the intended app, release version, source commit, compatibility, operator-visible changes, migration steps and recovery plan. Keep private records, signing keys and credentials outside the checkout.
2. Run `npm run verify` and exercise Food's network tests. Review new permissions, data disclosures and interoperability before publishing.
3. Use a dedicated offline Ed25519 steward key and distribute its public fingerprint through an independently verified channel. Never use a node's operational signing key. Point each participating server's `CIVICMESH_STEWARD_KEY` at its pinned public PEM file and restart it. The default installation ships without an official key.
4. Sign the exact UTF-8 profile file. Publish the file, manifest and release notes together. The example release number is illustrative.

```sh
node scripts/app-release.js sign food 1.1.0 profiles/food.json private.pem food-release.json
node scripts/app-release.js verify food 1.1.0 profiles/food.json public.pem food-release.json
```

The desk accepts data-only profile packages with the same app ID, contract version, resource order, categories and units as the bundled app. This lets a steward change the desk's resource labels while preserving existing commitments. Use increasing three-part numeric release versions. The profile contract version is separate. Code, database and permission changes require a separately reviewed core deployment.

## Update, redistribute and roll back

Under **Profile updates**, select the profile and manifest, or check a trusted peer. The node checks the signed digest with its own pinned key. An administrator reviews the candidate version, digest and resource labels before applying. The active version stays local. Sharing is off unless explicitly enabled for that profile. Peer requests transfer the signed profile directly over the existing authenticated connection. Recipients repeat verification and approval. Arbitrary runtime code is never installed.

Restore the previous profile to undo one application. Applying or rolling back disables sharing. The highest accepted release remains recorded to resist downgraded offers. Publish a newer corrected release to move forward. On a compromised key, stop sharing, remove or replace the pinned key after independent verification and restart. Unverifiable profiles fall back to bundled data. Existing offline copies cannot be remotely recalled.

## Optional organization verification

After independently checking the organization's identity and key ownership, the steward may attest its current signed invitation. This example uses the separately stored steward key.

```sh
node scripts/organization-credential.js issue partner.json private.pem credential.json
node scripts/organization-credential.js verify partner.json public.pem credential.json
```

The credential binds the organization ID, name, signing-key fingerprint and invitation expiry. Paste it alongside the invitation during **Partner directory** inspection. It expires with the invitation. Confirmation of the endpoint and fingerprint remains a local decision. Disconnect an organization locally if trust changes. This pilot provides no centralized revocation service.
