// Passwords stay in the dialog. The unlocked, non-extractable key lives in this page only.
const PlanVault = (()=>{
  'use strict';
  const format='comprehensive-plan-encrypted', version=1, rounds=600000;
  const utf=new TextEncoder(), decode=new TextDecoder('utf-8',{fatal:true});
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  function b64(bytes){
    let s='';
    for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
  }
  function read(s,n){
    if(typeof s!=='string'||s.length>12000000)throw Error('备份格式无效');
    const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0));
    if((n && b.length!==n)||b64(b)!==s)throw Error('备份格式无效');
    return b;
  }
  async function derive(password,salt){
    const material=await crypto.subtle.importKey('raw',utf.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:read(salt,16),iterations:rounds},
      material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  function options(iv,kind,salt){
    return {name:'AES-GCM',iv,additionalData:utf.encode([format,version,rounds,kind,salt].join('/')),tagLength:128};
  }
  async function encrypt(key,salt,kind,data){
    const iv=random(12), bytes=await crypto.subtle.encrypt(options(iv,kind,salt),key,utf.encode(data));
    return {iv:b64(iv),body:b64(new Uint8Array(bytes))};
  }
  async function decrypt(key,salt,kind,packet){
    const data=await crypto.subtle.decrypt(options(read(packet.iv,12),kind,salt),key,read(packet.body));
    return decode.decode(data);
  }
  async function create(password){
    const salt=b64(random(16)),key=await derive(password,salt);
    const check=await encrypt(key,salt,'check','OK');
    return {key,header:{format,version,rounds,salt,check}};
  }
  async function unlock(password,header){
    if(header?.format!==format||header.version!==version||header.rounds!==rounds)throw Error('不支持的备份版本');
    const key=await derive(password,header.salt);
    if(await decrypt(key,header.salt,'check',header.check)!=='OK')throw Error('密钥无效');
    return {key,header};
  }
  async function seal(vault,raw){
    const {key,header}=vault;
    return JSON.stringify({header,payload:await encrypt(key,header.salt,'snapshot',raw)});
  }
  async function unseal(vault,packet){
    return JSON.parse(await decrypt(vault.key,vault.header.salt,'snapshot',packet.payload));
  }
  function ask(title,creating,execute){
    if(!globalThis.crypto?.subtle)throw Error('请用电脑启动器或 HTTPS 网页打开');
    const dialog=document.createElement('dialog');
    dialog.className='entry-sheet';
    dialog.setAttribute('aria-labelledby','vault-title');
    dialog.innerHTML=`<h2 id="vault-title"></h2><p>${creating?'请单独保管密码，遗失后无法恢复加密文件。原有文件不会被改写。':'请输入创建这份备份时使用的密码。'}</p>
      <form><label>备份密码<input type="password" name="password" required minlength="12" maxlength="256" autocomplete="${creating?'new-password':'current-password'}" placeholder="至少 12 个字符"></label>
      ${creating?'<label>再次输入<input type="password" required name="repeat" autocomplete="new-password"></label>':''}
      <p role="alert"></p><footer class="entry-actions"><button type="button">取消</button><button class="primary" type="submit">确定</button></footer></form>`;
    dialog.querySelector('h2').textContent=title;
    const form=dialog.querySelector('form'), error=form.querySelector('[role=alert]'), submit=form.querySelector('[type=submit]');
    document.body.append(dialog);
    return new Promise(resolve=>{
      let busy=false,result=null;
      dialog.oncancel=e=>{if(busy)e.preventDefault();};
      dialog.onclose=()=>{form.reset();dialog.remove();resolve(result);};
      form.querySelector('[type=button]').onclick=()=>{if(!busy)dialog.close();};
      form.onsubmit=async e=>{
        e.preventDefault();
        if(busy)return;
        const pass=form.elements.password.value;
        if(creating&&(pass.trim().length<12||form.elements.repeat.value!==pass)){
          error.textContent='请至少输入 12 个字符，两次密码要一致。';return;
        }
        busy=submit.disabled=true;
        error.textContent='处理中…';
        try {result=await execute(pass);dialog.close();}
        catch {error.textContent='密码不匹配、文件损坏或操作失败，未恢复数据。';}
        finally {busy=submit.disabled=false;}
      };
      dialog.showModal();
    });
  }
  function download(raw){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
    a.download='plan_'+Score.todayStr()+'_encrypted.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
  async function save(){
    try { await ask('下载加密备份',true,async pass=>download(await seal(await create(pass),JSON.stringify(PublicBackup.capture())))); }
    catch(e){showToast(e.message,'error');}
  }
  async function open(packet){
    if(!packet?.header)return {backup:packet};
    return ask('解锁加密备份',false,async pass=>{
      const vault=await unlock(pass,packet.header),backup=await unseal(vault,packet);
      PublicBackup.validate(backup);
      return {vault,backup};
    });
  }
  return {ask,create,unlock,seal,unseal,download,open,save};
})();
