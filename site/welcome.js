const Welcome = (() => {
  const flag='cp_public_intro', box=document.getElementById('intro');
  let page=0;
  const steps=[
    ['任务','先写下今天的一件事','在「今日任务」输入“15:00 前整理照片”，核对日期和截止时间，点右侧 ＋。做完点圆圈。想看上次的进度，点「查历史」。',[
      ['日反思','任务下方记一句今天的收获。昨天没完成的事，可在顺延草案里挑着加。'],
      ['周计划','再往下写本周目标，点「安排下一步」分到某天。周回顾留在该周目标下面。']]],
    ['回顾','早上花一分钟，回看昨天','「回顾」默认打开昨天。先看日期，再填睡了几小时、几点入睡。护肤点开关，新认识的同学可记在新联系人里。',[
      ['手机使用','点 0、1 或 2 表示未禁用、部分禁用、严格禁用。'],
      ['碎片时间','查看手机昨天的屏幕使用时间。比如抖音 40 分钟、B 站 50 分钟，合计 90 分钟，填 1.5 小时。']]],
    ['专项','每天只勾实际做过的事','默认是运动。先确认日期，按类别打勾。计划休息、腿部疼痛或全身不适，可在「今日状态」选择。',[
      ['自定清单','在下方每行写一个项目，点「保存项目」。可以请 Agent 按你的兴趣改成练琴或阅读。'],
      ['保留旧记录','自定清单按完成比例计分。已经记录过的日期沿用原来的清单。']]],
    ['统计','看这一周过得怎么样','「统计」顶部显示本周综合分和今日完成率。周分取已记录日的平均值，跳过空白和未来日期，保留零分。',[
      ['计分构成','默认任务 60%、生活习惯 20%、专项 10%、电子产品 10%。日分最高 100。'],
      ['查分与调整','点日榜或周榜看详情。统计底部「工具 → 评分规则」查公式，「评分参考值」改目标。']]],
    ['规划','把一年的目标拆到今天','在「规划」新建年计划，保存后点进该年，再添加月计划。',[
      ['从一年到一周','比如年目标是办一次展览，月目标是完成试展。回「任务」页写下本周要交付的展板。'],
      ['安排到具体日期','在周目标旁点「安排下一步」，填日期和动作，添加日任务。完成后记得分别核对各级目标。']]],
    ['助手','让 AI 帮你排计划','云电脑可以运行 AI 助手，帮你复盘、拟定计划。是否连接由你决定。只想试一试，也可以下载提示词，手动提供任务。',[
      ['只读','连接个人云端后，助手可以读取计划、目标和回顾，整理建议。'],
      ['可提交草案','到「同步 → AI 计划助手」生成专用码。每份草案都要你在软件里确认，才会进入正式计划。']]],
    ['备份','你想在哪里保存计划？','任务和回顾边改边存，断网时也可点「保存」确认本机记录。新任务仍须点 ＋，年、月计划要点编辑器里的保存。',[
      ['电脑＋Cloudflare · 推荐','想在手机上接着用？让助手帮你设置。你同意后，计划会同步到自己的云端。遇到冲突时由你选择。'],
      ['只在本地用','无需账号。用启动器打开时还会备份到电脑，手机不会自动同步。以后可从顶部「备份」开启。']]]
  ];
  function render() {
    const [section,title,lead,items]=steps[page], last=page===steps.length-1;
    box.innerHTML=`<div class="entry-top"><span><img src="./icons/icon-navy-check-v4-32.png" alt="">综合计划</span><button aria-label="关闭指南" onclick="Welcome.finish()">×</button></div>
      <nav aria-label="指南章节">${steps.map(([label],i)=>`<button ${page===i?'aria-current="step"':''} onclick="Welcome.open(${i})">${label}</button>`).join('')}</nav>
      <section class="intro-hero"><small>0${page+1}　/　0${steps.length}　 · 　${section}</small><h2 autofocus tabindex="-1" id="intro-title">${title}</h2><p>${lead}</p></section>
      <div class="intro-pairs">${items.map(([t,d])=>`<section><h3>${t}</h3><p>${d}</p></section>`).join('')}</div>
      ${section==='助手'?'<div class="entry-actions ai-gap"><a href="./assistant-prompt.txt" download="综合计划助手提示词.txt">下载提示词 ↓</a><button onclick="Welcome.finish();PlanSync.assistant()">配置助手</button></div>':''}
      <footer><a href="./guide.pdf${last?'#page=10':section==='助手'?'#page=11':''}" target="_blank" rel="noopener">${last?'手机同步':section==='助手'?'助手用法':'操作手册'} ↗</a>
        ${last?'<button onclick="Welcome.finish()">仅本地</button><button class="primary" onclick="Welcome.finish();PlanSync.open()">配置云备份</button>':
        `<button onclick="${page?'Welcome.open('+(page-1)+')':'Welcome.finish()'}">${page?'上一步':'跳过'}</button><button class="primary" onclick="Welcome.open(${page+1})">下一步 →</button>`}</footer>`;
    box.scrollTop=0;
    if(box.open)document.getElementById('intro-title').focus({preventScroll:true});
  }
  function open(i=0){page=i;render();if(!box.open)box.showModal();}
  function finish(){localStorage.setItem(flag,'seen');box.close();}
  box.addEventListener('cancel',finish);
  function start(){if(!localStorage.getItem(flag))open();}
  return {open,finish,start};
})();
