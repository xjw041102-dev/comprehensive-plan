import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {gzipSync} from 'node:zlib';
import worker from '../cloud/worker.mjs';
import {emptyPlan} from '../cloud/plan-tools.mjs';

// Exercise the public Worker routes with a fresh in-memory snapshot, never a configured D1 instance.
function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec(readFileSync(new URL('../cloud/schema.sql',import.meta.url),'utf8'));
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      let values = [];
      return {
        bind(...params) { values=params.map(p=>p instanceof ArrayBuffer ? new Uint8Array(p) : p); return this; },
        first() { return stmt.get(...values); },
        run() { return {meta:stmt.run(...values)}; }
      };
    },
    batch(ops) {
      sql.exec('BEGIN');
      try { const result=ops.map(op=>op.run()); sql.exec('COMMIT'); return result; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    }
  };
  if (!crypto.subtle.timingSafeEqual) {
    crypto.subtle.timingSafeEqual = timingSafeEqual;
    t.after(()=>{delete crypto.subtle.timingSafeEqual;});
  }
  const owner = randomBytes(32).toString('hex');
  const env = {DB:db, PLAN_SYNC_KEY:owner, PLAN_STORAGE_KEY:randomBytes(32).toString('hex')};
  const backup = emptyPlan();
  backup.data.daily_records['2025-02-10'] = {
    tasks:[{text:'提交展览海报',completed:true,id:'unrelated'}, {text:'保密的预算',completed:false}],
    notes:'不应出现在结果里',review:{newClassmates:'不应出现的姓名',notes:'展览备注'}
  };
  sql.prepare("INSERT INTO plan_snapshot VALUES(1,71,?,'fixture')").run(gzipSync(JSON.stringify(backup)));
  const send = async (path, data, token) => {
    const r = await worker.fetch(new Request('https://plan.invalid'+path,{
      method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(data)
    }),env);
    assert.match(r.headers.get('Cache-Control'),/no-store/);
    return {status:r.status,data:await r.json()};
  };
  const manage = async body => (await send('/api/assistant/manage',body,owner)).data;
  const rpc = (token, method, params={}) => send('/mcp',{jsonrpc:'2.0',id:1,method,params},token);
  const invoke = (token, tool, args) => send('/api/assistant',{tool,arguments:args},token);
  const state = () => sql.prepare('SELECT * FROM plan_snapshot').get();
  return {manage, rpc, invoke, state, owner};
}
const name = 'plan_search_history';
const args = {query:'展览',until:'2025-02-17',days:10};

test('read scope: HTTP and MCP return identical, bounded citations and never alter the snapshot',async t=>{
  const {manage,rpc,invoke,state} = fixture(t);
  const {token} = await manage({action:'enable',scope:'read'});
  const prior = state();
  const init = await rpc(token,'initialize',{protocolVersion:'2025-06-18'});
  assert.equal(init.data.result.serverInfo.version, '0.4.0');
  const list = (await rpc(token,'tools/list')).data.result.tools;
  assert.deepEqual(list.map(t=>t.name),['plan_status','plan_read',name]);
  const http = await invoke(token,name,args);
  const mcp = (await rpc(token,'tools/call',{name,arguments:args})).data.result;
  assert.equal(http.status,200);
  assert.equal(mcp.isError,false);
  assert.deepEqual(JSON.parse(mcp.content[0].text),http.data);
  assert.equal(http.data.revision,71);
  assert.equal(http.data.results[0].ref,'2025-02-10#1');
  assert.doesNotMatch(JSON.stringify(http.data),/不应出现|展览备注|保密|unrelated/);
  assert.equal((await invoke(token,'plan_propose',{revision:71,changes:[]})).status,403);
  assert.equal((await rpc(token,'tools/call',{name:'plan_propose'})).data.error.code,-32602);
  assert.deepEqual(state(),prior);
  assert.equal((await manage({action:'inspect'})).pending,null);
});

test('search rejects invalid fields, owner credentials in assistant tools and revoked access',async t=>{
  const {manage,rpc,invoke,owner}=fixture(t);
  const {token}=await manage({action:'enable',scope:'read'});
  assert.equal((await invoke(owner,name,args)).status,401);
  for (const other of [{limit:20},{days:400},{includeReview:true},{query:' '},{until:'2025-02-30'}]) {
    const invalid = {...args,...other};
    assert.equal((await invoke(token,name,invalid)).status,400);
    assert.equal((await rpc(token,'tools/call',{name,arguments:invalid})).data.result.isError,true);
  }
  await manage({action:'revoke'});
  assert.equal((await rpc(token,'tools/list')).status,401);
  assert.equal((await invoke(token,name,args)).status,401);
});

test('draft connection: a search preserves the pending proposal and does not include unapproved work',async t=>{
  const {manage,rpc,invoke,state}=fixture(t);
  const {token} = await manage({action:'enable',scope:'draft'});
  assert.equal((await rpc(token,'tools/list')).data.result.tools.length,4);
  const changes = [{kind:'add_task',date:'2025-02-11',text:'展览草案待审批'}];
  const pending = (await invoke(token,'plan_propose',{revision:71, changes})).data;
  assert.equal(pending.state,'pending');
  const prior = state();
  const result = await invoke(token,name,args);
  assert.equal(result.data.total,1);
  assert.doesNotMatch(JSON.stringify(result.data),/待审批/);
  assert.equal((await manage({action:'inspect'})).pending.id,pending.id);
  assert.deepEqual(state(),prior);
  await manage({action:'approve',id:pending.id,revision:71});
  const after = await invoke(token,name,args);
  assert.equal(after.data.revision,72);
  assert.equal(after.data.total,2);
});
