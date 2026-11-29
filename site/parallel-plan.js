// Group membership is explicit and local to a single day's task list.
const ParallelPlan = {
  badge(task, date) {
    const [kind, label, clock] = TaskTime.status(task, date);
    return label ? `<span class="pp-timing ${kind}">${label}${clock ? ` <time datetime="${escapeAttr(task.completed_at)}">${clock}</time>` : ''}</span>` : '';
  },
  refreshTiming(tasks) {
    const list = document.querySelector('.pp-slots');
    if (!list || !list.getClientRects().length) return;
    tasks ||= Tasks._getOrCreate().tasks;
    for (const row of list.querySelectorAll('.pp-row')) {
      const task = tasks[Number(row.dataset.taskIndex)];
      if (!task) continue;
      const host = row.querySelector('.pp-badge');
      const html = this.badge(task, Tasks._date);
      if (host.innerHTML !== html) host.innerHTML = html;
      row.classList.toggle('is-overdue', !!host.querySelector('.overdue'));
    }
  },
  toggleLock(index) {
    if (this.active && this.active.finish() === false) return;
    const rec = Tasks._getOrCreate();
    const task = rec.tasks[index];
    if (!task || !TaskTime.due(task)) return;
    const members = rec.tasks.filter(t=>t === task || (task.parallelGroup && t.parallelGroup === task.parallelGroup));
    const lock = !members.some(t=>t.deadlineLocked);
    for (const t of members) {
      if (lock) t.deadlineLocked = true;
      else delete t.deadlineLocked;
    }
    STORE.setDaily(Tasks._date, rec);
    const button = document.querySelector(`.pp-row[data-task-index="${index}"]`)?.closest('.pp-slot').querySelector('.pp-lock');
    if (button) this.updateLock(button, true, lock);
  },
  updateLock(button, visible, locked) {
    button.hidden = !visible;
    button.setAttribute('aria-pressed', String(locked));
    button.title = locked ? '解除固定截止时间' : '固定截止时间';
    button.setAttribute('aria-label', button.title);
  },
  rows(tasks) {
    const groups=new Map();
    for(const i of tasks.map((_,i)=>i).sort((a,b)=>(tasks[a].order??a)-(tasks[b].order??b))){
      const t=tasks[i], key=t.parallelGroup || i;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push({t,i});
    }
    return '<div class="pp-slots">'+[...groups.values()].sort((a,b)=>Number(a.every(({t})=>t.completed))-Number(b.every(({t})=>t.completed))).map(items=>{
      const {t,i}=items[0], parallel=items.length>1;
      const due=TaskTime.due(t), time=due || '设时间';
      const completedMember=items.some(({t})=>t.completed);
      const locked=completedMember || items.some(({t})=>t.deadlineLocked);
      const label=completedMember?'已完成的任务固定此截止时间':locked?'解除固定截止时间':'固定截止时间';
      return `<section class="pp-slot ${parallel?'pp-parallel':''}"><div class="pp-when"><div class="pp-clock-line">
        <button class="pp-time" ${TaskTime.planMinute(due)>=1440?'data-overnight':''} aria-label="修改${escapeAttr(TaskTime.display(due)||time)}截止时间" onclick="ParallelPlan.edit(${i},'time')">${escapeHtml(time)}${due?'<small>前</small>':''}</button>
        ${items.every(({t})=>t.completed)?'':`<button type="button" class="pp-lock" ${completedMember?'disabled':''} aria-pressed="${locked}" aria-label="${label}" title="${label}" ${due?'':'hidden'} onclick="ParallelPlan.toggleLock(${i})"><svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4.5" y="8.5" width="11" height="8" rx="2"/><path class="pp-shackle" d="M7 8.5v-3a3 3 0 0 1 6 0v3"/></svg></button>`}</div>
        ${parallel?'<button type="button" class="pp-kind pp-group-drag" title="拖动整个并行时段" aria-label="拖动整个并行时段">并行</button>':''}</div>
        <div class="pp-items">${items.map(({t,i})=>`<div class="pp-row${TaskTime.status(t,Tasks._date)[0]==='overdue'?' is-overdue':''}${t.completed?' is-complete':''}" data-task-index="${i}">
          <button type="button" class="pp-check" aria-pressed="${!!t.completed}" aria-label="${t.completed?'取消完成':'勾选'}${escapeAttr(t.text||'')}" onclick="Tasks.toggleCheck(${i})">${t.completed?'✓':''}</button>
          <button class="pp-name" onclick="ParallelPlan.edit(${i},'name')">${escapeHtml(TaskTime.name(t)||'任务内容')}</button>
          <span class="pp-badge">${this.badge(t,Tasks._date)}</span>
          <button class="pp-more" aria-label="任务选项：${escapeAttr(t.text||'')}" title="任务选项 · 拖动排序或并行" onclick="ParallelPlan.edit(${i},'menu')">···</button>
        </div>`).join('')}</div></section>`;
    }).join('')+'</div>';
  },
  edit(index, mode) {
    const row = document.querySelector(`.pp-row[data-task-index="${index}"]`);
    if (!row) return;
    const previous = this.active;
    if (previous) {
      const toggle = previous.row === row && previous.mode === mode;
      if (previous.finish() === false) return;
      if (toggle) return;
    }

    const date = Tasks._date;
    const initial = Tasks._getOrCreate(date).tasks[index];
    if (!initial) return;
    const slot = row.closest('.pp-slot');
    const timeButton = slot.querySelector('.pp-time');
    const more = row.querySelector('.pp-more');
    const anchor = mode === 'time' ? timeButton : row.querySelector(mode === 'name' ? '.pp-name' : '.pp-more');
    const editor = document.createElement('div');
    editor.id = 'parallelTaskEditor';
    editor.className = 'pp-inline pp-inline-' + mode;
    const inlineField = mode === 'name' || mode === 'time';
    if (inlineField) {
      anchor.hidden = true;
      anchor.after(editor);
    } else {
      row.after(editor);
      more.setAttribute('aria-expanded', 'true');
    }
    if (mode === 'time') slot.classList.add('pp-editing-time');

    const current = () => {
      if (Tasks._date !== date) return null;
      const rec = Tasks._getOrCreate(date);
      const i = initial.id ? rec.tasks.findIndex(t => t.id === initial.id) : index;
      const task = rec.tasks[i];
      if (!task || (!initial.id && task.text !== initial.text)) return null;
      return {rec, i, task};
    };
    const close = (focus = false) => {
      if (this.active?.editor !== editor) return;
      this.active = null;
      editor.remove();
      anchor.hidden = false;
      slot.classList.remove('pp-editing-time');
      more.setAttribute('aria-expanded', 'false');
      if (focus && anchor.isConnected) anchor.focus();
    };
    let control;
    const finish = () => {
      if (inlineField && editor.isConnected) {
        const state = current();
        const value = mode === 'time' ? TaskTime.parse(control.value) : control.value.trim();
        if (value === null) {
          control.setCustomValidity('请输入有效时间，例如 15:30 或 1530');
          control.reportValidity();
          return false;
        }
        if (state && mode === 'name' && value && value !== (TaskTime.name(initial) || '')) {
          if (!state.task.dueTime) state.task.dueTime = TaskTime.due(state.task);
          state.task.text = value;
          STORE.setDaily(date, state.rec);
          anchor.textContent = value;
          row.querySelector('.pp-check').setAttribute('aria-label', (state.task.completed ? '取消完成' : '勾选') + value);
          more.setAttribute('aria-label', '任务选项：' + value);
        }
        if (state && mode === 'time' && (value !== (initial.dueTime || '') || TaskTime.prefix(initial.text))) {
          for (const t of state.rec.tasks) {
            if (t === state.task || (state.task.parallelGroup && t.parallelGroup === state.task.parallelGroup)) {
              const prefix = TaskTime.prefix(t.text);
              if (prefix) t.text = t.text.slice(prefix[0].length);
              if (t.dueTime !== value) delete t.scheduleBlock;
              if (!value) delete t.deadlineLocked;
              t.dueTime = value;
            }
          }
          const reordered = value !== TaskTime.due(initial) && TaskSchedule.sortByDeadline(state.rec.tasks);
          STORE.setDaily(date, state.rec);
          if (reordered) {
            const list = slot.parentElement;
            const sections = [...list.children].sort((a,b) => {
              const first = section => state.rec.tasks[Number(section.querySelector('.pp-row').dataset.taskIndex)].order;
              return first(a)-first(b);
            });
            sections.forEach((section,i) => {
              if (list.children[i] !== section) list.insertBefore(section,list.children[i]);
            });
          }
          timeButton.textContent = value || '设时间';
          timeButton.toggleAttribute('data-overnight', TaskTime.planMinute(value)>=1440);
          if (value) timeButton.append(Object.assign(document.createElement('small'), {textContent:'前'}));
          timeButton.setAttribute('aria-label', '修改' + (TaskTime.display(value) || '设时间') + '截止时间');
          const lock = slot.querySelector('.pp-lock');
          if (lock) this.updateLock(lock, !!value, !!state.task.deadlineLocked);
          this.refreshTiming(state.rec.tasks);
          Tasks._refreshWeekActions();
        }
      }
      close();
    };
    this.active = {row, mode, editor, finish};
    function button(label, action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.onclick = action;
      editor.append(b);
      return b;
    }
    const switchTo = next => {
      close();
      this.edit(index, next);
    };
    editor.onkeydown = e => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      if (e.key === 'Enter' && e.target === control && !(control instanceof HTMLSelectElement)) {
        e.preventDefault();
        if (inlineField) { if (finish() !== false) anchor.focus(); }
        else addMember();
      }
    };

    if (mode === 'menu') {
      button('添加并行任务', () => switchTo('add'));
      const state = current();
      if (state?.rec.tasks.some(t => t !== state.task && t.id && !t.parallelGroup)) button('并入已有任务', () => switchTo('join'));
      button('修改截止时间', () => switchTo('time'));
      if (initial.parallelGroup) button('移出并行组', () => {
        const s = current();
        if (!s) return close();
        applySchedule(s,s.i,s.i,'after');
      });
      if (!(initial.completed_at && initial.completed && TaskTime.due(initial))) button('及时状态 · ' + ({'on-time':'及时',late:'未及时'}[initial.punctual] || '未设置'), () => {
        const s = current(); close(); if (s) Tasks.cyclePunctual(s.i);
      });
      button('删除任务', () => { const s = current(); close(); if (s) Tasks.delCheck(s.i); });
      editor.querySelector('button').focus({preventScroll:true});
      return;
    }

    const joining = mode === 'join';
    control = document.createElement(joining ? 'select' : mode === 'name' ? 'textarea' : 'input');
    control.setAttribute('aria-label', {time:'截止时间', name:'任务名称', add:'并行任务名称', join:'选择已有任务'}[mode]);
    if (joining) {
      const s = current();
      if (!s) return close();
      for (const t of s.rec.tasks) if (t !== s.task && t.id && !t.parallelGroup) control.add(new Option(t.text, t.id));
    } else if (mode === 'name') {
      control.rows = 1;
      control.value = TaskTime.name(initial) || '';
    } else if (mode === 'time') {
      control.type = 'text';
      control.inputMode = 'numeric';
      control.placeholder = 'HH:MM';
      control.autocomplete = 'off';
      control.value = TaskTime.due(initial);
      control.oninput = () => control.setCustomValidity('');
    } else {
      control.type = 'text';
      control.placeholder = '并行任务名称';
    }
    editor.append(control);
    if (mode === 'name') {
      const resize = () => { control.style.height = 'auto'; control.style.height = control.scrollHeight + 'px'; };
      resize();
      control.oninput = resize;
    }
    if (mode === 'time') {
      button('完成', () => { if (finish() !== false) anchor.focus(); });
      if (!TaskTime.due(initial) && !initial.completed && date >= TaskTime.planDay()) button('排 1 小时', () => {
        const s = current();
        if (!s) return close();
        const members = s.rec.tasks.filter(t=>t===s.task || (s.task.parallelGroup && t.parallelGroup===s.task.parallelGroup));
        if (members.some(t=>t.completed || TaskTime.due(t))) { close(); Tasks.render(); return; }
        if (TaskSchedule.appendHour(s.rec.tasks,members,date)) { TaskSchedule.sortByDeadline(s.rec.tasks); saveAndRender(s); }
        else { control.placeholder = '手动设时间'; control.focus(); }
      });
      if (TaskTime.due(initial)) button('清除', () => { control.value = ''; finish(); anchor.focus(); });
    }
    if (inlineField) {
      if (mode === 'name') editor.onfocusout = () => queueMicrotask(() => {
        if (this.active?.editor === editor && !editor.contains(document.activeElement)) finish();
      });
    } else {
      button(joining ? '并入' : '添加', addMember);
      button('取消', () => close(true));
    }
    control.focus();
    if (mode === 'time') control.select();
    if (mode === 'name') control.setSelectionRange(control.value.length, control.value.length);

    function saveAndRender(s) {
      // Re-rendering the list also rebuilds the notes field.
      const notes = document.getElementById('taskNotes');
      if (notes) s.rec.notes = notes.value;
      close();
      STORE.setDaily(date, s.rec);
      Tasks.render();
      Tasks._updateMood();
    }
    function addMember() {
      const s = current();
      if (!s) return close();
      const value = control.value.trim();
      if (!value) { control.focus(); return; }
      const member = joining ? s.rec.tasks.find(t => t.id === value && !t.parallelGroup)
        : {id:'t' + crypto.randomUUID(), text:value, completed:false, order:s.rec.tasks.length, punctual:'unset'};
      if (!member || member === s.task) return close();
      if (!joining) s.rec.tasks.push(member);
      applySchedule(s,s.rec.tasks.indexOf(member),s.i,'merge');
    }
    function applySchedule(s,from,to,action) {
      const proposal = TaskSchedule.propose(s.rec.tasks,from,to,action);
      if (proposal?.error) { showToast(proposal.error,'warning'); return; }
      if (!proposal) return close();
      s.rec.tasks = proposal.tasks;
      saveAndRender(s);
    }
  }
};
document.addEventListener('pointerdown', e => {
  const active = ParallelPlan.active;
  if (!active || active.editor.contains(e.target) || (active.mode === 'menu' && active.row.querySelector('.pp-more').contains(e.target))) return;
  if (active.mode !== 'time' || e.target.closest('.pp-more,.pp-group-drag')) active.finish();
}, true);
document.addEventListener('click', e => {
  const active = ParallelPlan.active;
  if (active?.mode === 'time' && !active.editor.contains(e.target) && !e.target.closest('.pp-time')) active.finish();
}, true);

// Re-evaluate the visible day at minute boundaries, including after sleep.
let timingTimer;
function scheduleTaskTiming() {
  clearTimeout(timingTimer);
  if (document.hidden) return;
  ParallelPlan.refreshTiming();
  timingTimer = setTimeout(scheduleTaskTiming, 60000 - Date.now() % 60000);
}
window.addEventListener('pageshow', scheduleTaskTiming);
document.addEventListener('visibilitychange', scheduleTaskTiming);
