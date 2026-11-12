import { Mesh } from './domain.js';
// Isolated in-memory demo: never mutates the console's persistent database.
const mesh = new Mesh(':memory:');
try {
  const now = Date.now();
  const need = mesh.createItem('harbor', 'need', { category: 'pantry_boxes', unit: 'box', quantity: 40,
    zone: 'Alameda', availableFrom: now + 24 * 3_600_000, availableUntil: now + 28 * 3_600_000 }, 'demo-need');
  console.log('1. Harbor requests 40 boxes.');
  const candidates = mesh.findMatches('harbor', need.id);
  console.log('2. Candidates:', JSON.stringify(candidates, null, 2));
  const match = mesh.propose('harbor', need.id, 'offer-garden', 'demo-match');
  mesh.approve('harbor', match.id); mesh.approve('garden', match.id);
  console.log('3. Simulated humans approve for Harbor and Garden.');
  mesh.accept('garden', match.id, 'demo-accept');
  mesh.setConnection('harbor', 'slack', 'offline');
  mesh.flush('harbor');
  console.log('4. Handoff accepted; Harbor Slack delivery fails visibly.');
  mesh.setConnection('harbor', 'slack', 'connected'); mesh.flush('harbor'); mesh.flush('garden');
  mesh.complete('harbor', match.id, 'demo-complete'); mesh.flush('harbor'); mesh.flush('garden');
  console.log('5. Retry delivered once. Handoff fulfilled.');
  console.log(JSON.stringify({ match: mesh.match('harbor', match.id), messages: mesh.snapshot('harbor').messages,
    airtableOutcomes: mesh.snapshot('garden').writebacks }, null, 2));
} finally { mesh.close(); }
