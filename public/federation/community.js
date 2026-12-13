import {allocation,crew} from './harvest.js';

const options=items=>items.map(v=>[v,v]);
function section(root,el,title){
  const box=el('details');
  box.append(el('summary',title));root.append(box);return box;
}
function formAction(form,el,label,action,send,data){
  const submit=el('button',label);submit.dataset.permission=action;form.append(submit);
  form.onsubmit=e=>{e.preventDefault();send({action,...data()});};
}

export function renderUpdates(root,state,profile,{el,button,field,send}){
  const app=profile.id;
  const row=state.updates.rows.find(r=>r.id===app);
  const box=section(root,el,'Profile updates · '+app+' · '+(row?.version??'bundled'));
  const act=(label,action,data)=>button(label,()=>send({action,app,...data}),action);
  if(row?.warning)box.append(el('p',row.warning,'warning'));
  if(row?.rollback)box.append(act('Restore previous profile','update-rollback',{digest:row.digest}));
  if(!state.updates.configured){
    box.append(el('p','Set CIVICMESH_STEWARD_KEY to a verified release public key to review signed packages.'));
    return;
  }
  if(row?.version)box.append(act(row.share?'Stop sharing':'Share active profile with trusted peers','update-share',{digest:row.digest,enabled:!row.share}));
  for(const peer of state.peers)box.append(act('Check '+peer+' for '+app,'update-fetch',{peer}));
  const file=field(box,'Profile JSON file','file',undefined,{required:false});
  const manifest=field(box,'Signed release manifest','file',undefined,{required:false});
  const message=el('p');message.setAttribute('role','status');
  box.append(button('Verify and preview',async()=>{
    try{
      const source=file.files[0],signature=manifest.files[0];
      if(!source||!signature||source.size>12000||signature.size>4096)throw Error();
      const bundle={text:await source.text(),record:JSON.parse(await signature.text())};
      await send({action:'update-stage',app,bundle});
    }catch{message.textContent='Select a small profile and its signed JSON manifest.';}
  },'update-stage'),message);
  if(row?.staged){
    const p=row.staged;
    box.append(el('h3','Verified candidate · '+p.version),el('code',p.digest));
    for(const [i,item] of p.profile.resources.entries())box.append(el('p',item.category+' · '+profile.resources[i].label+' → '+item.label));
    box.append(act('Approve local update','update-apply',{digest:p.digest}));
  }
}

// Relative positions on a local longitude/latitude grid. No external tiles or tracking.
function map(box,points,el){
  if(!points.length){box.append(el('p','No approved locations. Refresh partners or share a meeting point.'));return;}
  const svg=(tag,attrs)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  };
  const canvas=svg('svg',{viewBox:'0 0 600 280',role:'img','aria-label':'Approved meeting points. North is up. Numbered locations are listed below.'});
  const xs=points.map(p=>p.lon),ys=points.map(p=>p.lat);
  const cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
  const ratio=Math.cos(cy*Math.PI/180);
  const scale=Math.min(520/Math.max(.001,(Math.max(...xs)-Math.min(...xs))*ratio),200/Math.max(.001,Math.max(...ys)-Math.min(...ys)));
  canvas.append(svg('rect',{width:600,height:280,fill:'#e7eddf',rx:14}));
  for(let i=20;i<600;i+=40)canvas.append(svg('path',{d:'M'+i+' 0v280 M0 '+i+'h600',stroke:'#cedbcf'}));
  box.append(canvas);
  const label=(x,y,text)=>{const t=svg('text',{x,y,fill:'white','text-anchor':'middle','font-size':17});t.textContent=text;canvas.append(t);};
  for(const [i,p] of points.entries()){
    const x=300+(p.lon-cx)*scale*ratio,y=140-(p.lat-cy)*scale;
    canvas.append(svg('circle',{cx:x,cy:y,r:16,fill:'#225942'}));label(x,y+6,i+1);
    const link=el('a',(i+1)+' · '+p.id+' · '+p.zone+' · '+p.lat+', '+p.lon);
    link.href='https://www.openstreetmap.org/?mlat='+p.lat+'&mlon='+p.lon+'#map=15/'+p.lat+'/'+p.lon;
    link.referrerPolicy='no-referrer';
    box.append(link,el('p',p.stock));
  }
}

