const PlanSync = (() => {
  'use strict';
  const id='comprehensive-plan-local-v3', account='cp_public_cloud', token='cp_public_token', base='cp_public_base';
  const desktop=location.hostname==='127.0.0.1';
  let ready=false, local=false, archiving=false, again=false, busy=false, timer, diskTimer, saving=false;
  let disk='仅浏览器保存', cloud='', issue=false, conflict=null, pending=false, generation=0;
  const el=name=>document.getElementById(name);
  const read=name=>JSON.parse(localStorage.getItem(name)||'null');
  const credentials=()=>read(account);
  const connected=()=>!!credentials();
  // Older builds could remember a sync code across launches. Require re-entry.
  localStorage.removeItem(token);
  const secret=()=>{
    try {const s=JSON.parse(sessionStorage.getItem(token));return s?.url===credentials()?.url?s?.key:null;}
    catch {return null;}
  };
  let localModel=null;
  let header=null, vault=null, available=false, lastDiskHash='', changing=false;
  const locked=()=>header&&!vault;
  async function configure(){
    if(!available||changing)return;
    changing=true;
    try{
      const saved=header;
      const next=await PlanVault.ask(saved?'解锁电脑备份':'启用电脑备份加密',!saved,
        pass=>saved?PlanVault.unlock(pass,saved):PlanVault.create(pass));
      if(!next)return;
      if(!saved){
        const raw=snapshot();
        await post(await PlanVault.seal(next,raw));
        lastDiskHash=await hash(raw);
        header=next.header;
      }
      vault=next;if(saved)lastDiskHash='';open();
    }catch{disk='设置失败，请检查启动器并刷新';}
    finally{changing=false;status();void archive();}
  }
  async function post(body){
    const res=await fetch('/api/desktop',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Plan-Desktop':id},body});
    if(!res.ok || !(await res.json()).saved)throw Error();
  }
  async function beforeReplace(other){
    const key=vault||other;
    if(key)PlanVault.download(await PlanVault.seal(key,snapshot()));
    else if(locked())throw Error('请先解锁电脑备份');
    else Stats.exportJSON();
  }
  const snapshot=()=>JSON.stringify(PublicBackup.capture());
  const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
  function empty(raw) {
    const data=JSON.parse(raw).data;
    return !Object.keys(data).some(k=>k==='config' ?
      Object.keys(data.config).some(x=>!['version','databaseSchemaVersion','unifiedDataVersion','showReward'].includes(x)) :
      Object.keys(data[k]).length);
  }
  function status() {
    const line=[disk,cloud].filter(Boolean).join(' · ');
    updateSyncStatus(line,issue || disk.includes('失败')||locked()?'error':'info');
    el('backupLink').textContent=conflict?'处理冲突':issue?'检查同步':connected()?'同步':'备份';
    if(el('backupState')) el('backupState').textContent=line;
    if(el('versions')) {
      el('versions').hidden=!conflict;
      for(const button of el('versions').querySelectorAll('button:not(:last-child)'))button.disabled=!conflict?.backup;
    }
    if(el('versionText') && conflict) el('versionText').textContent='两端内容不同，已暂停自动覆盖。云端版本 '+conflict.revision+'。请先导出两份文件再决定保留哪一份。';
  }
  async function archive() {
    if(!local||changing)return;
    if(locked()){disk='电脑备份已锁定，请解锁';status();return;}
    if(archiving){again=true;return;}
    archiving=true;
    try {
      const raw=snapshot();
      if(empty(raw)){disk=header?'电脑备份加密已开启':'电脑备份已就绪';return;}
      const key=vault;
      const fingerprint=key?await hash(raw):'';
      if(!key||fingerprint!==lastDiskHash){
        await post(key?await PlanVault.seal(key,raw):raw);
        lastDiskHash=fingerprint;
      }
      disk=key?'已加密备份到电脑':'已备份到电脑';
    } catch {disk='电脑备份失败，请检查启动器或下载加密备份';}
    finally {
      archiving=false; status();
      if(again){again=false;void archive();}
    }
  }
  function changed() {
    if(!ready || saving)return;
    clearTimeout(diskTimer);
    if(local){disk='电脑待备份';diskTimer=setTimeout(archive,400);}
    if(connected() && !conflict){cloud='云端待同步';pending=true;clearTimeout(timer);timer=setTimeout(sync,1400);}
    status();
  }
  function flush() {
    clearTimeout(diskTimer);clearTimeout(timer);
    void archive();void sync();
  }
  function disconnect() {
    generation++;
    clearTimeout(timer);
    for(const k of [account,token,base])localStorage.removeItem(k);
    sessionStorage.removeItem(token);
    conflict=null;issue=false;cloud='';pending=false;
    status();
  }
  async function remote(cfg,key,body,since) {
    const headers={Authorization:'Bearer '+key};
    if(body) headers['Content-Type']='application/json';
    const ctrl=new AbortController(), timeout=setTimeout(()=>ctrl.abort(),20000);
    try {
      const res=await fetch(cfg.url+'/api/plan'+(since?'?since='+since:''),{
        headers,cache:'no-store',credentials:'omit',redirect:'error',method:body?'POST':'GET',
        body:body?JSON.stringify(body):undefined,signal:ctrl.signal
      });
      const data=await res.json();
      if(!res.ok)throw Object.assign(new Error(data.error||'云端请求失败'),{code:res.status});
      if(!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('请核对同步网址');
      if(!body && !data.unchanged && data.revision>0)PublicBackup.validate(data.backup);
      return data;
    } finally {clearTimeout(timeout);}
  }
  function editing() {
    return !!document.querySelector('.modal-overlay, #parallelTaskEditor, #tab-planning.active .commitment-text, .tab-content.active input:focus, .tab-content.active textarea:focus, .tab-content.active select:focus') ||
      !!el('newTaskInput')?.value || !!el('newWeekGoal')?.value ||
      (window._currentTab==='specialty' && el('workouts')?.value!==Specialty.names().join('\n'));
  }
  function refresh() {
    const y=scrollY;
    ({tasks:Tasks,review:Review,specialty:Specialty,planning:Planning,stats:Stats})[window._currentTab].render();
    scrollTo(0,y);
  }
  function remember(revision,digest) {
    localStorage.setItem(base,JSON.stringify({revision,digest}));
    conflict=null;issue=false;pending=false;
    cloud='已同步 · 版本 '+revision;
  }
  function adopt(data,digest) {
    saving=true;
    try {PublicBackup.restore(data.backup);remember(data.revision,digest);}
    finally {saving=false;}
    refresh();void archive();
  }
  function mismatch(data) {
    conflict=data;issue=true;
    cloud='两端有冲突，请点「处理冲突」';
  }
  async function sync(mode='auto') {
    if(!ready || !connected() || (mode==='auto' && conflict))return;
    if(busy){pending=true;return;}
    const cfg=credentials(), key=secret(), current=generation;
    if(!key){issue=true;cloud='请重新输入访问码';status();return;}
    const prior=read(base), check=()=>current===generation && credentials()?.url===cfg.url && secret()===key;
    busy=true;pending=false;cloud='正在核对云端';status();
    try {
      const raw=snapshot(), digest=await hash(raw);
      if(!check())return;
      const data=await remote(cfg,key,null,mode==='auto' && prior?.digest===digest ? prior.revision : 0);
      if(!check())return;
      if(snapshot()!==raw){pending=true;return;}
      if(data.unchanged) {remember(data.revision,digest);return;}
      const other=data.backup ? await hash(JSON.stringify(data.backup)) : '';
      if(!check())return;
      if(snapshot()!==raw){pending=true;return;}
      if(other===digest){remember(data.revision,digest);return;}
      if(mode!=='auto' && (!conflict || data.revision!==conflict.revision || JSON.stringify(data.backup)!==JSON.stringify(conflict.backup))) {
        mismatch(data);return;
      }
      if(mode==='pull' || (mode==='auto' && data.backup && ((!prior && empty(raw)) ||
           (prior && prior.digest===digest && data.revision>prior.revision)))) {
        if(editing()){cloud='请先完成当前编辑，再点立即同步';return;}
        if(!data.backup){mismatch(data);return;}
        if(mode==='pull'){await beforeReplace();if(!check()||snapshot()!==raw)return;}
        adopt(data,other);return;
      }
      if(mode!=='push' && (prior ? (data.revision!==prior.revision || (data.revision && other!==prior.digest)) : data.revision!==0)) {
        mismatch(data);return;
      }
      if(!data.revision && empty(raw)){remember(0,digest);cloud='已连接 · 等待首条记录';return;}
      if(!check())return;
      if(snapshot()!==raw){pending=true;return;}
      const saved=await remote(cfg,key,{revision:data.revision,backup:JSON.parse(raw)});
      if(!check())return;
      remember(saved.revision,digest);
      if(snapshot()!==raw)pending=true;
    } catch(err) {
      if(current!==generation)return;
      issue=true;
      cloud=err.code ? err.message : '暂未同步，请检查网址或网络';
      if(err.code===409){conflict=null;pending=true;}
    } finally {
      busy=false;
      if(pending && !conflict){clearTimeout(timer);timer=setTimeout(sync,1200);}
      status();
    }
  }
  function resolve(mode) {
    if(!conflict || busy)return;
    if(mode==='download'){
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(conflict.backup)],{type:'application/json'}));
      link.download='cloud-'+conflict.revision+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);return;
    }
    if(confirm(mode==='pull'?'将下载本机 JSON 并用云端整份记录替换本机，继续？':'将用本机整份记录替换云端。请先下载云端 JSON，继续？'))void sync(mode);
  }
  function connect(event) {
    event.preventDefault();
    const form=event.currentTarget;
    let url;
    try {url=new URL(form.elements.host.value.trim());}catch{}
    const self=url && url.origin===location.origin;
    if(!url || url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
        !(self && location.protocol==='https:' || (desktop && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url.origin)))){
      el('formWarning').textContent='请填写自己的 https://项目名.子域名.workers.dev 根地址。';return;
    }
    if(!confirm('确认此网址由你控制？\n'+url.origin+'\n将向这里发送访问码，自动同步全部计划、回顾、联系人和设置。'))return;
    const key=form.elements.pass.value.trim();
    if(credentials()?.url!==url.origin)disconnect();
    generation++;
    localStorage.removeItem(token);sessionStorage.removeItem(token);
    sessionStorage.setItem(token,JSON.stringify({url:url.origin,key}));
    localStorage.setItem(account,JSON.stringify({url:url.origin}));
    form.reset();open();flush();
  }
  function assistant(){
    const cfg=credentials(),key=secret(),current=generation;
    const call=async(action,opts)=>{
      const same=()=>current===generation&&credentials()?.url===cfg?.url&&secret()===key;
      if(!same())throw Error('连接已变更，请重新打开助手。');
      if(action==='approve'){
        const prior=read(base),raw=snapshot(),digest=await hash(raw);
        if(!same()||busy||pending||conflict||issue||editing()||!prior||prior.revision!==opts.revision||prior.digest!==digest||raw!==snapshot())
          throw Error('请先完成编辑，在同步与备份中立即同步，再刷新草案。');
      }
      const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),20000);
      try{
        const res=await fetch(cfg.url+'/api/assistant/manage',{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',
          headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action,...opts}),signal:ctrl.signal});
        const data=await res.json();
        if(!same())throw Error('连接已变更，请重新打开助手。');
        if(!res.ok)throw Error(data.error||'请检查云端版本。');
        if(action==='approve')await sync();
        return {...data,origin:cfg.url};
      }catch(e){throw Error(e instanceof TypeError||e instanceof SyntaxError||e.name==='AbortError'?'未核实结果，请核对网络和云端版本，先刷新状态。':e.message);}
      finally{clearTimeout(timer);}
    };
    AssistantPanel.open(call,!!(cfg&&key));
  }
  function open(){
    const box=el('backupSheet'),cfg=credentials();
    box.innerHTML=`<div class="entry-top"><span>综合计划 / 数据</span><button onclick="this.closest('dialog').close()" aria-label="关闭">×</button></div>
      <h2 id="backup-title">同步与备份</h2>
      <p id="backupState" role="status"></p>
      <div class="entry-info">${local?'电脑保留最近 30 份备份。手机数据同步到这里后也会备份。':'本页保存在当前浏览器。用电脑启动器打开本地页，连接同一云端后可自动备份到电脑。'}
      <div class="entry-actions"><button class="primary" onclick="PlanVault.save()">下载加密备份</button>
      <button onclick="Stats.exportJSON()">下载明文 JSON</button>
      <button onclick="this.nextElementSibling.click()">恢复备份</button>
      <input type="file" accept=".json" hidden onchange="Stats.importData(event)"></div>
      ${available?`<p>${header?(vault?'电脑自动备份已加密。':'电脑自动备份暂停，解锁后恢复。'):'电脑自动备份为明文。开启加密后每次重新打开需解锁，旧文件保留。'}</p>
      ${!vault?'<button class="text-action" onclick="PlanSync.configure()">'+(header?'解锁电脑备份':'启用电脑备份加密')+'</button>':''}`:''}
      <p>备份密码仅保护加密文件。浏览器中的记录和单独下载的明文文件仍可直接读取。</p></div>
      <h3>Cloudflare 云同步</h3>
      ${cfg && secret()?`<p id="cloudHost"></p><div class="entry-actions"><button onclick="PlanSync.flush()">立即同步</button><button onclick="PlanSync.disconnect();PlanSync.open()">断开并忘记访问码</button></div>`:`
      <p>请让安装助手帮你开启手机同步。<a href="./guide.pdf#page=10" target="_blank" rel="noopener">查看手册 ↗</a></p>
      <form onsubmit="PlanSync.connect(event)">
      <label>自己的云端网址<input name="host" type="url" placeholder="https://项目名.子域名.workers.dev" required></label>
      <label>同步访问码<input name="pass" type="password" autocomplete="off" placeholder="部署时由你设置" required minlength="32" maxlength="128" pattern="[a-zA-Z0-9_\\-]{32,128}"></label>
      <p>访问码只保留在当前标签页的会话中。重新打开时可能需要再次输入。</p>
      <small id="formWarning" role="alert"></small>
      <button class="primary">同意并开启自动同步</button></form>`}
      <div class="entry-actions"><button id="assistantLink" onclick="PlanSync.assistant()">AI 计划助手 →</button></div>
      <div id="versions" class="entry-info" hidden><p id="versionText"></p>
      <button onclick="PlanSync.resolve('download')">下载云端 JSON</button>
      <button onclick="PlanSync.resolve('pull')">采用云端</button>
      <button onclick="PlanSync.resolve('push')">保留本机并上传</button></div>`;
    if(el('cloudHost'))el('cloudHost').textContent=cfg.url;
    if(box.querySelector('form'))box.querySelector('form').elements.host.value=cfg?.url || (location.protocol==='https:'?location.origin:'');
    status();if(!box.open)box.showModal();
  }
  async function probe(){
    if(!desktop)return;
    try {
      const res=await fetch('/api/desktop',{cache:'no-store',redirect:'error'});
      if(!res.ok)throw Error();
      const data=await res.json();
      local=data.app===id;
      available=local&&!!data.supportsEncryption;
      localModel=local && typeof data.localModel==='string' ? data.localModel : null;
      if(header&&!data.vault)throw Error();
      if(data.vault && JSON.stringify(data.vault)!==JSON.stringify(header)){
        header=data.vault; vault=null;lastDiskHash='';
      }
      if(local)void archive();
    }catch{local=available=false;disk='电脑备份失败，请检查启动器';status();}
  }
  function init(){
    ready=true;status();void probe();void sync();
    addEventListener('online',()=>{void probe();flush();});
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)flush();
      else if(local && disk==='电脑待备份')void archive();
    });
    addEventListener('storage',e=>{if([account,token].includes(e.key)){generation++;conflict=null;cloud='';status();}});
    setInterval(()=>{if(!document.hidden){if(!local || disk.includes('失败'))void probe();void sync();}},60000);
  }
  return {historyModel:()=>local?localModel:null,configure,beforeReplace,plainDesktop:()=>local&&!header,init,changed,flush,open,assistant,resolve,connect,disconnect,connected};
})();
