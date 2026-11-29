(function (root) {
  'use strict';

  function tasksOn(records, date) {
    const list = records[date]?.tasks;
    return Array.isArray(list) ? list.filter(task => typeof task?.text === 'string' && task.text.trim()) : [];
  }

  function weekend(time) {
    const day = new Date(time).getUTCDay();
    return day === 0 || day === 6;
  }

  function estimate(date, records, today) {
    const time = Date.parse(date);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
    const isWeekend = weekend(time);
    const counts = [];
    // Only use finished calendar days with an actual task list. A recorded day
    // with no completions is a valid observation.
    for (let days = 1; days <= 28 && counts.length < 6; days++) {
      const past = time - days * 86400000;
      if (weekend(past) !== isWeekend) continue;
      const key = new Date(past).toISOString().slice(0, 10);
      if (key >= today) continue;
      const tasks = tasksOn(records, key);
      if (tasks.length) counts.push(tasks.filter(task => task.completed).length);
    }
    counts.sort((a, b) => a - b);
    const middle = Math.floor(counts.length / 2);
    const median = counts.length < 3 ? null : (counts[middle] + counts[Math.floor((counts.length - 1) / 2)]) / 2;
    return {planned: tasksOn(records, date).length, sample: counts.length, median, isWeekend};
  }

  function render(date, records) {
    const now = new Date();
    const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    const ref = estimate(date, records, today);
    if (!ref) return '';
    const summary = ref.median === null ? '' : ' · 近 ' + ref.sample + ' 个有计划的' +
      (ref.isWeekend ? '周末日' : '工作日') + '完成中位数 ' + ref.median + ' 项';
    return '<div class="add-hint">当天已排 ' + ref.planned + ' 项' + summary + '</div>';
  }

  root.PlanLoadReference = {estimate, render};
})(typeof window === 'undefined' ? globalThis : window);
