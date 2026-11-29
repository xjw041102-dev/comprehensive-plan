// A task is moved only on release. The preview never mutates the day record.
(() => {
  let drag, ignoreClick;
  const clearTarget = () => {
    clearTimeout(drag.dwell);
    drag.panel?.remove();
    drag.panel=null;
    drag.proposal=null;
    drag.gap?.remove();
    drag.gap = null;
    drag.slot?.classList.remove('drop-before','drop-after','drop-hover');
    drag.slot = null;
    drag.action = '';
  };
  function preview(action) {
    const d=drag;
    const result=TaskSchedule.propose(d.tasks,d.from,d.to,action,d.whole);
    d.proposal=result;
    if (!result) return;
    const panel=document.createElement('div');
    panel.className='pp-schedule-preview';
    panel.setAttribute('role','status');
    if (result.error) {
      panel.classList.add('pp-preview-conflict');
      panel.textContent=result.error;
    } else {
      const affected=result.preview.filter(b=>b.affected);
      const center=affected.findIndex(b=>b.ids.includes(d.from));
      const offset=Math.max(0,Math.min(center-1,affected.length-4));
      for (const b of affected.slice(offset,offset+4)) {
        const line=document.createElement('div'), time=document.createElement('b'), name=document.createElement('span');
        time.textContent=b.time==='待定'?b.time:TaskTime.display(b.time);
        name.textContent=b.ids.map(i=>TaskTime.name(d.tasks[i])).join(' ＋ ');
        line.append(time,name); panel.append(line);
      }
      if (affected.length>4) panel.append('另有 '+(affected.length-4)+' 个时段调整');
    }
    document.body.append(panel);
    d.panel=panel;
    const bounds=d.slot.getBoundingClientRect();
    panel.style.left=Math.max(8,Math.min(bounds.left,innerWidth-panel.offsetWidth-8))+'px';
    const y=bounds.top-panel.offsetHeight-6;
    panel.style.top=Math.max(4,Math.min(y>4?y:bounds.bottom+6,innerHeight-panel.offsetHeight-4))+'px';
  }
  function targetAtPointer() {
    const hit = document.elementFromPoint(drag.x, drag.y);
    if (drag.gap && drag.gap.contains(hit)) return;
    let slot = hit?.closest('.pp-slot');
    let outside = false;
    if (!slot && drag.grouped) {
      const bounds = drag.list.getBoundingClientRect();
      outside = drag.x >= bounds.left-55 && drag.x <= bounds.right+55 && drag.y >= bounds.top-36 && drag.y <= bounds.bottom+46;
      if (outside) slot = drag.y < bounds.top ? drag.list.firstElementChild : drag.y > bounds.bottom ? drag.list.lastElementChild : drag.source.closest('.pp-slot');
    }
    if (!slot || slot.closest('.pp-slots') !== drag.list) return clearTarget();
    const rect = slot.getBoundingClientRect();
    const edgeSize = Math.min(15, rect.height * 0.25);
    const sourceSlot = slot === drag.source.closest('.pp-slot');
    const after = drag.y > rect.bottom - edgeSize;
    const before = drag.y < rect.top + edgeSize;
    let action = after ? 'after' : before ? 'before' : 'merge';
    // Pull an item left into the time gutter, or out past either edge of its group.
    if (sourceSlot && drag.grouped && drag.x < slot.querySelector('.pp-items').getBoundingClientRect().left) action = drag.y < rect.top + rect.height / 2 ? 'before' : 'after';
    if (outside) action = drag.y < rect.top + rect.height / 2 ? 'before' : 'after';
    if (sourceSlot && (drag.whole || !drag.grouped || action === 'merge')) return clearTarget();
    const row = slot.querySelector('.pp-row');
    if (action !== 'merge' && !sourceSlot && drag.done !== [...slot.querySelectorAll('.pp-check')].every(b => b.getAttribute('aria-pressed') === 'true')) return clearTarget();
    if (slot === drag.slot && (drag.action === action || (action === 'merge' && drag.action === 'pending'))) return;
    clearTarget();
    drag.slot = slot;
    drag.to = Number(row.dataset.taskIndex);
    if (action !== 'merge') {
      drag.action = action;
      slot.classList.add('drop-' + action);
      preview(action);
      return;
    }
    drag.action = 'pending';
    slot.classList.add('drop-hover');
    drag.dwell = setTimeout(() => {
      if (drag?.slot !== slot || drag.action !== 'pending') return;
      drag.action = 'merge';
      const gap = document.createElement('div');
      gap.className = 'pp-drop-gap';
      gap.textContent = '松开并行';
      slot.querySelector('.pp-items').append(gap);
      drag.gap = gap;
      preview('merge');
    }, 480);
  }
  function scrollFrame() {
    if (!drag?.started) return;
    const scroller = drag.scroller;
    const bounds = scroller === document.scrollingElement ? {top:0,bottom:innerHeight} : scroller.getBoundingClientRect();
    const nav = drag.nav?.getBoundingClientRect();
    const bottom = nav && nav.width > innerWidth * .8 && nav.top > innerHeight * .5 ? Math.min(bounds.bottom,nav.top) : bounds.bottom;
    const delta = drag.y < bounds.top + 42 ? -9 : drag.y > bottom - 42 ? 9 : 0;
    if (delta) {
      const before = scroller.scrollTop;
      scroller.scrollTop += delta;
      if (before !== scroller.scrollTop) targetAtPointer();
    }
    drag.frame = requestAnimationFrame(scrollFrame);
  }
  function stop(apply) {
    if (!drag) return;
    const d = drag, action = d.action, proposal=d.proposal;
    clearTarget();
    cancelAnimationFrame(d.frame);
    drag = null;
    d.list.classList.remove('pp-drag-active');
    d.list.removeAttribute('id');
    d.source.classList.remove('pp-moving');
    if (d.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
    if (!d.started) return;
    ignoreClick = d.handle;
    setTimeout(() => { if (ignoreClick === d.handle) ignoreClick = null; }, 450);
    if (!apply || !['before','after','merge'].includes(action) || !d.list.isConnected || Tasks._date !== d.date) return;
    const record = Tasks._getOrCreate();
    if (proposal?.tasks) {
      if (JSON.stringify(record.tasks)!==JSON.stringify(d.tasks)) { showToast('计划已更新，请重新拖动'); return; }
      record.tasks=proposal.tasks;
      const notes = document.getElementById('taskNotes');
      if (notes) record.notes = notes.value;
      STORE.setDaily(d.date,record);
      Tasks.render();
      Tasks._updateMood();
    }
  }
  document.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.pp-more,.pp-group-drag');
    if (!handle || drag || !e.isPrimary || e.button !== 0) return;
    const whole=handle.classList.contains('pp-group-drag');
    const source = handle.closest('.pp-row') || handle.closest('.pp-slot').querySelector('.pp-row'), list = handle.closest('.pp-slots');
    let scroller = list.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    drag = {handle,source,list,whole,scroller:scroller || document.scrollingElement,from:Number(source.dataset.taskIndex),
      grouped:!!source.closest('.pp-parallel'),done:whole ? [...handle.closest('.pp-slot').querySelectorAll('.pp-row')].every(r=>r.classList.contains('is-complete')) : source.classList.contains('is-complete'),date:Tasks._date,
      tasks:Tasks._getOrCreate().tasks,nav:document.querySelector('.tab-bar'),pointer:e.pointerId,startX:e.clientX,startY:e.clientY};
    handle.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pointer) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.started) {
      if (Math.hypot(drag.x-drag.startX,drag.y-drag.startY) < 6) return;
      drag.started = true;
      drag.list.classList.add('pp-drag-active');
      drag.list.id = 'parallelDragList';
      drag.source.classList.add('pp-moving');
      scrollFrame();
    }
    targetAtPointer();
  });
  document.addEventListener('pointerup', e => { if (drag?.pointer === e.pointerId) stop(true); });
  for (const type of ['pointercancel','lostpointercapture']) document.addEventListener(type,e => { if (drag?.pointer === e.pointerId) stop(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drag) stop(false); });
  window.addEventListener('blur', () => stop(false));
  document.addEventListener('click', e => {
    if (ignoreClick && e.target.closest('.pp-more,.pp-group-drag') === ignoreClick) {
      e.preventDefault(); e.stopImmediatePropagation(); ignoreClick = null;
    }
  }, true);
})();
