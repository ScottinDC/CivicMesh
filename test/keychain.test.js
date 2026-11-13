import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeychainReader } from '../src/connectors/keychain.js';

test('runtime always uses fixed noninteractive helper, never interactive authorization or shell', async () => {
 let calls=0;
 const read=createKeychainReader({platform:'darwin',run:async(command,args,options)=>{
  calls++; assert.ok(command.endsWith('/data/bin/civicmesh-keychain'));
  assert.deepEqual(args,['read','harbor']); assert.deepEqual(options.env,{});
  assert.equal(options.timeout,5000); assert.equal(options.maxBuffer,4096);
  assert.equal(options.shell,undefined); return {stdout:'patSYNTHETIC_TEST_ONLY'};
 }});
 assert.equal(await read('harbor'),'patSYNTHETIC_TEST_ONLY'); assert.equal(calls,1);
});
test('missing helper, locked keychain and access denial never retry interactively or leak diagnostics',async()=>{
 for(const code of ['ENOENT',3,'ETIMEDOUT']) {
  let calls=0; const read=createKeychainReader({platform:'darwin',run:async()=>{calls++;throw Object.assign(new Error('SECRET_DETAIL'),{code});}});
  await assert.rejects(read('harbor'),e=>/No password prompt/.test(e.message)&&!e.message.includes('SECRET'));
  assert.equal(calls,1);
 }
});
test('invalid organizations and unsupported platforms never invoke helper',async()=>{
 let calls=0;const run=async()=>{calls++;};
 await assert.rejects(createKeychainReader({platform:'darwin',run})('../garden'));
 await assert.rejects(createKeychainReader({platform:'linux',run})('harbor'));
 assert.equal(calls,0);
});
test('invalid credential output is rejected without disclosure',async()=>{
 const read=createKeychainReader({platform:'darwin',run:async()=>({stdout:'PRIVATE_NOT_A_TOKEN'})});
 await assert.rejects(read('harbor'),e=>!e.message.includes('PRIVATE_NOT_A_TOKEN'));
});
