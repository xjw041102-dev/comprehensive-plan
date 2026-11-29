// Durations belong to time blocks. The app still stores each task's deadline in dueTime.
(function (root) {
  const minutes = TaskTime.planMinute;
  const clock = n => [Math.floor(n/60)%24,n%60].map(v=>String(v).padStart(2,'0')).join(':');
  function slotsFor(tasks) {
    const groups = new Map();
    tasks.map((t,i)=>({t,i})).sort((a,b)=>(a.t.order??a.i)-(b.t.order??b.i)).forEach(({t,i})=>{
      const key = t.parallelGroup || i;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    });
    let previous = null;
    return [...groups.values()].map(ids=>{
      const t = tasks[ids[0]], end = minutes(TaskTime.due(t));
      const finished = ids.every(i=>tasks[i].completed);
      const saved = t.scheduleBlock;
      const valid = saved?.end === end && (end === null || saved.previous === previous) &&
        Number.isInteger(saved.duration) && saved.duration >= 0;
      const duration = valid ? saved.duration : previous !== null && end > previous ? end-previous : 60;
      const fixed = end !== null && ids.some(i=>tasks[i].deadlineLocked || tasks[i].completed);
      const origin = valid && Number.isInteger(saved.origin) ? saved.origin : end-duration;
      const block = {ids,end,previous,duration,fixed,finished,origin,split:valid ? saved.split : undefined};
      if (!finished && end !== null) previous = end;
      return block;
    });
  }
  function propose(original, from, to, action, whole = false) {
    const blocks = slotsFor(original);
    const source = blocks.find(b=>b.ids.includes(from)), target = blocks.find(b=>b.ids.includes(to));
    if (!source || !target || !['before','after','merge'].includes(action)) return null;
    const merging = action === 'merge', same = source === target, detach = !whole && source.ids.length > 1;
    if (same && (!detach || merging)) return null;
    const moving = detach ? [from] : source.ids.slice();
    if ((whole ? source.finished : original[from].completed) || target.finished) return {error:'已完成任务保留原截止时间'};
    const oldOrder = blocks.map(b=>b.ids.join(','));
    const first = blocks.find(b=>!b.finished && b.end !== null);
    const start = first ? first.origin : 0;
    const gainsTime = !merging && source.end === null && target.end !== null;
    let piece = source;
    if (detach) {
      const split = {id:crypto.randomUUID(),parent:source.split};
      const half = Math.floor(source.duration/2);
      piece = {...source, ids:moving, duration:half, fixed:false, split:{...split,side:1}};
      source.ids = source.ids.filter(i=>i!==from);
      source.duration -= half;
      source.split = {...split,side:0};
    } else blocks.splice(blocks.indexOf(source),1);
    if (merging) {
      if (piece.fixed && target.fixed && piece.end !== target.end) return {error:'两个固定截止时间不同'};
      if (piece.split && piece.split.id === target.split?.id && piece.split.side !== target.split.side) {
        target.duration += piece.duration;
        target.split = piece.split.parent;
      } else {
        target.duration = Math.max(target.duration,piece.duration);
        target.split = undefined;
      }
      if (piece.fixed || target.end === null) target.end = piece.end;
      target.fixed ||= piece.fixed;
      target.ids.push(...moving);
    } else {
      if (piece.end === null && target.end !== null) piece.end = target.end;
      blocks.splice(blocks.indexOf(target)+(action === 'after' ? 1 : 0),0,piece);
    }
    if (!gainsTime && blocks.every((b,i)=>oldOrder[i]===b.ids.join(',')) && blocks.length===oldOrder.length) return null;
    const tasks = original.map(t=>({...t})), preview=[];
    // Leave room for fixed blocks. A flexible task can keep its place with a blank deadline.
    const limits = new Array(blocks.length);
    let limit = TaskTime.lastMinute;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];
      limits[i] = limit;
      if (block.fixed && !block.finished) limit = block.end - block.duration;
    }
    let cursor = start, previous = null, changed = false, order = 0;
    for (const [bi,b] of blocks.entries()) {
      changed ||= oldOrder[bi]!==b.ids.join(',') || (gainsTime && b === piece);
      let end = b.end;
      const reflow = changed && (oldOrder[bi]!==b.ids.join(',') || previous!==b.previous || (gainsTime && b===piece));
      if (!b.finished && !b.fixed && end !== null && reflow) {
        const proposed = cursor + b.duration;
        end = proposed > TaskTime.lastMinute - 1440 && proposed <= limits[bi] ? proposed : null;
      }
      let group = original[b.ids[0]].parallelGroup;
      // The first member might itself be the detached singleton in another block.
      if (b.ids.length>1 && !group) group='g-'+crypto.randomUUID();
      const locked = b.ids.some(i=>original[i].deadlineLocked && !(detach && i===from));
      for (const i of b.ids) {
        const t=tasks[i];
        t.order=order++;
        if (b.ids.length>1) t.parallelGroup=group; else delete t.parallelGroup;
        if (b.finished) continue;
        if (!t.completed) {
          if (locked) t.deadlineLocked=true; else delete t.deadlineLocked;
          if (end!==null) {
            const prefix=TaskTime.prefix(t.text);
            if(prefix && TaskTime.parse(prefix[1])!==clock(end)) t.text=t.text.slice(prefix[0].length);
            t.dueTime=clock(end);
            t.scheduleBlock={end,previous,...(previous === null ? {origin:start} : {}),duration:b.duration,...(b.split ? {split:b.split} : {})};
          } else if (b.end !== null || b.split || t.scheduleBlock?.end === null) {
            // Remove any legacy title deadline too, or the UI will infer the old time again.
            const prefix = TaskTime.prefix(t.text);
            if (prefix) t.text = t.text.slice(prefix[0].length);
            t.dueTime = '';
            t.scheduleBlock = {end:null,previous,duration:b.duration,...(b.split ? {split:b.split} : {})};
          } else delete t.scheduleBlock;
        }
      }
      if (!b.finished) {
        preview.push({ids:b.ids, time:end===null?'待定':clock(end), affected:changed && (oldOrder[bi]!==b.ids.join(',') || b.ids.some(i=>TaskTime.due(original[i])!==TaskTime.due(tasks[i])))});
        if (end!==null) cursor=previous=end;
      }
    }
    return {tasks,preview};
  }
  // Append one hour without moving any existing scheduled block.
  function appendHour(tasks, members, day, now = Date.now()) {
    const beijing = new Date(now + 8 * 3600000).toISOString();
    const today = TaskTime.planDay(now);
    if (day < today || !members.length || members.some(t=>t.completed || TaskTime.due(t))) return false;
    const others = tasks.filter(t=>!members.includes(t));
    const timed = slotsFor(others).filter(b=>b.end !== null);
    const previous = timed.filter(b=>!b.finished).at(-1)?.end ?? null;
    const latest = timed.reduce((end,b)=>Math.max(end,b.end), -1);
    const start = day === today ? Math.max(latest, minutes(beijing.slice(11,16))) : latest < 0 ? 8*60 : latest;
    const end = start + 60;
    if (end > TaskTime.lastMinute) return false;
    let order = tasks.reduce((last,t,i)=>members.includes(t) ? last : Math.max(last,t.order ?? i),-1);
    for (const t of members) {
      t.order = ++order;
      t.dueTime = clock(end);
      t.scheduleBlock = {previous,end,duration:60,...(previous === null ? {origin:start} : {})};
    }
    return true;
  }
  // Keep array indices stable for inline editors and index-based connector patches.
  function sortByDeadline(tasks) {
    const slots = slotsFor(tasks);
    const ordered = [...slots].sort((a,b) =>
      Number(a.finished)-Number(b.finished) || (a.end ?? Infinity)-(b.end ?? Infinity));
    const original = tasks.map((_,i)=>i).sort((a,b)=>(tasks[a].order??a)-(tasks[b].order??b));
    if (ordered.flatMap(block=>block.ids).every((id,i)=>id===original[i])) return false;
    let order = 0;
    for (const block of ordered) {
      for (const i of block.ids) tasks[i].order = order++;
    }
    return true;
  }
  root.TaskSchedule={propose,appendHour,sortByDeadline};
})(globalThis);
