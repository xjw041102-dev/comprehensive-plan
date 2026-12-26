import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {timingSafeEqual,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {storage} from './storage.mjs';
import worker from './worker.mjs';
import {emptyPlan} from './plan-tools.mjs';
import {runInThisContext} from 'node:vm';

test('password backup round trip, fresh IV and wrong password rejection',async()=>{
  const vault=runInThisContext(readFileSync(new URL('../site/backup-crypto.js',import.meta.url),'utf8')+'\nPlanVault;');
  const pass=randomBytes(16).toString('hex'),key=await vault.create(pass);
  const data=emptyPlan(),raw=JSON.stringify(data);
  const p=JSON.parse(await vault.seal(key,raw)),q=JSON.parse(await vault.seal(key,raw));
  assert.notEqual(p.payload.iv,q.payload.iv);
  assert.deepEqual(await vault.unseal(await vault.unlock(pass,p.header),p),data);
  await assert.rejects(vault.unlock(pass+'!',p.header));
  p.payload.iv=q.payload.iv;
  await assert.rejects(vault.unseal(key,p));
});
test('database protection binds the exact version, draft ID and key',async()=>{
  const box=await storage(randomBytes(32).toString('hex'));
  const data=await box.seal(Buffer.from('example'),'snapshot/1');
  await assert.rejects(box.open(data,'snapshot/2'));
  const other=await storage(randomBytes(32).toString('hex'));
  await assert.rejects(other.open(data,'snapshot/1'));
  const draft=await box.protectDraft('item','id1');
  assert.equal(await box.readDraft(draft,'id1'),'item');
  await assert.rejects(box.readDraft(draft,'id2'));
});
test('migration, authorization, encrypted proposals, approval and storage key loss',async t=>{
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  sql.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
  const db={
    prepare(query){
      const stmt=sql.prepare(query);let params=[];
      return {bind(...values){params=values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);return this;},
        first(){return stmt.get(...params);},run(){return {meta:stmt.run(...params)};}};
    },
    batch(ops){sql.exec('BEGIN');try{const x=ops.map(o=>o.run());sql.exec('COMMIT');return x;}catch(e){sql.exec('ROLLBACK');throw e;}}
  };
  if(!crypto.subtle.timingSafeEqual){
    crypto.subtle.timingSafeEqual=timingSafeEqual;
    t.after(()=>{delete crypto.subtle.timingSafeEqual;});
  }
  const key=randomBytes(32).toString('hex'),env={DB:db,PLAN_SYNC_KEY:key,PLAN_STORAGE_KEY:randomBytes(32).toString('hex')};
  const plan=emptyPlan();
  sql.prepare("INSERT INTO plan_snapshot VALUES(1,5,?,'now')").run(gzipSync(JSON.stringify(plan)));
  const call=(path,body,token=key)=>worker.fetch(new Request('https://plan.invalid/api/'+path,{
    method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined
  }),env);
  assert.equal((await call('plan',null,'invalid')).status,401);
  const snap=async()=> (await call('plan')).json();
  const body=()=>Buffer.from(sql.prepare('SELECT body FROM plan_snapshot').get().body);
  assert.deepEqual((await snap()).backup,plan);
  assert.equal(body().subarray(0,4).toString(),'CPL1');
  const manage=async data=>(await call('assistant/manage',data)).json();
  const {token}=await manage({action:'enable',scope:'draft'});
  const action=async(tool,args)=>(await call('assistant',{tool,arguments:args},token)).json();
  const date='2026-04-15',item='reserve a demo room';
  const pending=await action('plan_propose',{revision:5,changes:[{kind:'add_task',date,text:item}]});
  assert.equal(pending.state,'pending');
  assert.equal((await snap()).revision,5);
  const stored=sql.prepare('SELECT pending FROM plan_assistant').get().pending;
  assert(stored.startsWith('CPL1:')&&!stored.includes(item));
  const {id}=(await manage({action:'inspect'})).pending;
  assert.equal((await manage({action:'approve',id,revision:5})).state,'approved');
  assert.equal((await snap()).revision,6);
  assert(JSON.stringify(await action('plan_read',{date})).includes(item));
  const last=body();
  env.PLAN_STORAGE_KEY=randomBytes(32).toString('hex');
  assert.equal((await call('plan',{revision:6,backup:plan})).status,503);
  delete env.PLAN_STORAGE_KEY;
  assert.equal((await call('plan')).status,503);
  assert.deepEqual(last,body());
  env.LIMITER={limit:async()=>({success:false})};
  assert.equal((await call('plan')).status,429);
});
