/* Derived from the same snapshot as the statistics page. */
const ScoreRanks = (() => {
  const state = { mode: 'week', date: '' };
  const scroll = {week:null,day:null};
  const datesByTab = {week:'',day:''};
  let history;
  function rank(rows) {
    rows.sort((a,b)=>b.score-a.score || b.date.localeCompare(a.date));
    const byKey = new Map();
    for(let i=0;i<rows.length;){
      let end=i+1;
      while(end<rows.length && rows[end].score===rows[i].score) end++;
      const place=i+1;
      const pct=Math.ceil(place*1000/rows.length)/10;
      for(;i<end;i++){
        const row=rows[i];
        Object.assign(row,{place,pct,tied:end>place});
        byKey.set(row.key,row);
      }
    }
    return {rows,byKey};
  }
  function build(records){
    const today=Score.todayStr();
    const keys=new Set();
    for(const date of Object.keys(records)){
      if(!/^\d{4}-\d\d-\d\d$/.test(date) || date>today || !records[date] || records[date].financeOnly)continue;
      const d=new Date(date+'T00:00:00Z');
      if(Number.isFinite(+d)&&d.toISOString().slice(0,10)===date)keys.add(Score.dateToYW(date));
    }
    const days=[], weeks=[];
    for(const key of keys){
      const {series,count,average}=Score.weekScores(key,records);
      if(!count)continue;
      for(const day of series)if(day.hasRecord)days.push({key:day.date,date:day.date,score:day.dailyScore});
      weeks.push({key,date:series[0].date,end:series[6].date,score:average,count,series,
        perfect:count===7 && series.every(day=>day.dailyScore===100)});
    }
    return {day:rank(days),week:rank(weeks),today};
  }
  function streaks(){
    return '<span class="pr-lights" aria-hidden="true">'+Array.from({length:12},(_,i)=>
      `<i style="--x:${(i*37+5)%96}%;--y:${(i*59+7)%95}%;--t:${(i*97)%850}ms"></i>`).join('')+'</span>';
  }
  function fullDay(date,record){
    if(date>Score.todayStr() || !record || record.financeOnly || Score.calcDailyScore(date,record).dailyScore!==100)return '';
    return `<div class="pr-day-win pr-ring" role="status">${streaks()}<span>满分日</span><strong>100</strong><span>日综合分</span></div>`;
  }
  function markParts(scores){
    for(const [id,value] of Object.entries({
      sleepHours:scores.sleepDurScore, sleepTime:scores.sleepTimeScore,
      skincare:scores.skincareScore, screenTime:scores.screenScore,
      focus:scores.focusScore, phone:scores.phoneScore
    })){
      const input=document.getElementById((id==='focus'||id==='phone'?'seg-':'rv_')+id);
      input?.closest('.habit-row')?.classList.toggle('pr-achieved',value===100);
    }
  }
  function milestone(row){
    if(!row||row.score<60)return '';
    return row.perfect ? `<span class="pr-seven">满分周 <b aria-hidden="true">${Array.from({length:7},(_,i)=>`<i style="--delay:${i*105}ms">✦</i>`).join('')}</b></span>`
      : '<span class="pr-pass">周均达标</span>';
  }
  function period(row,week){
    return week ? row.date.replaceAll('-','.')+' – '+(row.date.slice(0,4)===row.end.slice(0,4)?row.end.slice(5):row.end).replaceAll('-','.')
      : row.date.replaceAll('-','.')+'  周'+'日一二三四五六'[new Date(row.date+'T12:00:00').getDay()];
  }
  function rankLine(row,n,unit){
    return `${row.tied?'并列':''}第 ${row.place} 名 <span>/ ${n} ${unit}</span>`;
  }
  function tier(row,week){
    if(!row)return '';
    if(week && row.place===1)return 'pr-first';
    if(week && row.place<=10)return 'pr-ten';
    return row.score===100 && !week ? 'pr-sun' : '';
  }
  function spotlight(row,week,n){
    const unit=week?'周':'天';
    if(!row)return `<div class="pr-empty">这${week?'一周':'一天'}还没有综合分</div>`;
    const style=tier(row,week);
    const award=style==='pr-first'?'历史第一':style==='pr-ten'?'历史前十':style==='pr-sun'?'满分日':'';
    const live=week && row.key===Score.dateToYW(history.today);
    const full=week?row.perfect:row.score===100;
    return `<div class="pr-hero ${style} ${full?'pr-ring':''}">
      <div class="pr-orbit" aria-hidden="true"></div>
      <div class="pr-art" aria-hidden="true"></div>${style||full?streaks():''}
      <div class="pr-caption">${live?'本周暂列':week?'周综合分':'日综合分'}<strong>${row.score} 分</strong>${award?`<b>${award}</b>`:''}</div>
      <div class="pr-pct">前 <strong>${row.pct}</strong>%</div>
      <div class="pr-position">${rankLine(row,n,unit)}${week?milestone(row):''}</div>
    </div>
    ${week?`<div class="pr-weekline">${row.series.map((day,i)=>`<button type="button" ${day.hasRecord?`onclick="Stats._showDayDetail('${day.date}')"`:'disabled'} aria-label="${day.date} ${day.hasRecord?day.dailyScore+'分':'无分数'}">周${'一二三四五六日'[i]}<strong class="${day.dailyScore===100?'pr-hundred':''}">${day.dailyScore??'—'}</strong></button>`).join('')}</div>`:''}`;
  }
  function current(){
    const date=state.date||history.today;
    const week=state.mode==='week';
    const key=week?Score.dateToYW(date):date;
    const group=history[state.mode];
    const row=group.byKey.get(key);
    const dates=week?Score.getWeekDays(key):null;
    return {week,group,row,date,periodRow:row||(week?{date:dates[0],end:dates[6]}:{date})};
  }
  function content(){
    const {week,group,row,date,periodRow}=current();
    const n=group.rows.length;
    const unit=week?'周':'天';
    return `<div class="pr-toolbar"><h3>历史排行</h3>
      <div class="pr-tabs">${['week','day'].map(k=>`<button type="button" aria-pressed="${k===state.mode}" onclick="ScoreRanks.tab('${k}')">${k==='week'?'周榜':'日榜'}</button>`).join('')}</div>
    </div>
    <div class="pr-period"><button type="button" aria-label="上一${unit}" onclick="ScoreRanks.move(-1)">‹</button>
      <label>${period(periodRow,week)}<input type="date" aria-label="选择排行日期" value="${date}" max="${history.today}" onchange="ScoreRanks.pick(this.value)"></label>
      <button type="button" aria-label="下一${unit}" ${(periodRow.end||date)>=history.today?'disabled':''} onclick="ScoreRanks.move(1)">›</button>
      <button type="button" class="pr-now" onclick="ScoreRanks.pick('')">${week?'本周':'今天'}</button>
    </div>
    <div aria-live="polite">${spotlight(row,week,n)}</div>
    ${!week&&row?`<button class="pr-detail" type="button" onclick="Stats._showDayDetail('${date}')">查看当日明细 ›</button>`:''}
    ${n?`<div class="pr-line pr-head"><span>名次</span><span>${week?'周次':'日期'}</span><span>历史前</span><span>综合分</span></div>
      <div class="pr-scroll" data-mode="${state.mode}" role="region" aria-label="${week?'周榜':'日榜'}" tabindex="0">
      ${group.rows.map(r=>`<button type="button" class="pr-line pr-item" data-date="${r.date}" aria-pressed="${r===row}" onclick="ScoreRanks.pick('${r.date}',true)">
        <span class="pr-place p${r.place}">${r.place}</span>
        <span class="pr-name">${week?r.key.replace('-W',' · W'):r.date}${r===row?'<i></i>':''}${week?`<small>${r.date.slice(5)} – ${r.end.slice(5)} · ${r.count}天</small>`:''}</span>
        <span>${r.pct}%</span><strong>${r.score}</strong>
      </button>`).join('')}
      </div><div class="pr-footer"><span>共 ${n} ${unit} · 同分并列</span></div>`:''}`;
  }
  function remember(){
    const list=document.querySelector('#scoreBoard .pr-scroll');
    if(list)scroll[list.dataset.mode]=list.scrollTop;
  }
  function restore(){
    const list=document.querySelector('#scoreBoard .pr-scroll');
    if(!list)return;
    const selected=list.querySelector('[aria-pressed=true]');
    const top=scroll[state.mode];
    if(top!==null)list.scrollTop=top;
    else if(selected)list.scrollTop=selected.offsetTop-(list.clientHeight-selected.offsetHeight)/2;
  }
  function render(records){
    history=build(records);
    if(state.date>history.today)state.date='';
    return `<section class="card pr-board" id="scoreBoard">${content()}</section>`;
  }
  function refresh(){
    document.getElementById('scoreBoard').innerHTML=content();
    restore();
  }
  function pick(date,fromList=false){
    if(date && (!/^\d{4}-\d\d-\d\d$/.test(date)||date>history.today||!Number.isFinite(Date.parse(date))))return;
    if(fromList)remember();
    else scroll[state.mode]=null;
    state.date=date;
    const {week,row}=current();
    if(fromList && week && row){
      Stats.openRankWeek(row.key);
      return;
    }
    refresh();
    if(fromList && row)Stats._showDayDetail(date);
  }
  function move(dir){
    const d=new Date((state.date||history.today)+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+dir*(state.mode==='week'?7:1));
    const date=d.toISOString().slice(0,10);
    pick(date>history.today?'':date);
  }
  function tab(mode){
    if(mode===state.mode)return;
    remember();
    datesByTab[state.mode]=state.date;
    state.mode=mode;
    state.date=datesByTab[mode];
    refresh();
  }
  function detail(date,records){
    const group=build(records).day, row=group.byKey.get(date);
    return row?`<div class="pr-detail-rank">历史前 ${row.pct}% · ${rankLine(row,group.rows.length,'天')}</div>`:'';
  }
  return {build,render,fullDay,markParts,detail,milestone,pick,move,remember,restore,tab};
})();
