export const organizations = [
  { id: 'harbor', name: 'Harbor Pantry', service: 'Pantry boxes', zone: 'Alameda', capacity: 12 },
  { id: 'garden', name: 'Island Garden Collective', service: 'Produce and pantry boxes', zone: 'Alameda', capacity: 60 },
  { id: 'kitchen', name: 'Community Table Kitchen', service: 'Prepared meals', zone: 'Alameda', capacity: 80 },
  { id: 'wheels', name: 'Neighbor Wheels', service: 'Transport support', zone: 'Alameda', capacity: 8 },
  { id: 'bridge', name: 'Bridge Food Hub', service: 'Cold storage and pantry boxes', zone: 'Alameda', capacity: 25 },
  { id: 'east', name: 'East Bay Mutual Aid', service: 'Pantry boxes', zone: 'Oakland', capacity: 100 }
];

export function seedRecords(now) {
  const hour = 3_600_000;
  const offer = (id, owner, quantity, overrides = {}) => ({
    id, kind: 'offer', owner, category: 'pantry_boxes', unit: 'box', quantity,
    reserved: 0, fulfilled: 0, zone: 'Alameda', visibility: 'network', status: 'open',
    availableFrom: now - hour, availableUntil: now + 72 * hour,
    observedAt: now, expiresAt: now + 72 * hour, revision: 1,
    source: { provider: 'mock-airtable', recordId: `rec_${id}`, baseId: `base_${owner}` },
    ...overrides
  });
  return [
    offer('offer-garden', 'garden', 60),
    offer('offer-kitchen', 'kitchen', 80, { category: 'prepared_meals', unit: 'meal' }),
    offer('offer-wheels', 'wheels', 8, { category: 'transport', unit: 'trip' }),
    offer('offer-bridge', 'bridge', 25),
    offer('offer-east', 'east', 100, { zone: 'Oakland' }),
    offer('offer-expired', 'garden', 200, { availableFrom: now - 2 * hour, availableUntil: now - hour, expiresAt: now - hour }),
    offer('offer-private', 'garden', 500, { visibility: 'private' }),
    offer('offer-stale', 'bridge', 90, { observedAt: now - 8 * 24 * hour })
  ];
}
