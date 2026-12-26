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
