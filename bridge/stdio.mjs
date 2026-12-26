// Local MCP adapter. A remote client with Bearer support can connect to /mcp directly.
import {createInterface} from 'node:readline';
const origin=process.env.PLAN_ORIGIN||'',token=process.env.PLAN_ASSISTANT_KEY||'';
if(!(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)||/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(origin))||!/^cpa_[0-9a-f]{64}$/.test(token)){
  console.error('请在客户端的安全设置中提供 PLAN_ORIGIN（不带路径）和 PLAN_ASSISTANT_KEY（助手码）。');
  process.exit(1);
}
const send=msg=>process.stdout.write(JSON.stringify(msg)+'\n');
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  let packet;
  try{packet=JSON.parse(line);}catch{send({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}});continue;}
  try{
    const response=await fetch(origin+'/mcp',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+token},body:line});
    if(!response.ok)throw Error();
    if(response.status!==202)send(await response.json());
  }catch{
    if(packet?.id!==undefined)send({jsonrpc:'2.0',id:packet.id,error:{code:-32000,message:'连接未核实。请检查云端、助手码和权限，重试前先查草案状态。'}});
  }
}
