import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {domains} from '../../apps/domains.js';
import {fingerprint} from '../federation/protocol.js';
import {profileSchema} from './contract.js';
import manifest from './policies.json' with {type:'json'};

export const outcomeKind=z.enum(['collected','received','missed','accepted','declined','resolved']);
export const relationshipKind=z.enum(['co_required','follow_up']);
const reviewed=z.object({
  contract:z.literal('civicmesh-policy/1'),version:z.number().int().positive(),
  profileVersion:z.number().int().positive(),
  legacyRestricted:z.array(z.string()),
  relationships:z.array(relationshipKind).nonempty(),
  vocabularies:z.record(z.string(),z.array(outcomeKind).nonempty()),
  profiles:z.record(z.string(),z.string())
}).strict().parse(manifest);

const shape=p=>fingerprint(p.resources.map(({category,unit})=>[category,unit]));
const byResource=new Map();
const byProfile=new Map();
export const catalog=[...domains.keys()].map(id=>{
  const profile=profileSchema.parse(JSON.parse(readFileSync(new URL('../../profiles/'+id+'.json',import.meta.url),'utf8')));
  const outcomes=reviewed.vocabularies[reviewed.profiles[id]];
  if(profile.id!==id||profile.version!==reviewed.profileVersion||!Array.isArray(outcomes))
    throw Error('Missing reviewed policy for '+id);
  const policy={contract:reviewed.contract,version:reviewed.version,profile:id,profileVersion:profile.version,
    resourcesHash:shape(profile),outcomes,relationships:reviewed.relationships};
  byProfile.set(id,policy);
  for(const {category,unit} of profile.resources){
    if(byResource.has(category))throw Error('Ambiguous profile resource');
    byResource.set(category,{unit,policy});
  }
  return profile;
});

export function grantPolicy(profile){
  const policy=byProfile.get(profile.id);
  // Keep independent v1 extensions usable, without aliasing a built-in profile.
  if(!policy && profile.resources.every(r=>r.category.startsWith(profile.id+':')&&!byResource.has(r.category)))
    return {contract:reviewed.contract,version:0,profile:profile.id,profileVersion:profile.version,
      resourcesHash:shape(profile),outcomes:outcomeKind.options,relationships:[]};
  if(!policy||profile.version!==policy.profileVersion||shape(profile)!==policy.resourcesHash)
    throw Error('Use a reviewed profile and resource contract');
  return policy;
}

export function resourcePolicy(terms){
  const entry=byResource.get(terms.category);
  return entry?.unit===terms.unit?entry.policy:undefined;
}

// Keep the pre-policy report vocabulary for grants already in circulation.
// New grants get the reviewed rules. Legacy grants expire within 30 days.
function legacy(policy){
  return policy && {...policy,version:0,
    outcomes:reviewed.legacyRestricted.includes(policy.profile)?policy.outcomes:outcomeKind.options};
}

// Separate local snapshots keep profile policy out of signed peer terms and receipts.
export function pinPolicy(node,terms,grant){
  const current=resourcePolicy(terms);
  const policy=grant?(grant.policy??legacy(current)):current;
  if(policy)node.store.put('reservation_policies',{id:fingerprint(terms),policy});
  return policy;
}
export function reservationPolicy(node,terms){
  const pinned=node.store.get('reservation_policies',fingerprint(terms));
  if(pinned)return pinned.policy;
  const current=resourcePolicy(terms);
  return terms.requester===node.id && node.store.get('app_requests',terms.id)?legacy(current):current;
}
export function policyRef(policy){
  return {profile:policy.profile,profileVersion:policy.profileVersion,version:policy.version,digest:fingerprint(policy)};
}
