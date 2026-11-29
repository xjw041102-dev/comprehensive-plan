const Preferences = {
  defaults: {rate:75, sleep:8, screen:2, taskWeight:60, sportWeight:10, habitWeight:20, screenWeight:10},
  get() { return {...this.defaults, ...STORE.getConfig().targets}; },
  weighted(task, sport, habit, screen) {
    const w = this.get();
    return (task*w.taskWeight + sport*w.sportWeight + habit*w.habitWeight + screen*w.screenWeight)/100;
  },
  form() {
    const values = this.get();
    return `<form class="card" onsubmit="Preferences.save(event)"><div class="card-title">评分参考值</div>
      ${[['rate','任务完成率（%）',1,100,1],['sleep','睡眠时长（小时）',1,24,0.5],['screen','碎片时间上限（小时）',0,24,0.5],
        ['taskWeight','任务权重（%）',0,100,1], ['sportWeight','运动权重（%）',0,100,1],
        ['habitWeight','生活习惯权重（%）',0,100,1], ['screenWeight','电子产品权重（%）',0,100,1]].map(([name,label,min,max,step]) =>
        `<label class="habit-row"><span>${label}</span><input type="number" name="${name}" required min="${min}" max="${max}" step="${step}" value="${Number(values[name])}" style="width:6em"></label>`).join('')}
      <button type="submit" class="btn btn-outline btn-sm">保存参考值</button></form>`;
  },
  save(event) {
    event.preventDefault();
    const targets = Object.fromEntries(Array.from(new FormData(event.target), ([key,value]) => [key,Number(value)]));
    if (targets.taskWeight+targets.sportWeight+targets.habitWeight+targets.screenWeight !== 100) {
      showToast('四项权重合计应为 100%','warning'); return;
    }
    STORE.setConfig({...STORE.getConfig(),targets});
    Stats.render(); showToast('已保存','success');
  }
};

const PublicBackup = {
  tables: {daily_records:{}, weekly_plans:{}, monthly_plans:{}, annual_goals:[], config:{}, special_records:{}, reward_log:[]},
  capture() {
    const data = Object.fromEntries(Object.entries(this.tables).map(([name,empty]) => [name,STORE._read(name,empty)]));
    return {format:'comprehensive-plan-public',version:1,data};
  },
  validate(backup) {
    if (backup?.format !== 'comprehensive-plan-public' || backup.version !== 1 || !backup.data) throw Error('请选择公开版导出的 JSON 备份');
    for (const [name,empty] of Object.entries(this.tables)) {
      const value = backup.data[name];
      if (!value || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(empty)) throw Error('备份缺少有效的记录表');
    }
  },
  restore(backup) {
    const previous = this.capture();
    const saved = [];
    try {
      for (const name of Object.keys(this.tables)) {
        STORE._write(name,backup.data[name]);
        saved.push(name);
      }
    } catch (error) {
      for (const name of saved.reverse()) STORE._write(name,previous.data[name]);
      throw error;
    }
  }
};
