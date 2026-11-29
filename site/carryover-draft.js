/* Review uncompleted tasks using the same candidate builder as the planning API. */
const CarryoverDraft = {
  shown: {},
  render(selectedDate, today) {
    const tomorrow = TaskCarryover.offsetDate(today, 1);
    if (selectedDate !== today && selectedDate !== tomorrow) return '';
    const daily = STORE.getAllDaily();
    const dates = selectedDate === today ? [today, tomorrow] : [tomorrow];
    const sections = [];
    const byDate = {};
    for (const date of dates) {
      const {suggestions} = TaskCarryover.draft(daily, date);
      byDate[date] = suggestions;
      if (!suggestions.length) continue;
      const label = date === today ? '今日顺延草案' : '明日顺延草案';
      const currentLoad = window.PlanLoadReference?.render?.(date, daily) || '';
      sections.push('<details class="card carryover-draft" data-carry-date="' + date + '"><summary><strong>' + label +
        '</strong> · ' + suggestions.length + ' 项</summary>' + currentLoad +
        suggestions.map((item, i) => this.row(item, i)).join('') + '</details>');
    }
    this.shown = byDate;
    return sections.join('');
  },
  row(item, index) {
    const h = escapeHtml, a = escapeAttr;
    const wait = item.proposedAction === 'wait';
    const ref = item.isWaiting ? '等待中 · ' + item.waitingSince : '原定 ' + item.originDate +
      (item.count >= 2 ? ' · 第 ' + item.count + ' 次顺延' : '');
    return '<div class="carryover-item" data-carry-index="' + index + '"><div class="carryover-title">' +
      h(item.text) + '</div><small>' + h(ref) + (item.weeklyGoal ? ' · 周目标' : '') + '</small>' +
      '<div class="carryover-editor"><label>处理方式<select class="carryover-action" onchange="CarryoverDraft.change(this)">' +
      '<option value="carry"' + (item.proposedAction === 'carry' ? ' selected' : '') + '>继续安排</option>' +
      '<option value="split"' + (item.proposedAction === 'split' ? ' selected' : '') + '>拆成下一步</option>' +
      '<option value="wait"' + (wait ? ' selected' : '') + '>等待</option></select></label>' +
      '<label>任务<input class="carryover-text" maxlength="2000" value="' + a(item.proposedText) + '"></label>' +
      '<label>截止时间<input class="carryover-time" type="time" value="' + a(item.dueTime) + '"></label>' +
      '<button type="button" class="btn btn-outline btn-sm" onclick="CarryoverDraft.apply(this)"' +
      (wait && item.isWaiting ? ' disabled' : '') + '>' + (wait ? (item.isWaiting ? '等待中' : '确认等待') : '确认加入') + '</button></div></div>';
  },
  context(el) {
    const panel = el.closest('[data-carry-date]');
    const row = el.closest('[data-carry-index]');
    return {date: panel.dataset.carryDate, row, candidate: this.shown[panel.dataset.carryDate]?.[Number(row.dataset.carryIndex)]};
  },
  change(el) {
    const {row, candidate} = this.context(el);
    if (!candidate) return;
    const input = row.querySelector('.carryover-text');
    if (el.value === 'split' && candidate.proposedAction === 'split') input.value = candidate.proposedText;
    else if (el.value === 'split' && input.value === candidate.text) { input.value = ''; input.focus(); }
    else if (!input.value || input.value === candidate.proposedText) input.value = candidate.text;
    const btn = row.querySelector('button');
    btn.disabled = el.value === 'wait' && candidate.isWaiting;
    btn.textContent = el.value === 'wait' ? (candidate.isWaiting ? '等待中' : '确认等待') : '确认加入';
  },
  apply(el) {
    const {date, row, candidate} = this.context(el);
    if (!candidate) return;
    try {
      const action = row.querySelector('.carryover-action').value;
      const updated = TaskCarryover.reviewed(STORE.getAllDaily(), date, candidate, {action,
        text: row.querySelector('.carryover-text').value, dueTime: row.querySelector('.carryover-time').value});
      if(action!=='wait' && updated.tasks?.at(-1)?.dueTime)TaskSchedule.sortByDeadline(updated.tasks);
      STORE.setDaily(date, updated);
      showToast(action === 'wait' ? '已列入等待' : '已加入 ' + date + ' 的计划', 'success');
    } catch (error) {
      showToast(error.message, 'error');
      if (!error.message.includes('来源或计划已变化')) return;
    }
    // Preserve unsubmitted text while the task list and weekly summaries re-render.
    const fields = ['taskNotes', 'newWeekGoal'].map(id => document.getElementById(id)).filter(control => control && control.value !== control.defaultValue)
      .map(control => [control.id, control.value]);
    const openDates = new Set([...document.querySelectorAll('[data-carry-date][open]')].map(panel => panel.dataset.carryDate));
    const edits = new Map();
    for (const other of document.querySelectorAll('[data-carry-index]')) {
      const entry = this.context(other);
      if (!entry.candidate || other === row) continue;
      const signature = JSON.stringify([entry.date, entry.candidate]);
      edits.set(signature, {action: other.querySelector('select').value, text: other.querySelector('.carryover-text').value, time: other.querySelector('.carryover-time').value});
    }
    Tasks.render();
    for (const [id, value] of fields) { const control = document.getElementById(id); if (control) control.value = value; }
    for (const panel of document.querySelectorAll('[data-carry-date]')) panel.open = openDates.has(panel.dataset.carryDate);
    for (const other of document.querySelectorAll('[data-carry-index]')) {
      const entry = this.context(other);
      const edit = edits.get(JSON.stringify([entry.date, entry.candidate]));
      if (!edit) continue;
      const select = other.querySelector('select');
      select.value = edit.action;
      const btn = other.querySelector('button');
      btn.disabled = edit.action === 'wait' && entry.candidate.isWaiting;
      btn.textContent = edit.action === 'wait' ? (entry.candidate.isWaiting ? '等待中' : '确认等待') : '确认加入';
      other.querySelector('.carryover-text').value = edit.text;
      other.querySelector('.carryover-time').value = edit.time;
    }
  }
};
