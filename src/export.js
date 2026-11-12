import { Mesh } from './domain.js';
const mesh = new Mesh();
try {
  const actor = process.argv[2]; mesh.actor(actor);
  const state = mesh.snapshot(actor);
  // Owned records and participant workflows only. Never export connection credentials,
  // private provider fields, person records, other organizations' inventory or approvals.
  console.log(JSON.stringify({ schemaVersion: 'civicmesh/0.1', organization: state.organizations.find(o => o.id === actor),
    exportedAt: Date.now(), items: state.items.filter(i => i.owner === actor), matches: state.matches, referrals: state.referrals,
    events: state.events }, null, 2));
} finally { mesh.close(); }
