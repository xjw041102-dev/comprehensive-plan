(() => {
  'use strict';
  const ns='http://www.w3.org/2000/svg',states=new Map();
  const selector='.header,.tab-bar,.tab-item,.tab-content.active,.task-screen,.review-screen,.card,.date-nav,.score-card,.plan-ceremony,.plan-goal,.plan-reminder,.special-plan-card,.special-hero,.special-warning,.tm-compact-tabs,.tm-leg-action,.modal,.btn,.nav-btn,select:not([multiple])';
  if(!window.FigmaSquircle)return;
  let queued=false,painting=false;
  const schedule=()=>{if(queued)return;queued=true;let finished=false;const run=()=>{if(finished)return;finished=true;queued=false;clearTimeout(timer);paintAll();};const timer=setTimeout(run,80);requestAnimationFrame(run);};
  const resize=new ResizeObserver(schedule);
  const properties=['position','top','right','bottom','left','transition','border-color','background-color','background-image','background-size','background-position','background-repeat','box-shadow','border-radius'];
  const savedStyles=el=>Object.fromEntries(properties.map(k=>[k,[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]]));
  function restore(el,s){for(const [k,[v,p]] of Object.entries(s.inline)){if(v)el.style.setProperty(k,v,p);else el.style.removeProperty(k);}}
  function remove(el,s){el.classList.remove('cpv-host','cpv-control');s.frame?.remove();restore(el,s);resize.unobserve(el);states.delete(el);}
  const path=(w,h,r)=>FigmaSquircle.getSvgPath({width:Math.max(.01,w),height:Math.max(.01,h),cornerRadius:Math.max(0,Math.min(r,w/2,h/2)),cornerSmoothing:.6,preserveSmoothing:true});
  const xml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  function paint(el){
    let s=states.get(el);
    if(el.getBoundingClientRect().height>4096){if(s)remove(el,s);el.classList.add('cpv-tall');return;}
    el.classList.remove('cpv-tall');
    if(!el.getClientRects().length){if(s)remove(el,s);return;}
    if(!s){s={inline:savedStyles(el),transition:getComputedStyle(el).transition,control:el.matches('select,input')};states.set(el,s);resize.observe(el);}
    restore(el,s);el.style.setProperty('transition','none','important');el.classList.remove('cpv-host','cpv-control');
    const c=getComputedStyle(el),box=el.getBoundingClientRect(),sidebar=el.matches('.tab-bar')&&matchMedia('(min-width:960px)').matches,contentPanel=el.matches('.tab-content'),headerPanel=el.matches('.header'),gutter=sidebar||headerPanel?8:0,w=box.width-gutter*2,h=box.height-gutter*2;
    if(w<=0||h<=0){if(s.frame)s.frame.style.display='none';return;}
    const background={color:c.backgroundColor,image:c.backgroundImage,size:c.backgroundSize,position:c.backgroundPosition,repeat:c.backgroundRepeat,origin:c.backgroundOrigin,clip:c.backgroundClip};
    if(sidebar)background.color='#dfe9e4';
    if(contentPanel)background.color=getComputedStyle(document.documentElement).getPropertyValue('--page-bg').trim();
    const sides=['Top','Right','Bottom','Left'].map(side=>({width:parseFloat(c['border'+side+'Width'])||0,color:c['border'+side+'Color']}));
    const hasBorder=contentPanel||headerPanel||sides.some(b=>b.width>0),clear=background.color==='rgba(0, 0, 0, 0)'&&background.image==='none';
    if(!hasBorder&&clear){remove(el,s);return;}
    const panel=el.matches('.tab-bar,.tab-content,.header,.task-screen,.review-screen,.modal'),card=el.matches('.card,.score-card,.plan-ceremony,.plan-goal,.special-plan-card,.special-hero'),date=el.matches('.date-nav')||s.control;
    const r=panel?26:card?22:date?Math.min(18,h*.38):Math.min(12,h*.32);
    const outline=path;
    const d=outline(w,h,r),sw=hasBorder?.9:0,inset=sw/2,edge=outline(w-sw,h-sw,r-inset);
    const shadow=!sidebar&&!contentPanel&&!headerPanel&&(panel||card)?'drop-shadow(0 2px 3px rgba(36,76,60,.025)) drop-shadow(0 7px 15px rgba(36,76,60,.035))':'none';
    if(s.control){
      if(background.image!=='none'&&!el.matches('select')){remove(el,s);return;}
      const stroke=sides.find(b=>b.width>0)?.color||'transparent';
      const arrow=el.matches('select:not([multiple])')?`<svg xmlns="${ns}" viewBox="0 0 12 8"><path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="${xml(c.color)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`:null;
      const svg=`<svg xmlns="${ns}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="${xml(background.color)}"/><path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(stroke)}" stroke-width="${sw}"/></svg>`;
      el.classList.add('cpv-control');el.style.setProperty('background-image',(arrow?`url("data:image/svg+xml,${encodeURIComponent(arrow)}"),`:'')+`url("data:image/svg+xml,${encodeURIComponent(svg)}")`,'important');
      el.style.setProperty('background-color','transparent','important');el.style.setProperty('background-size',arrow?'12px 8px,100% 100%':'100% 100%','important');el.style.setProperty('background-position',arrow?'right 12px center,center':'center','important');el.style.setProperty('background-repeat','no-repeat','important');el.style.setProperty('border-color','transparent','important');el.style.setProperty('border-radius',r+'px');
      return;
    }
    if(!s.frame){
      const frame=document.createElement('span');frame.className='cpv-frame';frame.setAttribute('aria-hidden','true');
      const fill=document.createElement('span');fill.className='cpv-fill';
      const svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
      frame.append(fill,svg);s.frame=frame;s.fill=fill;s.svg=svg;el.prepend(frame);
    }
    // Scrollable dialogs keep their frame beside the scrolling surface.
    const portal=el.matches('.modal')&&el.parentElement?.matches('.modal-overlay'),frameHost=portal?el.parentElement:el;
    s.frame.classList.toggle('cpv-modal-frame',portal);
    if(s.frame.parentElement!==frameHost)portal?frameHost.insertBefore(s.frame,el):el.prepend(s.frame);
    if(c.position==='static'){Object.assign(el.style,{position:'relative',top:'auto',right:'auto',bottom:'auto',left:'auto'});}
    Object.assign(s.frame.style,{display:'block',left:(gutter-sides[3].width)+'px',top:(gutter-sides[0].width)+'px',width:w+'px',height:h+'px',filter:shadow});
    if(portal){const host=frameHost.getBoundingClientRect();Object.assign(s.frame.style,{left:(box.left-host.left+frameHost.scrollLeft)+'px',top:(box.top-host.top+frameHost.scrollTop)+'px'});el.style.borderRadius=r+'px';}
    Object.assign(s.fill.style,{backgroundColor:background.color,backgroundImage:background.image,backgroundSize:background.size,backgroundPosition:background.position,backgroundRepeat:background.repeat,backgroundOrigin:background.origin,backgroundClip:background.clip,clipPath:`path('${d}')`,transition:s.transition});
    s.fill.style.setProperty('box-sizing','border-box');
    s.fill.style.setProperty('border-style','solid','important');
    s.fill.style.setProperty('border-color','transparent','important');
    s.fill.style.setProperty('border-width',sides.map(b=>b.width+'px').join(' '),'important');
    s.svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    // Each original border hue remains on its own side, including reminder accents.
    const colors=contentPanel||headerPanel?Array(4).fill('rgb(220, 232, 228)'):sidebar?Array(4).fill(sides.find(b=>b.width>0)?.color||'transparent'):sides.map(b=>b.width?b.color:'transparent');
    const uniform=colors.every(v=>v===colors[0]);
    s.svg.innerHTML=uniform?`<path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(colors[0])}" stroke-width="${sw}"/>`:
      colors.map((color,i)=>{const cuts=[`M0 0H${w}L${w/2} ${h/2}Z`,`M${w} 0V${h}L${w/2} ${h/2}Z`,`M${w} ${h}H0L${w/2} ${h/2}Z`,`M0 ${h}V0L${w/2} ${h/2}Z`];return `<svg x="0" y="0" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><clipPath id="edge-${s.uid||(s.uid='s'+Math.random().toString(36).slice(2))}-${i}"><path d="${cuts[i]}"/></clipPath></defs><path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(color)}" stroke-width="${sw}" clip-path="url(#edge-${s.uid}-${i})"/></svg>`;}).join('');
    el.classList.add('cpv-host');
    for(const [key,value] of Object.entries({'background-color':'transparent','background-image':'none','border-color':'transparent','box-shadow':'none'}))el.style.setProperty(key,value,'important');
  }
  function paintAll(){if(painting)return;painting=true;try{
    for(const [el,s] of states)if(!el.isConnected)remove(el,s);
    document.querySelectorAll(selector).forEach(paint);
  }finally{painting=false;window.dispatchEvent(new Event('plan:surfaces'));}}
  const strip=s=>(s||'').split(/\s+/).filter(c=>c&&!['cpv-host','cpv-control','cpv-tall','has-plan-glass'].includes(c)).join(' ');
  new MutationObserver(records=>{
    if(records.some(m=>{
      if(m.target.closest?.('.cpv-frame,.cp-glass-material'))return false;
      if(m.type==='attributes')return m.attributeName!=='class'||strip(m.oldValue)!==strip(m.target.getAttribute('class'));
      return [...m.addedNodes,...m.removedNodes].some(n=>!(n.nodeType===1&&(n.classList.contains('cpv-frame')||n.classList.contains('cp-glass-material'))));
    }))schedule();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','disabled','aria-pressed','aria-selected']});
  for(const type of ['pointerover','pointerout','pointerdown','pointerup','pointercancel','focusin','focusout','change'])document.addEventListener(type,e=>{const el=e.target.closest?.('button,select,input');if(el&&states.has(el)){let done=false;const run=()=>{if(done)return;done=true;clearTimeout(timer);if(el.isConnected)paint(el);};const timer=setTimeout(run,80);requestAnimationFrame(run);}},true);
  window.addEventListener('resize',schedule);
  document.fonts?.ready.then(schedule);
  paintAll();
  schedule();
})();
