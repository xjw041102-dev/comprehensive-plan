// Local calendar periods. Missing days are displayed separately from zero scores.
const Reports = {
  mode:'week', anchor:'',
  period(date,offset=0) {
    const d=new Date(date+'T12:00:00');
    if(this.mode==='week'){
      d.setDate(d.getDate()+offset*7);
      const key=Score.dateToYW(Score.dateStr(d));
      return {key,dates:Score.getWeekDays(key),plan:STORE.getWeeklyPlan(key)};
    }
    d.setDate(1);
    d.setMonth(d.getMonth()+offset);
    const key=Score.dateStr(d).slice(0,7);
    const dates=[];
    while(Score.dateStr(d).startsWith(key)){dates.push(Score.dateStr(d)); d.setDate(d.getDate()+1);}
    return {key,dates,plan:STORE.getMonthlyPlan(key)};
  },
  summary(dates,records){
    let sum=0,count=0,total=0,done=0;
    const scores=dates.map(date=>{
      const rec=records[date];
      if(!rec || rec.financeOnly || date>Score.todayStr())return null;
      const score=Score.calcDailyScore(date,rec).dailyScore;
      if(!Number.isFinite(score))return null;
      sum+=Math.round(score*100);
      count++;
      total+=rec.tasks?.length||0;
      done+=rec.tasks?.filter(t=>t.completed).length||0;
      return score;
    });
    return {scores,count,done,total,average:count?Math.round(sum/count)/100:null};
  },
  read(records){
    const today=Score.todayStr();
    const anchor=this.anchor||today;
    const {dates,plan,key}=this.period(anchor);
    const completed=dates.filter(d=>d<=today).length;
    const prev=this.period(anchor,-1);
    const prior=this.summary(completed===dates.length?prev.dates:prev.dates.slice(0,completed),records);
    const current=this.summary(dates,records);
    const diff=current.count && prior.count ? Math.round(100*(current.average-prior.average))/100 : null;
    const goals=Planning.items(plan);
    return {...current,dates,key,goals,plan,completed,
      change:diff===null?'暂无可比记录':`较上${this.mode==='week'?'周':'月'}${completed===dates.length?'':'同期'} ${diff>0?'+':''}${diff} 分`};
  },
  navigate(offset,mode=this.mode) {
    this.mode=mode;
    this.anchor=offset ? this.period(this.anchor||Score.todayStr(),offset).dates[0] : '';
    document.getElementById('periodReport').outerHTML=this.render(STORE.getAllDaily());
  },
  render(records) {
    const r=this.read(records);
    const week=this.mode==='week';
    const {dates,goals,plan}=r;
    const range=dates[0]+' — '+dates.at(-1);
    const current=dates.includes(Score.todayStr());
    return `<section class="card period-report" id="periodReport">
      <div class="report-tools"><h3 class="card-title">计划报告</h3>
      <div>${['week','month'].map((m,i)=>`<button type="button" aria-pressed="${this.mode===m}" onclick="Reports.navigate(0,'${m}')">${i?'月报':'周报'}</button>`).join('')}</div>
      <button type="button" onclick="Reports.download()">导出 Markdown</button></div>
      <div class="report-range"><button aria-label="上一期" onclick="Reports.navigate(-1)">‹</button>
      <button title="回到本期" onclick="Reports.navigate(0)">${range}</button>
      <button aria-label="下一期" onclick="Reports.navigate(1)" ${current?'disabled':''}>›</button></div>
      <div class="report-numbers">
      <div>日均分<b>${r.average??'—'}</b><small>${r.change}</small></div>
      <div>完成任务<b>${r.total?r.done+' / '+r.total:'—'}</b><small>${r.total?'完成率 '+Math.round(100*r.done/r.total)+'%':'暂无任务'}</small></div>
      <div>${week?'周':'月'}目标<b>${goals.length?goals.filter(g=>g.completed).length+' / '+goals.length:'—'}</b><small>已计 ${r.count} 天</small></div></div>
      <div class="report-bars">${r.scores.map((n,i)=>`<div title="${dates[i]} · ${n??'暂无评分'}">
        <i style="height:${n===null?0:Math.max(3,n)}%;opacity:${n===0?0.45:1}"></i><small>${week||i%5===0?dates[i].slice(-2):''}</small></div>`).join('')}</div>
      ${goals.length || plan.reflection || plan.improvement?`<details><summary>目标与回顾</summary>
      ${goals.map(g=>`<p>${g.completed?'✓':'○'} ${escapeHtml(g.text)}</p>`).join('')}
      ${[plan.reflection,plan.improvement].filter(Boolean).map(x=>`<p>${escapeHtml(x)}</p>`).join('')}</details>`:''}
    </section>`;
  },
  download(){
    const r=this.read(STORE.getAllDaily());
    const lines=['# '+r.key+' '+(this.mode==='week'?'周报':'月报'),'',
      r.dates[0]+' — '+r.dates.at(-1),'',
      `日均分 ${r.average??'—'}（已计 ${r.count} 天） · ${r.change} · 任务 ${r.done}/${r.total}`,'',
      ...r.goals.map(g=>' - ['+(g.completed?'x':' ')+'] '+g.text),'',
      r.plan.reflection||'',r.plan.improvement||'','','| 日期 | 综合分 |','| --- | ---: |',
      ...r.dates.map((d,i)=>`| ${d} | ${r.scores[i]??'—'} |`)];
    const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/markdown;charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url; a.download=r.key+'.md'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
};
