# Independent meal apps

These four local pilots run outside the CivicMesh dashboard. Each has a separate URL, a fresh in-memory SQLite database, its own session cookie and a private team code. The source shares a small web server and rendering helpers. The apps never load into the node or register as plugins.

| App | Run from the repository root with Node 24 | Try it |
| --- | --- | --- |
| [Last Plate](pickup/) | `node independent-apps/server.mjs pickup` | [Reserve surplus meals](http://127.0.0.1:4281/) |
| [Tablemates](restaurant/) | `node independent-apps/server.mjs restaurant` | [Join a restaurant table](http://127.0.0.1:4282/) |
| [Porchlight](hosted/) | `node independent-apps/server.mjs hosted` | [Practice hosting a dinner](http://127.0.0.1:4283/) |
| [Meal Drop](prepaid/) | `node independent-apps/server.mjs prepaid` | [Prepay for a fixed meal with demo credit](http://127.0.0.1:4284/) |

Start one app. Open the printed address. Use the team code only on the matching local team page. Choose **Lock team access** when finished. Stop with Ctrl-C to discard practice records, codes and sessions. Times follow the computer running the server. Standalone practice requires no npm install, provider account, CivicMesh node or network connection.

## Scope

Use fictional data on a trusted local computer. Only sample menus, areas and event times are available. Browser sessions represent demo participants. Anyone who controls the terminal can see the team code. These pilots have no durable accounts, payment processing, identity verification, delivery service, emergency response or live address exchange. Do not expose the ports publicly or use them to arrange real meetings.

## Optional organization handoff

Public reservations stay in the app. A team member can submit a separate request for additional meals or seats. The guest never receives the node credential, supplier identity, or an app-wide request list. Requests never automatically increase a listing’s capacity.

This option requires a CivicMesh node with the exclusive `request` scope. The older portable-apps baseline may lack that scope. If **Requests only** is unavailable, leave the integration off. Do not substitute a staff token. Use only disposable synthetic nodes in this pilot.

1. In the organization desk, issue one standalone **Requests only** grant per app. Select the allowed partners. Use separate Food grants for Last Plate and Meal Drop and distinct Gather grants for restaurant and hosted dinners. Use separate partner lists where matches must stay apart. Use separate nodes and source audiences for separate trust boundaries.
2. In the app process only, set `CIVICMESH_NODE_URL` to the authorized node’s HTTP loopback address and set the appropriate secret in private environment settings. Use `PICKUP_REQUEST_TOKEN`, `RESTAURANT_REQUEST_TOKEN`, `HOSTED_REQUEST_TOKEN` or `PREPAID_REQUEST_TOKEN`. Never place credentials in files, URLs or chat. Restart the app.
3. Unlock the team page, open **Request separate partner capacity** on a future event, select a quantity and submit. The request contains a random retry key and only resource, unit, quantity, service area and time window. The program uses the synthetic Alameda service area.
4. Check progress on the organization desk. An uncertain submission can be retried on the same event with the same key during that run. Before restarting the app, reconcile any outstanding requests on the desk. Restarting resets local retry information and leaves the node journal intact.

The node applies both organizations’ filters and requires staff approval. No app can approve, publish or browse supplier inventory through this connection.

## QA

Run `node --test --test-concurrency=1 independent-apps/pilot.test.mjs independent-apps/prepaid/meal.test.mjs` with Node 24. The tests use disposable databases, local HTTP forms and a simulated partner connection. They cover independent sessions, booking limits, prepaid balances, group minimums, refunds, cancellations, code redemption, invitation consent, reporting, same-origin forms, staff access and safe retries. The checks are local functional and permission tests. They do not certify production security or in-person safety.
