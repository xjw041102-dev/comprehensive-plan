// Worker-side encryption. The key is a separate Worker Secret, never the sync code.
const text=new TextEncoder();
const prefix=text.encode('CPL1');
const options=(iv,context)=>({name:'AES-GCM',iv,additionalData:text.encode('comprehensive-plan/v1/'+context),tagLength:128});
export async function storage(secret){
  if(!/^[0-9a-f]{64}$/.test(secret))throw Error('Storage key unavailable');
  const raw=Uint8Array.from(secret.match(/../g),s=>parseInt(s,16));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('');
  async function seal(bytes,context){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const contents=await crypto.subtle.encrypt(options(iv,context),key,bytes);
    const packet=new Uint8Array(16+contents.byteLength);
    packet.set(prefix);packet.set(iv,4);packet.set(new Uint8Array(contents),16);
    return packet.buffer;
  }
  async function open(packet,context){
    const bytes=new Uint8Array(packet);
    if(bytes.length<32||!prefix.every((n,i)=>bytes[i]===n))throw Error('Invalid packet');
    return crypto.subtle.decrypt(options(bytes.slice(4,16),context),key,bytes.subarray(16));
  }
  async function protectDraft(data,ref){
    const bytes=new Uint8Array(await seal(text.encode(data),'draft/'+ref));
    let body='';
    for(let i=0;i<bytes.length;i+=8192)body+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return 'CPL1:'+btoa(body);
  }
  async function readDraft(body,ref){
    if(!body.startsWith('CPL1:'))throw Error('Invalid draft');
    const bytes=Uint8Array.from(atob(body.slice(5)),c=>c.charCodeAt(0));
    return new TextDecoder().decode(await open(bytes,'draft/'+ref));
  }
  return {id,seal,open,protectDraft,readDraft};
}

// Imported snapshots use gzip, drafts are JSON. Seal both once, without changing
// the user's revision. A concurrent write rolls back or wins the comparison.
export async function initialize(db,box){
  const row=await db.prepare('SELECT fingerprint FROM plan_vault WHERE id=1').first();
  if(row){
    if(row.fingerprint!==box.id)throw Error('Storage key mismatch');
    return;
  }
  const prior=await db.prepare('SELECT revision,body FROM plan_snapshot WHERE id=1').first();
  const draft=await db.prepare('SELECT pending_id,pending FROM plan_assistant WHERE id=1').first();
  const ops=[db.prepare('INSERT INTO plan_vault(id,fingerprint) VALUES(1,?)').bind(box.id)];
  if(prior){
    const old=new Uint8Array(prior.body);
    if(old[0]!==31||old[1]!==139)throw Error('Unknown snapshot format');
    const data=await box.seal(old,'snapshot/'+prior.revision);
    await box.open(data,'snapshot/'+prior.revision);
    ops.push(db.prepare('UPDATE plan_snapshot SET body=? WHERE id=1 AND revision=?').bind(data,prior.revision));
  }
  if(draft?.pending){
    JSON.parse(draft.pending);
    const next=await box.protectDraft(draft.pending,draft.pending_id);
    if(await box.readDraft(next,draft.pending_id)!==draft.pending)throw Error('Draft check failed');
    ops.push(db.prepare('UPDATE plan_assistant SET pending=? WHERE id=1 AND pending_id=?').bind(next,draft.pending_id));
  }
  await db.batch(ops);
}
