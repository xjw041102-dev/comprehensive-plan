import {storage,initialize} from './storage.mjs';
import {assistant} from './assistant.mjs';
// One personal instance per database. No public record listing or unauthenticated reads.
const enc = new TextEncoder();
const digest = text => crypto.subtle.digest('SHA-256', enc.encode(text));
const gzip = async bytes => new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const ungzip = async bytes => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
function valid(backup) {
  const d=backup?.data;
  return backup?.format==='comprehensive-plan-public' && backup.version===1 &&
    ['daily_records','weekly_plans','monthly_plans','special_records','config'].every(k=>d?.[k] && typeof d[k]==='object' && !Array.isArray(d[k])) &&
    Array.isArray(d.annual_goals) && Array.isArray(d.reward_log);
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    if(!['/api/plan','/api/assistant','/api/assistant/manage','/mcp'].includes(url.pathname)) return new Response('Not found',{status:404});
    const origin = request.headers.get('Origin');
    const headers = new Headers({'Cache-Control':'private, no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'});
    const reply = (status,data)=>Response.json(data,{status,headers});
    if(origin && origin!==url.origin) {
      if(!/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(origin)) return reply(403,{error:'来源不匹配'});
      headers.set('Access-Control-Allow-Origin',origin);
      headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers','authorization, content-type');
      headers.set('Access-Control-Max-Age','3600');
    }
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if(env.LIMITER){
      const key=request.headers.get('CF-Connecting-IP')||'local';
      const {success}=await env.LIMITER.limit({key});
      if(!success){headers.set('Retry-After','60');return reply(429,{error:'请求较多，请稍后再试'});}
    }
    if(!env.DB || !env.PLAN_SYNC_KEY || env.PLAN_SYNC_KEY.length<32) return reply(503,{error:'云端尚未配置完成'});
    const provided = request.headers.get('Authorization') || '';
    const owner=!!provided && crypto.subtle.timingSafeEqual(await digest(provided),await digest('Bearer '+env.PLAN_SYNC_KEY));
    const ownerOnly=['/api/plan','/api/assistant/manage'].includes(url.pathname);
    if(ownerOnly&&!owner)return reply(401,{error:'请核对同步网址和访问码'});
    try {
      const box=await storage(env.PLAN_STORAGE_KEY);
      const compressed=async (bytes,rev)=>box.seal(await gzip(bytes),'snapshot/'+rev);
      const unpack=async (bytes,rev)=>ungzip(await box.open(bytes,'snapshot/'+rev));
      if(url.pathname!=='/api/plan'){
        return await assistant({req:request,path:url.pathname,db:env.DB,reply,owner,auth:provided,compressed,unpack,box,initialize});
      }
      await initialize(env.DB,box);
      if(request.method==='GET'){
        const head = await env.DB.prepare('SELECT revision,updated FROM plan_snapshot WHERE id=1').first();
        if(!head) return reply(200,{revision:0,backup:null});
        if(url.searchParams.get('since')===String(head.revision)) return reply(200,{...head,unchanged:true});
        const row = await env.DB.prepare('SELECT revision, updated, body FROM plan_snapshot WHERE id=1').first();
        return reply(200,{revision:row.revision,updated:row.updated,backup:await unpack(row.body,row.revision)});
      }
      if(request.method!=='POST') return reply(405,{error:'请求方式无效'});
      if(!request.headers.get('Content-Type')?.startsWith('application/json')) return reply(415,{error:'仅接受 JSON'});
      const limit = 8388608, tooLarge=()=>reply(413,{error:'超过云端容量，请先导出本机 JSON'});
      if(Number(request.headers.get('Content-Length'))>limit) return tooLarge();
      const payload = await request.arrayBuffer();
      if(payload.byteLength>limit) return tooLarge();
      let packet;
      try { packet=JSON.parse(new TextDecoder().decode(payload)); } catch {return reply(400,{error:'格式错误'});}
      if(!Number.isSafeInteger(packet?.revision)||packet.revision<0||!valid(packet.backup)) return reply(400,{error:'无效的计划备份'});
      const bytes=await compressed(enc.encode(JSON.stringify(packet.backup)),packet.revision+1);
      if(bytes.byteLength>1900000) return tooLarge();
      const rev=packet.revision, updated=new Date().toISOString();
      // A single conditional write also protects first-time setup on two devices.
      const change = rev===0
        ? env.DB.prepare('INSERT OR IGNORE INTO plan_snapshot(id,revision,body,updated) VALUES(1,1,?,?)').bind(bytes,updated)
        : env.DB.prepare('UPDATE plan_snapshot SET revision=revision+1,body=?,updated=? WHERE id=1 AND revision=?').bind(bytes,updated,rev);
      const result=await change.run();
      return result.meta.changes===1 ? reply(200,{revision:rev+1,updated}) : reply(409,{error:'另一台设备已更新，请核对版本'});
    } catch {return reply(503,{error:'云端暂时不可用，请稍后重试'});}
  }
};
