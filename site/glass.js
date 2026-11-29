(() => {
  'use strict';
  if(!window.LiquidGlass)return;
  const surfaces=new Map();let queued=false;
  function refresh(){
    queued=false;
    for(const [el,s] of surfaces)if(!el.isConnected||!el.getClientRects().length){s.dispose();s.node.remove();el.classList.remove('has-plan-glass');surfaces.delete(el);}
    for(const el of document.querySelectorAll('.header,.tab-bar')){
      const frame=el.querySelector(':scope>.cpv-frame');if(!frame||!el.getClientRects().length)continue;
      let s=surfaces.get(el);
      if(!s){const node=document.createElement('div');node.className='cp-glass-material glass-surface';node.setAttribute('aria-hidden','true');el.prepend(node);s={node,dispose:()=>LiquidGlass.detach(node)};surfaces.set(el,s);
        Object.assign(node.style,{left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height});
        LiquidGlass.refract(node,{strength:22,bezel:18,blur:3,chroma:.12});
      }
      if(s.node.parentElement!==el)el.prepend(s.node);
      Object.assign(s.node.style,{left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height,clipPath:frame.querySelector('.cpv-fill').style.clipPath});
      el.classList.add('has-plan-glass');
    }
  }
  function schedule(){if(queued)return;queued=true;let done=false;const run=()=>{if(done)return;done=true;clearTimeout(timer);refresh();};const timer=setTimeout(run,80);requestAnimationFrame(run);}
  window.addEventListener('plan:surfaces',schedule);window.addEventListener('resize',schedule);refresh();schedule();
})();
