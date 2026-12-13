import { initializeOne, loadConfig } from './config.js';
import { FederationNode } from './node.js';
import { bootstrapStaff, staffName } from './staff.js';

export function register(root, id, name, port, administrator, partner) {
  const displayName = staffName.parse(administrator);
  const org = initializeOne(root, id, name, port, partner);
  const node = new FederationNode(loadConfig(org.config));
  try {
    const { credential } = bootstrapStaff(node, displayName);
    return { organization: org.name, credential, start: 'npm start -- ' + id,
      desk: 'http://127.0.0.1:' + port, config: org.config };
  } finally { node.close(); }
}
