// Both the desk and companion use the same counting rules. A companion
// supplies only its scoped activity rows. Staff totals use the full journal.
const counts=local=>({
  requests:0,draft:0,proposed:0,held:0,committed:0,fulfilled:0,expired:0,canceled:0,rejected:0,
  uncertain:0,elapsed:0,noReport:0,disputed:0,accepted:0,declined:0,collected:0,received:0,
  missed:0,resolved:0,signedShortfalls:0,...(local?{blocked:0,localCounts:0,localShortfalls:0}:{})
});
const tasks=()=>({total:0,open:0,waiting:0,overdue:0,done:0,onTime:0,canceled:0});
export function inPeriod(time,{from,until}){
  return (from===undefined||time>=from)&&(until===undefined||time<until);
}

function measure(row,local){
  const cases=counts(local);
  const units={requestedUnits:row.quantity,committedUnits:0,fulfilledUnits:0};
  cases.requests=1;
  cases[row.status]=1;
  if(row.status==='committed')units.committedUnits=row.quantity;
  if(row.status==='fulfilled')units.fulfilledUnits=row.quantity;
  if(row.elapsed)cases.elapsed=1;
  const active=row.history.filter(r=>r.current);
  // Multiple issuers may confirm the same outcome. Conflicting quantities
  // and competing corrections have no agreed amount and remain separate.
  if(row.disputed)cases.disputed=1;
  else if(!active.length)cases.noReport=1;
  else for(const r of active){
    cases[r.outcome]=1;
    if(['collected','received','accepted'].includes(r.outcome)){
      units.signedUnits=r.quantity;
      units.signedMissingUnits=row.quantity-r.quantity;
      if(units.signedMissingUnits>0)cases.signedShortfalls=1;
    }
  }
  if(local){
    if(row.workflow?.blocker)cases.blocked=1;
    const count=row.workflow?.count;
    if(count){
      cases.localCounts=1;
      units.countedUnits=count.quantity;
      units.localMissingUnits=row.quantity-count.quantity;
      if(units.localMissingUnits>0)cases.localShortfalls=1;
    }
  }
  return {cases,units};
}

export function summarize({profiles,rows,filters={},at,local=true,followups}){
  const staff=followups!==undefined;
  const direction=filters.direction??'outgoing';
  const includeTasks=staff&&direction!=='incoming';
  const includeLocal=local&&direction!=='incoming';
  const plugins=profiles.filter(p=>!filters.profile||filters.profile===p.id)
    .map(p=>({profile:p.id,...counts(includeLocal),...(includeTasks?{tasks:tasks()}:{})}));
  const byId=new Map(plugins.map(p=>[p.profile,p]));
  const byCategory=new Map();
  for(const p of profiles)if(byId.has(p.id))for(const r of p.resources)
    byCategory.set(r.category,{profile:p.id,unit:r.unit,label:r.label});
  const totals=counts(includeLocal),resources=new Map();
  for(const row of rows){
    const side=row.direction??'outgoing';
    const spec=byCategory.get(row.category);
    if(!spec||spec.unit!==row.unit||!inPeriod(row.from,filters)||direction!=='both'&&direction!==side)continue;
    const {cases,units}=measure(row,includeLocal&&side==='outgoing');
    const key=side+'/'+row.category;
    if(!resources.has(key))resources.set(key,{...spec,category:row.category,direction:side});
    const resource=resources.get(key),plugin=byId.get(spec.profile);
    for(const [metric,value] of Object.entries(cases)){
      totals[metric]+=value;
      plugin[metric]+=value;
      resource[metric]=(resource[metric]??0)+value;
    }
    for(const [metric,value] of Object.entries(units))resource[metric]=(resource[metric]??0)+value;
  }
  if(includeTasks){
    totals.tasks=tasks();
    for(const t of followups){
      if(!inPeriod(t.dueAt,filters))continue;
      const relevant=[...new Set(t.profiles)].filter(id=>byId.has(id));
      if(!relevant.length)continue;
      // A pair-wide task appears in each relevant plugin, once overall.
      for(const bucket of [totals.tasks,...relevant.map(id=>byId.get(id).tasks)]){
        bucket.total++;
        bucket[t.state]++;
        if(['open','waiting'].includes(t.state)&&t.dueAt<=at)bucket.overdue++;
        if(t.state==='done'&&t.changedAt<=t.dueAt)bucket.onTime++;
      }
    }
  }
  return {format:'civicmesh-operations/1',scope:staff?'organization':'grant',at,
    filters:{...filters,direction},totals,plugins,resources:[...resources.values()]};
}
