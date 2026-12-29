const AssistantPanel=(()=>{
  let seq=0;
  const $=name=>document.getElementById(name);
  function open(call,connected) {
    const box=$('backupSheet'), session=++seq;
    box.innerHTML=`<div class="entry-top"><button aria-label="返回同步与备份" id="returnBackup">‹</button>
    <span>AI 计划助手</span><button aria-label="关闭" id="exitAssistant">×</button></div>
    <div id="assistantBody"></div><p role="status" id="aiStatus"></p>
    <footer><a href="./guide.pdf#page=11" target="_blank" rel="noopener">助手用法 ↗</a>
    <a href="./assistant-prompt.txt" download="综合计划助手提示词.txt">下载提示词 ↓</a></footer>`;
    const body=$('assistantBody'),status=$('aiStatus');
    const valid=()=>seq===session&&body.isConnected&&box.open;
    if(!box.open)box.showModal();
    box.scrollTop=0;
    const back=()=>{seq++;PlanSync.open();box.scrollTop=0;};
    $('returnBackup').onclick=back;
    $('exitAssistant').onclick=()=>box.close();
    box.addEventListener('close',()=>{if(session===seq){seq++;body.replaceChildren();}},{once:true});
    const add=(tag,s,parent=body,cls='')=>{
      const el=document.createElement(tag);el.className=cls;el.textContent=s;parent.append(el);return el;
    };
    const action=(s,handler,parent=body,cls='')=>{
      const b=add('button',s,parent,cls);b.type='button';b.onclick=handler;return b;
    };
    const field=(s,value,hidden=false)=>{
      const label=add('label',s,body,'ai-field'),input=add('input','',label);
      input.readOnly=true;input.value=value;input.autocomplete='off';input.type=hidden?'password':'text';
      input.onclick=()=>input.select();
      const row=add('div','',body,'entry-actions');
      action('复制'+s,async()=>{
        try{await navigator.clipboard.writeText(value);status.textContent='已复制。'+(hidden?'仅粘贴到连接器的密钥栏。':'');}
        catch{input.focus();input.select();status.textContent='请选择内容并手动复制。';}
      },row);
      if(hidden)action('显示',e=>{input.type=input.type==='password'?'text':'password';e.target.textContent=input.type==='password'?'显示':'隐藏';},row);
    };
    const intro=()=>{
      add('h2','想让助手帮到哪一步？');
      add('p','云电脑可以在获得授权后读取计划、整理候选任务或提交草案。发送定时消息还需要助手平台支持。');
    };
    if(!connected){
      intro();
      add('h3','先用对话起草');
      add('p','下载提示词，手动提供愿意分享的任务。此方式没有读取或更改计划的权限。');
      add('h3','连接自己的云端');
      add('p','要读取最新记录或接收草案，先连接个人 Cloudflare，再到这里生成助手码。');
      action('去同步与备份',back,body,'primary ai-gap');
      return;
    }
    let busy=false;
    async function request(kind,opts={}){
      if(busy||!valid())return;
      busy=true;status.textContent='正在核对…';
      body.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{
        let result=await call(kind,opts);
        if(!valid())return;
        if(kind==='enable'){
          body.replaceChildren();status.textContent='';
          add('h2','保存你的助手码');
          add('p','仅显示这一次。请在你信任的客户端密钥栏中填写，勿发给聊天窗口。关闭前请先保存。');
          field('MCP 网址',result.origin+'/mcp');
          field('助手码',result.token,true);
          add('p','认证类型选 Bearer。只支持 HTTP 的工具使用下方地址。');
          field('API 网址',result.origin+'/api/assistant');
          action('已保存，查看连接',()=>request('inspect'),body,'primary ai-gap');
          box.scrollTop=0;return;
        }
        if(kind!=='inspect')result=await call('inspect',{});
        if(!valid())return;
        render(result);box.scrollTop=0;
        status.textContent=kind==='approve'?'云端已写入。请核对顶部同步版本和对应计划。':kind==='reject'?'已放弃，原计划保留。':kind==='revoke'?'助手码已失效。':'';
      }catch(err){
        if(!valid())return;
        status.textContent=err.message;
        if(!body.childElementCount)action('重试',()=>request('inspect'));
      }finally{busy=false;body.querySelectorAll('button').forEach(b=>b.disabled=false);}
    }
    function render(result){
      body.replaceChildren();
      const scope=result.scope,on=scope!=='off',p=result.pending;
      if(on){
        add('h2',scope==='draft'?'可提交草案':'只读模式');
        add('p','助手码有效至 '+new Date(result.expires).toLocaleDateString()+' · 云端版本 '+result.revision);
        if(p){
          const stale=p.state==='stale';
          add('h3',stale?'计划已更新，请重新起草':'待确认 · '+p.preview.length+' 处变动');
          add('p','草案 '+p.id.slice(0,8)+' · '+new Date(p.until).toLocaleString()+' 前有效');
          const list=add('div','',body,'ai-review');
          for(const change of p.preview){
            const row=add('div','',list);
            add('strong',change.date+'　'+change.label,row);
            add('p',change.value,row);
          }
          const row=add('div','',body,'entry-actions');
          if(!stale)action('确认写入',()=>{if(confirm('把上面所有变动写入综合计划并同步到其他设备？'))request('approve',{id:p.id,revision:result.revision});},row,'primary');
          action('放弃草案',()=>{if(confirm('放弃这份草案？当前计划不变。'))request('reject',{id:p.id});},row);
        }else{
          const last=result.receipt;
          add('div',last?'草案 '+last.id.slice(0,8)+(last.state==='approved'?' 已写入版本 '+last.revision:' 已放弃'):'暂无待确认草案',body,'entry-info');
        }
        const buttons=add('div','',body,'entry-actions');
        action('刷新状态',()=>request('inspect'),buttons);
        action('撤销连接',()=>{if(confirm('立即停用助手码并放弃待确认草案？手机和电脑同步会保留。'))request('revoke');},buttons);
        add('h3','重新授权');
      }else{
        intro();
        if(result.expired)add('p','助手码已过期，请重新授权。');
      }
      add('div','助手可按关键词查找历史任务，或分次读取各日期的任务、目标、反思、回顾、作息、专项和分数。请只连接你信任的服务，内容可能由对方处理。',body,'entry-info');
      add('p','只读可分析计划。草案模式还可提议变动，须你在这里确认后写入。助手码 30 天有效，仅保留一条连接。');
      const row=add('div','',body,'entry-actions ai-gap');
      for(const [mode,label] of [['read','只读'],['draft','可提交草案']]){
        action((on?'换码 · ':'生成 · ')+label,()=>{
          if(confirm('同意让持码助手读取上述信息'+(mode==='draft'?'、提交草案':'')+'？'+(on?'旧码及待审草案将失效。':'')))request('enable',{scope:mode});
        },row,mode==='read'?'primary':'');
      }
    }
    request('inspect');
  }
  return {open};
})();