export function renderCommunity(root,s,{el,button,field,can,send,api,now,date,localTime}){
  const data=s.community,areas=s.profile?.areas??[];
  const act=(label,action,values)=>button(label,()=>send({action,...values}),action);
  const food=s.catalog.find(p=>p.id==='food').resources;
  const isFood=o=>food.some(r=>r.category===o.category&&r.unit===o.unit);
  const directory=section(root,el,'Community map and referrals');
  directory.append(el('p','Refresh for approved points, harvests and introductions. Stock uses the last signed inventory refresh. Map links open OpenStreetMap.'));
  const points=[];
  if(data.point)points.push({...data.point,id:s.node,stock:'Your approved meeting point'});
  for(const peer of s.peers){
    if(can('community-read'))directory.append(act('Refresh community · '+peer,'community-read',{peer}));
    if(can('sync'))directory.append(act('Refresh stock · '+peer,'sync',{peer}));
  }
  for(const p of data.peers){
    const snapshot=s.availability.find(a=>a.owner===p.id&&a.trusted&&!a.stale&&a.validUntil>now());
    const stock=snapshot?.offers.filter(o=>isFood(o)&&o.remaining&&o.availableFrom<=now()&&o.availableUntil>now());
    if(p.point)points.push({...p.point,id:p.id,stock:snapshot?
      (stock.map(o=>o.remaining+' '+o.unit+' · '+o.zone).join(', ')||'No available food')+' · refresh by '+date(snapshot.validUntil):'Refresh inventory'});
    if(can('partner-inspect'))for(const card of p.cards){
      const input=el('textarea');input.readOnly=true;input.value=JSON.stringify(card);
      input.setAttribute('aria-label','Referral for '+card.id);
      directory.append(el('p',card.name+' via '+p.id+' · copy to Partner directory and independently verify the fingerprint.'),input);
    }
  }
  map(directory,points,el);
  if(can('community-directory')){
    const input=el('textarea'),results=el('div');
    input.setAttribute('aria-label','Optional directory of signed invitations (JSON array)');
    input.oninput=()=>results.replaceChildren();
    directory.append(el('p','Optional directory · paste an array of signed invitations.'),input,button('Inspect directory',async()=>{
      const cards=input.value;
      try{
        const result=await api({action:'community-directory',cards});
        if(input.value!==cards)return;
        results.replaceChildren(el('p',result.cards.length+' candidates · inspect each separately in Partner directory.'));
        for(const card of result.cards){
          const value=el('textarea');value.readOnly=true;value.value=JSON.stringify(card);
          value.setAttribute('aria-label','Invitation for '+card.id);
          results.append(el('p',card.name),value);
        }
      }catch{results.replaceChildren(el('p','Check signatures, duplicates and expiration.'));}
    },'community-directory'),results);
  }
  if(can('community-location')&&areas.length){
    const form=el('form');
    const zone=field(form,'Service area',options(areas));
    const lat=field(form,'Public meeting latitude','number',data.point?.lat,{min:-90,max:90,step:'any'});
    const lon=field(form,'Public meeting longitude','number',data.point?.lon,{min:-180,max:180,step:'any'});
    formAction(form,el,'Share point with trusted partners','community-location',send,()=>({point:{zone:zone.value,lat:+lat.value,lon:+lon.value}}));
    directory.append(form);
    if(data.point)directory.append(act('Withdraw point','community-location',{point:null}));
  }
  if(can('community-introduce')&&s.peers.length){
    const form=el('form'),peer=field(form,'Introducing partner',options(s.peers));
    const card=el('textarea');card.required=true;card.setAttribute('aria-label','Your own signed HTTPS invitation');
    form.append(el('p','Paste your own signed HTTPS invitation. This partner may pass it to its trusted peers until expiry.'),card);
    formAction(form,el,'Authorize referral','community-introduce',send,()=>({peer:peer.value,card:card.value}));
    directory.append(form);
  }
  const splits=section(root,el,'Divide surplus among pantries');
  splits.append(el('p','Refresh partner needs first. Each share becomes a separate offer requiring the pantry’s request and staff approval. Earlier deadlines come first.'));
  for(const lot of s.ownOffers.filter(o=>isFood(o)&&o.visibility==='private'&&o.source.provider==='local-operator'&&o.remaining===o.quantity&&o.remaining>0)){
    if(data.divisions.some(d=>d.id===lot.id))continue;
    const rows=allocation(lot,s.board.feeds,now());
    if(rows.length<2)continue;
    splits.append(el('strong',lot.category+' · '+lot.id),el('p',rows.map(r=>r.peer+' · '+r.quantity+' '+lot.unit).join(' / ')));
    if(can('community-divide'))splits.append(button('Approve division',()=>{
      if(confirm('Create these partner offers and reduce the original lot?'))send({action:'community-divide',id:lot.id,revision:lot.revision,rows});
    },'community-divide'));
  }
  for(const division of data.divisions)splits.append(el('p',division.id+' · '+division.parts.map(p=>p.peer+' '+p.quantity).join(' / ')));
  const events=section(root,el,'Harvests, volunteers and transport');
  if(can('community-event')&&areas.length){
    const form=el('form'),kind=field(form,'Site type',options(['garden','orchard','farm']));
    const zone=field(form,'Area',options(areas));
    const start=field(form,'Start','datetime-local',localTime(now()+3600000));
    const end=field(form,'End','datetime-local',localTime(now()+7200000));
    const people=field(form,'Volunteers needed','number',2,{min:1,max:1000});
    const parcels=field(form,'Delivery parcels','number',1,{min:1,max:100000});
    formAction(form,el,'Share harvest with partners','community-event',send,()=>({kind:kind.value,zone:zone.value,start:Date.parse(start.value),end:Date.parse(end.value),people:+people.value,parcels:+parcels.value}));
    events.append(form);
  }
  for(const host of [{id:s.node,events:data.events},...data.peers]){
    for(const event of host.events){
      events.append(el('h3',host.id+' · '+event.kind+' · '+event.zone),el('p',date(event.start)+' – '+date(event.end)+' · '+event.people+' volunteers · '+event.parcels+' parcels'));
      if(host.id!==s.node)continue;
      if(can('community-cancel'))events.append(act('Cancel harvest','community-cancel',{id:event.id}));
      if(event.start<=now())continue;
      events.append(el('p','Confirm individual availability, vehicle and load with providers. Resource drafts require separate approvals.'));
      for(const {offer,category,quantity,unit} of crew(event,s.availability,now())){
        events.append(el('p',category+' · '+quantity+' '+unit+' · '+(offer?.peer??'No current match')));
        if(!offer||!can('prepare'))continue;
        const draft=act('Draft '+category,'prepare',{peer:offer.peer,offerId:offer.id,quantity,key:event.id+'-'+category,window:{from:event.start,until:event.end}});
        draft.dataset.deadline=String(Math.min(event.start,offer.validUntil));events.append(draft);
      }
    }
  }
  if(!can('community-save'))return;
  const saved=section(root,el,'Offline requests · '+data.offline.length);
  saved.append(el('p','Save a local plan while partners are unreachable. Recheck after reconnecting. A matching lot becomes a draft only.'));
  for(const item of data.offline){
    saved.append(el('p',item.peer+' · '+item.quantity+' '+item.unit+' · '+item.zone+(item.conflict?' · Lot changed. Review before replacing.':'')),
      act('Recheck and draft','community-review',{id:item.id}),act('Discard saved plan','community-discard',{id:item.id}));
  }
  for(const snapshot of s.availability.filter(a=>a.trusted)){
    for(const o of snapshot.offers.filter(o=>isFood(o)&&o.remaining>0&&o.availableUntil>now())){
      const form=el('form'),qty=field(form,snapshot.owner+' · '+o.category+' · '+o.zone+' · cached '+o.remaining+' '+o.unit,'number',1,{min:1,max:o.remaining});
      formAction(form,el,'Save locally','community-save',send,()=>({peer:snapshot.owner,offerId:o.id,revision:o.revision,quantity:+qty.value}));
      saved.append(form);
    }
  }
}
