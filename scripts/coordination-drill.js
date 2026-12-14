// One temporary staff desk. The suppliers use signed in-process transport.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {recordReceipt} from '../src/federation/ledger.js';
import {createNodeServer} from '../src/federation/http.js';
import {bootstrapStaff,authenticateStaff,staffAction} from '../src/federation/staff.js';
import {threadAction,staffThreads} from '../src/federation/coordination.js';
import {HOLD_MS} from '../src/federation/protocol.js';

const baseline=process.argv.includes('--baseline');
const rehearse=process.argv.includes('--rehearse');
if(!rehearse&&!process.stdin.isTTY)throw Error('Start the drill in an interactive terminal');
const root=mkdtempSync(join(tmpdir(),'civicmesh-coordination-'));
const nodes={};
let server;
try{
  const configs=['desk','farm','rides','tutors','rooms','shelter','housing'].map((name,n)=>
    loadConfig(initializeOne(root,name,name,19500+n).config));
  let missed=false,offset=-HOLD_MS-10000;
  const open=c=>new FederationNode(c,{clock:()=>Date.now()+offset,transport:async(peer,msg)=>{
    const reply=nodes[peer].receive(msg);
    if(peer==='rides'&&msg.operation==='commit'&&!missed){missed=true;throw Error('Lost reply');}
    return reply;
  }});
  for(const c of configs){
    for(const other of configs)if(other!==c)c.peers[other.id]={publicKey:other.publicKey};
    nodes[c.id]=open(c);
  }
  let desk=nodes.desk;
  const admin=bootstrapStaff(desk,'Drill setup');
  const login=user=>authenticateStaff(desk,'Bearer '+user.credential);
  const user=desk.actorContext.run(login(admin),()=>staffAction(desk,{action:'staff-create',name:'Participant',role:'coordinator'}));
  const staff=fn=>desk.actorContext.run(login(user),fn);
  async function request(peer,category,unit,hold=false){
    const owner=nodes[peer],now=desk.clock();
    owner.publishOffer({id:'sample',category,unit,quantity:2,zone:'Alameda',
      availableFrom:now,availableUntil:now+7200000,visibility:'network'});
    await desk.sync(peer);
    const {id}=desk.prepare(peer,'sample',1,randomUUID());
    desk.approveIntent(id);
    await desk.act(id);
    owner.approveReservation(id);
    await desk.act(id,hold?'status':'coordinate');
    return id;
  }
  const instructor=await request('tutors','skills:expertise','hour');
  const room=await request('rooms','spaces:room','slot',true);
  offset=0;
  const food=await request('farm','pantry_boxes','box');
  const ride=await request('rides','mobility:delivery','parcel');
  const earlier=await request('shelter','housing:emergency_bed','bed');
  recordReceipt(desk,{reservationId:earlier,eventId:randomUUID(),outcome:'declined',quantity:0,unit:'bed'});
  const later=await request('housing','housing:emergency_bed','bed');
  if(!baseline)for(const [first,second,kind] of [[food,ride,'co_required'],[instructor,room,'co_required'],[earlier,later,'follow_up']]){
    staff(()=>threadAction(desk,{action:'thread-link',key:randomUUID(),ids:[first,second],kind,sharedWindow:kind==='co_required'}));
  }
  desk.close();
  desk=nodes.desk=open(configs[0]);
  const rows=staff(()=>staffThreads(desk));
  assert.equal(rows.length,baseline?0:3);
  if(!baseline){
    assert.ok(rows.some(r=>r.flags.partial&&r.flags.uncertain));
    assert.ok(rows.some(r=>r.flags.partial&&r.flags.blocked));
    assert.ok(rows.some(r=>r.flags.priorActive));
  }
  function score(){
    const outgoing=desk.store.all('intents');
    const handoffs=outgoing.map(({id,status,terms})=>({id,status,owner:terms.supplier}));
    const matches=(id,status)=>outgoing.find(i=>i.id===id)?.status===status;
    const passed=missed&&outgoing.length===6&&matches(room,'expired')&&
      [instructor,food,ride,earlier,later].every(id=>matches(id,'committed'))&&
      handoffs.every(h=>nodes[h.owner].store.count('reservations')===1&&nodes[h.owner].store.get('reservations',h.id)?.status===h.status);
    return {passed,handoffs};
  }
  assert.equal(score().passed,false);
  if(rehearse){
    await desk.act(ride,'status');
    await desk.act(room,'status');
    assert.equal(score().passed,true);
    console.log('Automated rehearsal passed ('+(baseline?'separate records':'linked records')+').');
  }else{
    ({server}=createNodeServer(configs[0],{node:desk,oauth:null}));
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    console.log('http://127.0.0.1:'+server.address().port,user.credential);
    console.log('Facilitator commands: score or quit.');
    const lines=createInterface({input:process.stdin,output:process.stdout});
    process.once('SIGTERM',()=>lines.close());
    lines.once('SIGINT',()=>lines.close());
    for await(const line of lines){
      if(line.trim()==='quit')break;
      if(line.trim()==='score')console.log(score());
    }
  }
}finally{
  if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  for(const n of Object.values(nodes))n.close();
  rmSync(root,{recursive:true,force:true});
}
