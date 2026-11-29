// A daily task owns its optional week + goal link, so moving a task never rewrites the weekly plan.
(function () {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  const title = value => String(value ?? '').trim();
  function goalsOf(plan) {
    const rows = Array.isArray(plan.goals) ? plan.goals : String(plan.goalsText || '').split('\n').filter(s => s.trim());
    return rows.map(goal => typeof goal === 'string' ? {text:goal, completed:goal.includes('✅')} : goal);
  }

  function actionsForWeek(week, goals, records, days, today) {
    if (!goals.length) return [];
    const byId = new Map(), byName = new Map(), groups = goals.map(() => []);
    function index(map, key, i) { if (key) map.set(key, map.has(key) ? -1 : i); }
    goals.forEach((goal, i) => { index(byId, goal?.id, i); index(byName, title(goal?.text), i); });
    const byDate = new Set(days), superseded = new Set(), resolved = new Map();
    const identity = (date,id) => JSON.stringify([date,id]);
    const {taskIdentity} = globalThis.TaskCarryover;
    for (const [date,record] of Object.entries(records)) {
      if (!datePattern.test(date) || !record) continue;
      function collect(task, waiting, id) {
        if (!task || !title(task.text)) return;
        const carry = waiting ? task : task.carryover;
        if (waiting) {
          const sourceTasks=records[carry.previousDate]?.tasks || [];
          const sourceTask=sourceTasks.find((t,i)=>t && taskIdentity(sourceTasks,i)===carry.previousId);
          if (!sourceTask || sourceTask.completed) return;
        }
        if (carry?.previousDate && carry?.previousId) superseded.add(identity(carry.previousDate,carry.previousId));
        let i;
        if (Object.hasOwn(task,'weeklyGoal')) {
          if (task.weeklyGoal?.week === week) i = byId.get(task.weeklyGoal.goalId);
        } else if (byDate.has(date)) {
          i = byName.get(title(task.text));
        }
        if (i === undefined && !Object.hasOwn(task,'weeklyGoal') && carry && byDate.has(carry.originDate)) {
          const originTasks = records[carry.originDate]?.tasks || [];
          const original = originTasks.find((t,i) => t && taskIdentity(originTasks,i) === carry.originId);
          if (original && !Object.hasOwn(original,'weeklyGoal')) i = byName.get(title(original.text));
        }
        if (i === undefined || i < 0) return;
        groups[i].push({date, text:title(task.text), dueTime:timePattern.test(task.dueTime || '') ? task.dueTime : '',
          id, completed:!!task.completed, waiting, order:Number(task.order) || 0,
          origin:carry && identity(carry.originDate,carry.originId)});
      }
      if (Array.isArray(record.tasks)) record.tasks.forEach((t,i,tasks) => {
        if (!t) return;
        const id=t.id || (byDate.has(date) ? taskIdentity(tasks,i) : undefined);
        collect(t,false,id);
      });
      if (Array.isArray(record.carryoverWaiting)) record.carryoverWaiting.forEach(t => collect(t,true));
      if (Array.isArray(record.carryoverResolved)) for (const key of record.carryoverResolved) {
        if (date > (resolved.get(key)||'')) resolved.set(key,date);
      }
    }
    return groups.map((rows,i) => {
      // A later scheduled copy or completed action replaces its older waiting notice.
      const active = rows.filter(row => !superseded.has(identity(row.date,row.id)));
      const kept = active.filter(row => !row.waiting || ((resolved.get(row.origin)||'') < row.date &&
        !active.some(other => !other.waiting && other.origin === row.origin && other.date >= row.date)));
      function rank(row) {
        if (row.completed) return 3;
        if (row.waiting) return 2;
        return row.date >= today ? 0 : 1;
      }
      const available = goals[i]?.completed ? kept.filter(row => row.completed) : kept;
      available.sort((a,b) => rank(a)-rank(b) || (rank(a)===0 ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
        || (TaskTime.planMinute(a.dueTime) ?? Infinity)-(TaskTime.planMinute(b.dueTime) ?? Infinity) || a.order-b.order);
      const row = available[0];
      if (!row) return null;
      return {...row, label:row.completed?'最近完成':row.waiting?'等待中':row.date<today?'上次未完成':'下一步'};
    });
  }

  function summary(row) {
    if (!row) return '';
    const dow = '日一二三四五六'[new Date(row.date+'T12:00:00').getDay()];
    return row.label+' · '+Number(row.date.slice(5,7))+'月'+Number(row.date.slice(8))+'日 周'+dow
      +(row.dueTime?' '+TaskTime.display(row.dueTime)+'前':'')+' · '+row.text;
  }

  function locate(items, snapshot, index) {
    if (!snapshot) return;
    if (snapshot.id) return items.find(item => item.id === snapshot.id);
    const item = items[index];
    if (item && !item.id && item.text === snapshot.text && items.filter(v=>v.text===snapshot.text).length === 1) return item;
  }
  function newId(prefix) { return prefix+crypto.randomUUID(); }

  function open(week, goalIndex) {
    const initial = STORE.getWeeklyPlan(week).goals[goalIndex];
    if (!initial || !title(initial.text) || initial.completed) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<form class="modal weekly-action-form" role="dialog" aria-modal="true" aria-labelledby="weeklyActionTitle">
      <h3 id="weeklyActionTitle">安排下一步</h3><p class="weekly-action-goal"></p>
      <label>日期<input name="date" type="date" required></label>
      <div class="weekly-action-load"></div>
      <label>日任务<select name="source"><option value="new">新建日任务</option></select></label>
      <div class="weekly-action-new"><label>任务内容<input name="text" type="text" placeholder="例如：投递两家实习岗位"></label>
      <label>截止时间（可选）<input name="time" type="time"></label></div>
      <div class="btn-row"><button class="btn btn-outline" type="button">取消</button><button class="btn btn-primary" type="submit">保存</button></div></form>`;
    const form = overlay.querySelector('form'), fields = form.elements;
    const saveButton = form.querySelector('[type="submit"]');
    form.querySelector('.weekly-action-goal').textContent = initial.text;
    fields.date.value = Tasks._date;
    let candidates = [];
    function onSelection() {
      const creating = fields.source.value === 'new';
      const picked = candidates[Number(fields.source.value)];
      const linkedHere = picked?.weeklyGoal?.week === week && picked.weeklyGoal.goalId === initial.id;
      form.querySelector('.weekly-action-new').hidden = !creating;
      fields.text.required = creating;
      saveButton.textContent = creating ? '添加日任务' : linkedHere ? '解除关联' : picked?.weeklyGoal ? '改为关联此目标' : '关联此任务';
    }
    function refreshOptions() {
      const date=fields.date.value;
      candidates = datePattern.test(date) ? STORE.getDaily(date)?.tasks || [] : [];
      form.querySelector('.weekly-action-load').innerHTML = datePattern.test(date) ? globalThis.PlanLoadReference?.render(date,STORE.getAllDaily()) || '' : '';
      fields.source.replaceChildren(new Option('新建日任务','new'));
      candidates.forEach((task,i) => {
        const same = task.weeklyGoal?.week === week && task.weeklyGoal.goalId === initial.id;
        fields.source.add(new Option((task.completed?'✓ ':'')+task.text+(same?'（已关联）':task.weeklyGoal?'（已关联其他目标）':''), String(i)));
      });
      onSelection();
    }
    const previousFocus = document.activeElement;
    function close() { overlay.remove(); if (previousFocus?.isConnected) previousFocus.focus(); }
    fields.date.onchange = refreshOptions;
    fields.source.onchange = onSelection;
    form.querySelector('[type="button"]').onclick = close;
    overlay.onclick = e => { if (e.target===overlay) close(); };
    overlay.onkeydown = e => { if(e.key==='Escape'){ e.preventDefault(); close(); } };
    form.onsubmit = event => {
      event.preventDefault();
      const date = fields.date.value, existing = fields.source.value !== 'new', text = fields.text.value.trim();
      if (!datePattern.test(date) || (!existing && !text)) return;
      const plan = STORE.getWeeklyPlan(week), goal = locate(plan.goals,initial,goalIndex);
      const record = STORE.getDaily(date) || {tasks:[],review:{dimensions:{}},notes:''};
      record.tasks ||= [];
      const index = Number(fields.source.value), original = existing && candidates[index];
      const task = existing ? locate(record.tasks,original,index) : null;
      if (!goal || goal.completed || (existing && (!task || JSON.stringify(task.weeklyGoal)!==JSON.stringify(original.weeklyGoal)))) {
        close(); Tasks.render(); showToast('计划已更新，请重新选择','warning'); return;
      }
      if (!goal.id) { goal.id = newId('wg_'); STORE.setWeeklyPlan(week,plan); }
      const link = {week,goalId:goal.id};
      if (existing) {
        const unlink = task.weeklyGoal?.week === week && task.weeklyGoal.goalId === goal.id;
        // An explicit unlink suppresses conservative matching of older, same-name tasks.
        task.weeklyGoal = unlink ? null : link;
      } else {
        record.tasks.push({id:newId('t_'),text,completed:false,dueTime:fields.time.value || '',punctual:'unset',
          order:record.tasks.length,weeklyGoal:link});
        if(fields.time.value)TaskSchedule.sortByDeadline(record.tasks);
      }
      STORE.setDaily(date,record);
      close(); Tasks.render(); Tasks._updateMood();
    };
    if (window._currentTab==='tasks') {
      const notes=document.getElementById('taskNotes');
      if (notes && notes.value !== (STORE.getDaily(Tasks._date)?.notes || '')) Tasks._collectForm();
    }
    refreshOptions(); document.body.appendChild(overlay); fields.date.focus();
  }
  globalThis.WeeklyActions = {goalsOf, actionsForWeek, summary, open};
})();
