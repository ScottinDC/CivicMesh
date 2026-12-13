import {z} from 'zod';
import {checkRelease} from '../../scripts/app-release.js';
import {profileSchema} from '../app/contract.js';
import {canonical,nodeId} from './protocol.js';
import {readFileSync} from 'node:fs';
import {domains} from '../../apps/domains.js';

const app=z.enum([...domains.keys()]);
const digest=z.string().regex(/^[0-9a-f]{64}$/);
const bundle=z.object({text:z.string().max(12000),record:z.object({
  body:z.object({format:z.literal('civicmesh-release/1'),app,version:z.string().max(32),sha256:digest}).strict(),
  signature:z.string().max(128)}).strict()}).strict();
const action=(name,fields)=>z.object({action:z.literal(name),app,...fields}).strict();
export const updateCommands=[
  action('update-stage',{bundle}),action('update-fetch',{peer:nodeId}),
  action('update-apply',{digest}),action('update-rollback',{digest}),
  action('update-share',{enabled:z.boolean(),digest})
];
function builtin(id){
  app.parse(id);
  return profileSchema.parse(JSON.parse(readFileSync(new URL('../../profiles/'+id+'.json',import.meta.url))));
}
function inspect(node,id,input){
  if(!node.steward)throw Error('Configure a pinned steward public key first');
  const pack=bundle.parse(input);
  const body=pack.record.body;
  checkRelease(Buffer.from(pack.text),id,body.version,node.steward,pack.record);
  const profile=profileSchema.parse(JSON.parse(pack.text)),base=builtin(id);
  const shape=p=>canonical(p.resources.map(({category,unit})=>[category,unit]));
  if(profile.id!==id||shape(profile)!==shape(base)||profile.version!==base.version)
    throw Error('Incompatible resource contract. Review a core upgrade separately.');
  return {version:body.version,digest:body.sha256,profile};
}
function newer(a,b){
  const v=a.split('.').map(Number),w=b.split('.').map(Number);
  if(v.some(n=>!Number.isSafeInteger(n))||!v.some(Boolean))return false;
  for(let i=0;i<3;i++)if(v[i]!==w[i])return v[i]>w[i];
  return false;
}
export function sharedPackage(node,payload){
  const {id}=z.object({id:app}).strict().parse(payload);
  const state=node.store.get('updates',id);
  if(!state?.share||!state.active)throw Error('No shared package');
  inspect(node,id,state.active);
  return state.active;
}
export async function updateAction(node,c){
  const id=c.app;
  let pack=c.bundle;
  if(c.action==='update-fetch'){
    const peerKey=node.keys[c.peer];
    pack=(await node.exchange(c.peer,'app-package',{id})).result;
    if(!peerKey||node.keys[c.peer]!==peerKey)throw Error('Partner changed');
  }
  return node.store.transaction(()=>{
    const s=node.store.get('updates',id)??{id};
    if(pack){
      const info=inspect(node,id,pack);
      if(!newer(info.version,s.highest??'0.0.0'))throw Error('Choose a newer signed version');
      s.staged=pack;
    }else{
      const current=c.action==='update-apply'?s.staged:s.active;
      if(!current||current.record.body.sha256!==c.digest)throw Error('Refresh package review');
      if(c.action==='update-apply'){
        const info=inspect(node,id,current);
        if(!newer(info.version,s.highest??'0.0.0'))throw Error('Version already installed');
        s.previous=s.active??null;s.active=current;s.highest=info.version;s.share=false;delete s.staged;
      }else if(c.action==='update-rollback'){
        if(!Object.hasOwn(s,'previous'))throw Error('No rollback available');
        if(s.previous)inspect(node,id,s.previous);
        s.active=s.previous;delete s.previous;s.share=false;
      }else if(c.action==='update-share'){
        if(c.enabled)inspect(node,id,current);
        s.share=c.enabled;
      }else throw Error('Unexpected update command');
    }
    node.store.put('updates',s);node.audit(c.action,id);
    return {id};
  });
}
export function updateState(node,catalog){
  const rows=[];
  const profiles=catalog.map(base=>{
    const s=node.store.get('updates',base.id);
    if(!s)return base;
    const row={id:base.id,share:s.share,rollback:Object.hasOwn(s,'previous'),digest:s.active?.record.body.sha256};
    rows.push(row);
    try{if(s.staged)row.staged=inspect(node,base.id,s.staged);}catch{row.warning='Candidate signature unavailable';}
    if(!s.active)return base;
    try{
      const active=inspect(node,base.id,s.active);row.version=active.version;
      return active.profile;
    }catch{row.warning='Active package unavailable. Using bundled profile.';return base;}
  });
  return {catalog:profiles,updates:{configured:!!node.steward,rows}};
}
