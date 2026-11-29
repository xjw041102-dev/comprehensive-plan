(function (root) {
  'use strict';
  const dayMs = 86400000;
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const offsetDate = (day, offset) => new Date(Date.parse(day) + offset * dayMs).toISOString().slice(0, 10);
  const title = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const normalize = value => title(value).normalize('NFKC').toLowerCase();
  const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const actions = item => Array.isArray(item?.tasks) ? item.tasks : [];
  const keyFor = ref => JSON.stringify([ref.originDate, ref.originId]);

  function actionLabel(text) {
    // Historical plans often include their deadline in the title. Retain quantities,
    // chapters and ordinary parentheticals; strip only an explicit deadline or labelled note.
    return normalize(text).replace(/^(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:之前|以前|前)(?!往)\s*[:：·-]?\s*/u, '')
      .replace(/\s*\((?:[^()，,：:]{0,10}素材|参考(?:资料)?|备注|链接)\s*:[^()]+\)\s*$/u, '').trim();
  }
  function byAction(tasks) {
    const result = new Map();
    for (const task of tasks) {
      const label = actionLabel(task?.text);
      if (label) result.set(label, result.has(label) ? null : task);
    }
    return result;
  }
  function stableId(key) {
    let hash = 14695981039346656037n;
    for (const byte of new TextEncoder().encode(key)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
    return hash.toString(36);
  }
  const hasOrigin = ref => validDate(ref?.originDate) && typeof ref.originId === 'string' && !!ref.originId;

  function simplify(text) {
    // Only shrink explicit quantities; keep fields such as chapter numbers and dates intact.
    const smaller = text.replace(/(投递|联系|筛选|投|整理|修改|复习|阅读|写完|完成)\s*([2-9]\d*|[两二三四五六七八九十]+)\s*(个岗位|家|份|项|页|道题|段|篇|封)/u, (_, verb, amount, unit) => verb + '1' + unit);
    if (smaller !== text) return smaller;
    return '为「' + text + '」写下第一个可执行的步骤及完成标准';
  }

  function identity(tasks, index) {
    const task = tasks[index];
    if (typeof task.id === 'string' && task.id) return task.id;
    const text = normalize(task.text);
    return 'legacy:' + stableId(text) + ':' + tasks.slice(0, index).filter(t => normalize(t?.text) === text).length;
  }

  function waitingOn(daily, date) {
    const waiting = new Map();
    const days = Object.keys(daily).filter(day => day <= date &&
      (Array.isArray(daily[day]?.carryoverWaiting) || Array.isArray(daily[day]?.carryoverResolved))).sort();
    for (const day of days) {
      const record = daily[day];
      for (const entry of record.carryoverWaiting || []) {
        if (hasOrigin(entry) && title(entry.text)) waiting.set(keyFor(entry), {...entry, waitingSince: day});
      }
      for (const id of record.carryoverResolved || []) waiting.delete(id);
    }
    return waiting;
  }

  function draft(daily, date) {
    if (!validDate(date)) throw new Error('无效的计划日期');
    const previousDate = offsetDate(date, -1);
    const targetTasks = actions(daily[date]);
    const sourceTasks = actions(daily[previousDate]);
    const sourceActions = byAction(sourceTasks), scheduledActions = byAction(targetTasks);
    const waiting = waitingOn(daily, date);
    const present = new Set(targetTasks.map(t => normalize(t?.text)).filter(Boolean));
    const origins = new Set(targetTasks.filter(t => hasOrigin(t?.carryover)).map(t => keyFor(t.carryover)));
    const suggestions = [];
    const add = (candidate, isWaiting) => {
      const key = keyFor(candidate);
      if (origins.has(key) || present.has(normalize(candidate.text))) return;
      const label = actionLabel(candidate.text), scheduled = scheduledActions.get(label);
      if (!isWaiting && scheduled && sourceActions.get(label)) {
        const a = candidate.weeklyGoal, b = scheduled.weeklyGoal;
        if (!a || !b || (a.week === b.week && a.goalId === b.goalId)) return;
      }
      origins.add(key);
      present.add(normalize(candidate.text));
      const repeated = candidate.count >= 2;
      const proposedAction = isWaiting || (repeated && /(?:等待|等候|等(?:待)?[^，。]{0,10}(?:回复|审核|反馈|审批))/.test(candidate.text)) ? 'wait' : repeated ? 'split' : 'carry';
      suggestions.push({...candidate, key, isWaiting, proposedAction,
        proposedText: proposedAction === 'split' ? simplify(candidate.text) : candidate.text});
    };
    const unfinished = sourceTasks.map((task, index) => ({task, index}))
      .filter(({task}) => task && !task.completed && title(task.text))
      .sort((a, b) => Number(!!b.task.weeklyGoal) - Number(!!a.task.weeklyGoal) ||
        (a.task.order ?? a.index) - (b.task.order ?? b.index));
    for (const {task, index} of unfinished) {
      // Old imports may have no id. Include an occurrence for identical renamed-free rows.
      const previousId = identity(sourceTasks, index);
      const history = hasOrigin(task.carryover) ? task.carryover : null;
      const candidate = {originDate: history?.originDate || previousDate, originId: history?.originId || previousId,
        previousDate, previousId, count: (Number.isSafeInteger(history?.count) && history.count > 0 ? history.count : 0) + 1,
        originalText: title(history?.originalText) || title(task.text), text: task.text.trim(),
        dueTime: validTime(task.dueTime) ? task.dueTime : '',
        ...(Object.hasOwn(task, 'weeklyGoal') ? {weeklyGoal: task.weeklyGoal} : {})};
      if (!waiting.has(keyFor(candidate))) add(candidate, false);
    }
    for (const entry of waiting.values()) {
      const source = actions(daily[entry.previousDate]);
      const task = source.find((t, i) => t && identity(source, i) === entry.previousId);
      if (task && !task.completed) add(entry, true);
    }
    return {date, previousDate, suggestions};
  }

  function reviewed(daily, date, candidate, {action, text, dueTime}) {
    const current = draft(daily, date).suggestions.find(s => s.key === candidate.key);
    if (!current || JSON.stringify(current) !== JSON.stringify(candidate)) throw new Error('来源或计划已变化，请重新查看草案');
    const newText = title(text);
    if (!newText || newText.length > 2000 || (dueTime && !validTime(dueTime))) throw new Error('请填写有效的任务和截止时间');
    if (!['carry', 'split', 'wait'].includes(action)) throw new Error('请选择如何处理');
    if (action === 'split' && normalize(newText) === normalize(current.text)) throw new Error('请写一个更小的下一步');
    const rec = structuredClone(daily[date] || {tasks: [], review: {dimensions: {}}, notes: ''});
    const {originDate, originId, previousDate, previousId, originalText, count} = current;
    const ref = {originDate, originId, previousDate, previousId, originalText, count};
    const link = Object.hasOwn(current, 'weeklyGoal') ? {weeklyGoal: current.weeklyGoal} : {};
    if (action === 'wait') {
      if (current.isWaiting) throw new Error('这项任务已经在等待中');
      rec.carryoverWaiting = [...(rec.carryoverWaiting || []), {...ref, ...link, text: newText, dueTime: dueTime || ''}];
    } else {
      const tasks = actions(rec);
      if (tasks.some(t => normalize(t?.text) === normalize(newText))) throw new Error('这项任务已经排在当天');
      // The same origin accepted on two offline devices resolves to a single task in sync-core's id merge.
      const id = 'carry_' + date + '_' + stableId(current.key);
      if (tasks.some(t => t.id === id)) throw new Error('这项任务已经排在当天');
      rec.tasks = [...tasks, {id, text: newText, dueTime: dueTime || '', completed: false, punctual: 'unset',
        order: tasks.reduce((n,t) => Math.max(n, Number.isFinite(t.order) ? t.order + 1 : 0), tasks.length),
        ...link, carryover: ref}];
      if (current.isWaiting) rec.carryoverResolved = [...new Set([...(rec.carryoverResolved || []), current.key])];
    }
    return rec;
  }
  root.TaskCarryover = {validDate, offsetDate, waitingOn, taskIdentity: identity, draft, reviewed};
})(globalThis);
