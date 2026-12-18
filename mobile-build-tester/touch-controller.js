/* Mobile Build Tester: optional overlay, independent of the selected build ZIP. */
(() => {
 'use strict';
 if (!matchMedia('(any-pointer: coarse)').matches && !navigator.maxTouchPoints) return;
 const original = typeof navigator.getGamepads === 'function' ? navigator.getGamepads.bind(navigator) : () => [];
 const preference = 'lce-tester-touch-controller-v1';
 const pad = {index:0, id:'Mobile Build Tester Touch Controller', mapping:'standard',
  connected:true, timestamp:0, axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};
 const held=new Map(), queued=new Map();
 let enabled=false, physical=false, panel, toggle, clearUI=()=>{}, refresh=()=>{};
 function reset(){
  held.clear(); queued.clear(); pad.axes.fill(0); clearUI();
 }
 try {
  Object.defineProperty(navigator,'getGamepads',{configurable:true,writable:true,value:function(){
   let real;
   try{real=original()}catch(_){real=[]}
   const has=Array.prototype.some.call(real||[],p=>p?.connected&&p.mapping==='standard');
   if(has!==physical){physical=has;reset();refresh()}
   if(!enabled||physical||document.hidden) return real;
   pad.timestamp=performance.now();
   for(let i=0;i<pad.buttons.length;i++){
    const expires=queued.get(i);
    if(expires&&pad.timestamp>expires)queued.delete(i);
    const active=held.has(i)||queued.has(i);
    const b=pad.buttons[i];b.value=active?1:0;b.pressed=active;b.touched=active;
   }
   return [pad,null,null,null];
  }});
 } catch (_) {return}
 function boot(){
  const shell=document.querySelector('.emscripten_border')||document.getElementById('canvas')?.parentElement;
  if(!shell||!document.getElementById('canvas')) return;
  const root=document.createElement('div');root.id='mbt-touch-controller';
  const css=document.createElement('style');css.textContent=`
#mbt-touch-controller{position:fixed;inset:0;z-index:2147482005;pointer-events:none;color:#fff;font:650 13px/1 system-ui,sans-serif;--pad:clamp(34px,6.6vh,60px);--stick:clamp(64px,15vh,128px);--edge:clamp(8px,2.4vw,36px)}
#mbt-touch-controller[hidden],#mbt-touch-controller [hidden]{display:none!important}
#mbt-touch-controller button,#mbt-touch-controller .mbt-stick{box-sizing:border-box;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;border:1px solid #ffffff60;background:#131821bf;color:inherit;font:inherit;outline-offset:2px;box-shadow:0 1px 5px #0006}
#mbt-touch-controller button{display:grid;place-items:center;min-width:var(--pad);height:var(--pad);padding:0 5px;border-radius:30%;margin:0}
#mbt-touch-controller button:active,#mbt-touch-controller button[data-held]{background:#e8eff5;color:#18212b}
#mbt-touch-controller .mbt-toggle{position:absolute;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));width:42px;height:36px;border-radius:9px}
#mbt-touch-controller .mbt-toggle svg{width:24px;height:24px;pointer-events:none}
#mbt-touch-controller .mbt-group{position:absolute;bottom:max(15px,env(safe-area-inset-bottom));display:flex;align-items:end;gap:8px}
#mbt-touch-controller .mbt-left{left:max(var(--edge),env(safe-area-inset-left))}
#mbt-touch-controller .mbt-right{right:max(var(--edge),env(safe-area-inset-right))}
#mbt-touch-controller .mbt-cluster{display:grid;grid-template-columns:repeat(3,var(--pad));grid-template-rows:repeat(3,var(--pad));gap:2px}
#mbt-touch-controller .mbt-north{grid-area:1/2}#mbt-touch-controller .mbt-west{grid-area:2/1}#mbt-touch-controller .mbt-east{grid-area:2/3}#mbt-touch-controller .mbt-south{grid-area:3/2}
#mbt-touch-controller .mbt-upper{position:absolute;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;gap:6px;max-width:85vw}
#mbt-touch-controller .mbt-upper button{height:max(30px,min(var(--pad),46px));border-radius:8px}
#mbt-touch-controller .mbt-stick{width:var(--stick);height:var(--stick);border-radius:50%;position:relative;display:grid;place-items:center}
#mbt-touch-controller .mbt-stick i{pointer-events:none;position:absolute;inset:30%;border-radius:50%;background:#c9d6e5bb;border:1px solid #fff9;transform:translate(var(--x,0px),var(--y,0px))}
@media (max-aspect-ratio: 4/3){#mbt-touch-controller .mbt-upper{top:max(54px,calc(env(safe-area-inset-top) + 52px));}}
@media (max-width:599px){#mbt-touch-controller{--pad:34px;--stick:56px;--edge:6px}#mbt-touch-controller .mbt-group{flex-direction:column;align-items:center;gap:4px}#mbt-touch-controller .mbt-right{flex-direction:column-reverse}}
`;
  function el(tag,cl,where){const node=document.createElement(tag);node.className=cl;where.append(node);return node}
  toggle=el('button','mbt-toggle',root);toggle.type='button';
  toggle.setAttribute('aria-label','Touch controller');
  toggle.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M7.5 6h9c2.8 0 4 2.8 4.7 6.5.6 3.2-.5 5.2-2.1 5.2-1.6 0-3.3-2.7-4.1-2.7H9c-.8 0-2.5 2.7-4.1 2.7-1.6 0-2.7-2-2.1-5.2C3.5 8.8 4.7 6 7.5 6Z"/><path d="M7.5 8.5v5M5 11h5m5 1h2m1-2h2"/></svg>';
  panel=el('div','mbt-panel',root);panel.hidden=true;
  const visuals=[];
  function button(where,n,label,name,cl=''){
   const b=el('button',cl,where);b.type='button';b.textContent=label;b.setAttribute('aria-label',name);
   let pointer=null;
   function up(e,cancel=false){
    if(pointer!==e.pointerId)return;pointer=null;b.removeAttribute('data-held');
    const ends=held.get(n)+140;
    if(!cancel&&ends>performance.now())queued.set(n,ends);
    else queued.delete(n);
    held.delete(n);
   }
   b.addEventListener('pointerdown',e=>{
    if(pointer!==null||e.button!==0||!enabled||physical)return;
    e.preventDefault();e.stopPropagation();pointer=e.pointerId;b.setPointerCapture(pointer);
    held.set(n,performance.now());b.setAttribute('data-held','');
   });
   b.addEventListener('pointerup',e=>up(e));
   b.addEventListener('pointercancel',e=>up(e,true));b.addEventListener('lostpointercapture',e=>up(e,true));
   b.addEventListener('click',e=>{if(e.detail===0&&enabled&&!physical)queued.set(n,performance.now()+140);});
   visuals.push(()=>{const p=pointer;pointer=null;if(p!==null&&b.hasPointerCapture(p))b.releasePointerCapture(p);b.removeAttribute('data-held')});
   return b;
  }
  function stick(where,k,name){
   const b=el('div','mbt-stick',where);b.setAttribute('aria-label',name);b.append(document.createElement('i'));
   let pointer=null,cx=0,cy=0,range=1;
   function move(e){if(pointer!==e.pointerId)return;const x=e.clientX-cx,y=e.clientY-cy,f=1/Math.max(range,Math.hypot(x,y));
    pad.axes[k]=x*f;pad.axes[k+1]=y*f;b.style.setProperty('--x',x*f*range+'px');b.style.setProperty('--y',y*f*range+'px');}
   function end(){
    const p=pointer;pointer=null;if(p!==null&&b.hasPointerCapture(p))b.releasePointerCapture(p);
    pad.axes[k]=pad.axes[k+1]=0;b.style.removeProperty('--x');b.style.removeProperty('--y');
   }
   b.addEventListener('pointerdown',e=>{
    if(pointer!==null||e.button!==0||!enabled||physical)return;
    e.preventDefault();e.stopPropagation();const r=b.getBoundingClientRect();
    cx=r.x+r.width/2;cy=r.y+r.height/2;range=r.width*.31;pointer=e.pointerId;
    b.setPointerCapture(pointer);move(e);
   });
   b.addEventListener('pointermove',move);
   for(const name of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(name,e=>{if(pointer===e.pointerId)end()});
   visuals.push(end);
  }
  const upper=el('div','mbt-upper',panel),left=el('div','mbt-group mbt-left',panel),right=el('div','mbt-group mbt-right',panel);
  for(const [n,s,label] of [[6,'LT','Left trigger'],[4,'LB','Left bumper'],[10,'L3','Left stick press'],[9,'Ⅱ','Pause'],[8,'◫','Back / players'],[11,'R3','Right stick press'],[5,'RB','Right bumper'],[7,'RT','Right trigger']])button(upper,n,s,label);
  const d=el('div','mbt-cluster',left);stick(left,0,'Move');
  stick(right,2,'Look');const f=el('div','mbt-cluster',right);
  for(const [w,n,s,label,pos] of [[d,12,'▲','D-pad up','north'],[d,13,'▼','D-pad down','south'],[d,14,'←','D-pad left','west'],[d,15,'→','D-pad right','east'],[f,3,'Y','Y','north'],[f,0,'A','A','south'],[f,2,'X','X','west'],[f,1,'B','B','east']])
   button(w,n,s,label,'mbt-'+pos);
  clearUI=()=>visuals.forEach(f=>f());
  refresh=()=>{
   toggle.setAttribute('aria-pressed',String(enabled&&!physical));
   toggle.title=physical?'Physical controller connected':'Touch controller';
   panel.hidden=!enabled||physical;
  };
  toggle.addEventListener('click',()=>{
   enabled=!enabled;reset();refresh();
   try{localStorage.setItem(preference,enabled?'1':'0')}catch(_){}
  });
  const mount=()=>{const fs=document.fullscreenElement; (fs&&fs!==document.getElementById('canvas')?fs:document.body).append(root)};
  document.addEventListener('fullscreenchange',()=>{reset();mount()});
  document.addEventListener('visibilitychange',reset);
  window.addEventListener('pagehide',reset);window.addEventListener('blur',reset);
  try{enabled=localStorage.getItem(preference)==='1'}catch(_){}
  document.head.append(css);mount();refresh();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
