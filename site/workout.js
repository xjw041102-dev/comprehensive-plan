const MusclePlan = {
  legs: {front:'大腿前侧',back:'臀腿后侧',out:'双侧外抬',in:'双侧内抬'},
  other: {push:'推力',pull:'拉力',abs:'腹部',core:'核心',cardio:'有氧',stretch:'柔韧'},
  states: {rest:'计划休息',pain:'腿部疼痛',illness:'全身不适或生病'},
  status(rv = {}) {
    if (!rv.training) return rv.workout?.length ? '自定清单' : '';
    return this.states[rv.training.exemption] || '分类训练';
  },
  completed(rv = {}) {
    if (!rv.training) return (rv.workout || []).filter(i=>i.done).map(i=>i.name);
    return Object.entries({...this.legs,...this.other}).filter(([k])=>rv.training.checks?.[k]).map(([,name])=>name);
  },
  summary(rv = {}) {
    const w = Preferences.get().sportWeight;
    const done = this.completed(rv);
    const t = rv.training;
    const round = x=>Math.round(x*100)/100;
    if (!t) {
      const n = rv.workout?.length || 0;
      const score = n ? Math.round(done.length*100/n) : 0;
      return {full:!!n && n===done.length,recorded:!!n, count:done.length, hasSwim:done.some(s=>/游泳|有氧/.test(s)),
        score,points:round(score*w/100),bonus:0};
    }
    const checks = t.checks || {};
    const count = group=>Object.keys(group).filter(k=>checks[k]).length;
    const exempt = t.exemption==='rest' || t.exemption==='illness';
    const leg = t.exemption==='pain' ? 5 : count(this.legs)*1.25;
    const n = count(this.other);
    const target = checks.cardio ? 1 : 3;
    const base = exempt ? 10 : leg + Math.min(1,n/target)*5;
    const extra = exempt || !w ? 0 : Math.max(0,Math.min(5,(n-target)*2.5));
    const weighted = Math.min(15,base*w/10);
    const value = Math.min(15,weighted+extra);
    return {full:!exempt && base===10,recorded:true,count:done.length,hasSwim:!!checks.cardio,
      score:w ? value*100/w : 0, points:round(value),bonus:round(value-weighted)};
  }
};

const Specialty = {
  date:'',
  openDate(date) { this.date=date; switchTab('specialty'); },
  names() { return STORE.getConfig().workouts || []; },
  render() {
    this.date ||= Score.todayStr();
    const rv = STORE.getDaily(this.date)?.review || {};
    const result = MusclePlan.summary(rv);
    const custom = !rv.training && (rv.workout?.length || this.names().length);
    const items = rv.workout || this.names().map(name=>({name,done:false}));
    const t = rv.training || {};
    const rows = group=>Object.entries(group).map(([key,name])=>`<label class="habit-row"><span>${name}</span>
      <input type="checkbox" ${t.checks?.[key]?'checked':''} onchange="Specialty.check('${key}',this.checked)"></label>`).join('');
    const section = custom ? items.map((item,index)=>`<label class="habit-row"><span>${escapeHtml(item.name)}</span><input type="checkbox" ${item.done?'checked':''} onchange="Specialty.toggle(${index},this.checked)"></label>`).join('') :
      `<label class="habit-row">今日状态<select onchange="Specialty.setState(this.value)"><option value="">正常训练</option>
        ${Object.entries(MusclePlan.states).map(([key,name])=>`<option value="${key}" ${key===t.exemption?'selected':''}>${name}</option>`).join('')}</select></label>
      <div class="exercise-grid"><div><h4>腿部</h4>${rows(MusclePlan.legs)}</div>
      <div><h4>其他运动</h4>${rows(MusclePlan.other)}</div></div>`;
    document.getElementById('specialtyContent').innerHTML = `<div class="card ${result.full?'pr-ring':''}">
      <h3 class="card-title">运动记录 <small>${result.points} 分${result.bonus?' · 含奖励 '+result.bonus+' 分':''}</small></h3>
      <input aria-label="训练日期" type="date" value="${this.date}" onchange="if(this.value)Specialty.openDate(this.value)">${section}</div>
      <form class="card" onsubmit="Specialty.configure(event)"><label for="workouts" class="card-title">自定训练清单</label>
      <textarea id="workouts" rows="3" placeholder="每行一个项目，留空使用分类训练。只对未记录的日期生效。">${escapeHtml(this.names().join('\n'))}</textarea>
      <button class="btn btn-primary" type="submit">保存项目</button></form>`;
  },
  configure(event) {
    event.preventDefault();
    const names = [...new Set(document.getElementById('workouts').value.split('\n').map(s=>s.trim()).filter(Boolean))];
    STORE.setConfig({...STORE.getConfig(),workouts:names});
    this.render(); showToast('训练项目已保存','success');
  },
  edit(update) {
    const rec = Tasks._getOrCreate(this.date);
    rec.review ||= {};
    update(rec.review);
    STORE.setDaily(this.date,rec);
    this.render();
  },
  toggle(index,done) {
    this.edit(rv=>{
      rv.workout ||= this.names().map(name=>({name,done:false}));
      rv.workout[index].done=done;
    });
  },
  check(key,done) {
    this.edit(rv=>{
      rv.training ||= {};
      rv.training.checks ||= {};
      rv.training.checks[key]=done;
    });
  },
  setState(value) {
    this.edit(rv=>{
      rv.training ||= {};
      rv.training.exemption=value;
    });
  }
};
