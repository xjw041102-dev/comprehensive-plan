(function (root) {
  function parse(value) {
    const s = String(value ?? '').normalize('NFKC').trim();
    if (!s) return '';
    const m = /^(\d{1,2}):?(\d{2})$/.exec(s);
    return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null;
  }
  // Only an explicit deadline at the start of a legacy title is recoverable here.
  function prefix(text) {
    return /^\s*((?:[01]?\d|2[0-3])[:：][0-5]\d)\s*(?:之前|以前|前)(?!后|往)\s*(?=\S)/u.exec(text || '');
  }
  function due(task) {
    const p = !task.parallelGroup && prefix(task.text);
    return parse(task.dueTime) || (p && parse(p[1])) || '';
  }
  function name(task) {
    const p = prefix(task.text);
    return p && (task.dueTime || !task.parallelGroup) ? task.text.slice(p[0].length) : task.text;
  }
  const dayMinutes = 24 * 60;
  const cutoff = 2 * 60;
  const lastMinute = dayMinutes + cutoff;
  function planMinute(clock) {
    if (!clock) return null;
    const minute = Number(clock.slice(0,2)) * 60 + Number(clock.slice(3));
    return minute <= cutoff ? dayMinutes + minute : minute;
  }
  function planDay(now = Date.now()) {
    // The full 02:00 minute belongs to the preceding plan, in Beijing time.
    return new Date(now + (8 * 60 - cutoff - 1) * 60000).toISOString().slice(0,10);
  }
  function display(clock) {
    return planMinute(clock) >= dayMinutes ? '次日 ' + clock : clock;
  }
  function status(task, day, now = Date.now()) {
    const deadline = due(task);
    const end = deadline ? Date.parse(day + 'T00:00:00+08:00') + (planMinute(deadline) + 1) * 60000 : NaN;
    const clicked = task.completed && typeof task.completed_at === 'string' ? Date.parse(task.completed_at) : NaN;
    if (Number.isFinite(clicked)) {
      const local = new Date(clicked + 8 * 3600000).toISOString();
      const clock = (local.slice(0, 10) === day ? '' : local.slice(5, 10) + ' ') + local.slice(11, 16);
      if (Number.isFinite(end)) return clicked < end ? ['on-time', '及时', clock] : ['late', '超时', clock];
      if (task.punctual === 'on-time') return ['on-time','及时',clock];
      if (task.punctual === 'late') return ['late','超时',clock];
      return ['', '完成', clock];
    }
    if (!task.completed && Number.isFinite(end) && now >= end && planDay(now) === day) return ['overdue', '已超时', ''];
    return {'on-time':['on-time','及时',''],late:['late','超时','']}[task.punctual] || ['', '', ''];
  }
  root.TaskTime = {parse, prefix, due, name, status, planMinute, planDay, display, lastMinute};
})(globalThis);
