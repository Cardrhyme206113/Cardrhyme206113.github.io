/* Optional local-only diagnostics for the existing Horizon build. No telemetry. */
(() => {
  if (window.__horizonDiagnostic) return;
  window.__horizonDiagnostic = true;
  const lines = [], started=performance.now(); let panel, logView, open=false, submitted=false, failed=false;
  function stringify(x) { try { return typeof x === "string" ? x : x instanceof Error ? x.message : JSON.stringify(x); } catch { return String(x); } }
  function record(label, ...values) {
    const line = ((performance.now()-started)/1000).toFixed(2)+"s "+label+" "+values.map(stringify).join(" ");
    lines.push(line.slice(0,3500)); if(lines.length>140)lines.shift();
    if(logView){logView.value=lines.join("\n");logView.scrollTop=logView.scrollHeight;}
  }
  function show() { open=true;if(panel)panel.style.display="flex"; }
  function fatal(label,...v){record(label,...v);failed=true;show();}
  record("Browser",navigator.userAgent);
  record("Secure context",isSecureContext,"COI",crossOriginIsolated,"SharedArrayBuffer",typeof SharedArrayBuffer,"GPU",!!navigator.gpu);
  function installUI(){
    if(panel)return;
    const root=document.createElement("div");root.style.cssText="position:fixed;inset:12px;z-index:2147483647;display:none;flex-direction:column;background:#161a20;color:#e5edf7;padding:12px;border:1px solid #657080;border-radius:10px;font:14px system-ui;box-sizing:border-box";
    const heading=document.createElement("div");heading.textContent="Horizon WebGPU diagnostic";heading.style.cssText="font-weight:700;margin:4px 0 8px";root.appendChild(heading);
    logView=document.createElement("textarea");logView.readOnly=true;logView.value=lines.join("\n");logView.style.cssText="min-height:0;flex:1;width:100%;box-sizing:border-box;background:#0d1117;color:#dce5f2;border:1px solid #526171;padding:8px;font:12px monospace;white-space:pre-wrap";root.appendChild(logView);
    const buttons=document.createElement("div");buttons.style.cssText="display:flex;gap:10px;margin-top:8px";
    const b=(s,f)=>{const x=document.createElement("button");x.textContent=s;x.style.cssText="padding:9px 14px;background:#273548;border:1px solid #738399;color:white;border-radius:7px";x.onclick=f;buttons.appendChild(x)};
    b("Copy report",async()=>{try{await navigator.clipboard.writeText(logView.value); }catch{logView.select();document.execCommand("copy");}});b("Close",()=>{open=false;root.style.display="none"});root.appendChild(buttons);
    panel=root;document.body.appendChild(root);
    const launch=document.createElement("button");launch.textContent="GPU log";launch.style.cssText="position:fixed;right:8px;top:8px;z-index:2147483646;background:#273548;color:white;padding:7px 10px;border:1px solid #738399;border-radius:6px;font:12px system-ui";launch.onclick=show;document.body.appendChild(launch);
    if(open||failed)show();
  }
  // Preserve the native WebGPU objects and call methods with their original receiver.
  function wrap(klass,name,fn){
    try {const p=klass?.prototype, original=p?.[name];if(typeof original!=="function"){record("Missing method",name);return;}
      Object.defineProperty(p,name,{value:function(...a){return fn.call(this,original,a)},configurable:true,writable:true});
    } catch(e){record("Cannot instrument",name,e.message);}
  }
  const limitNames=["maxTextureDimension2D","maxTextureArrayLayers","maxBindGroups","maxStorageBuffersPerShaderStage","maxStorageTexturesPerShaderStage","maxBufferSize","maxStorageBufferBindingSize","maxUniformBufferBindingSize","maxComputeInvocationsPerWorkgroup","maxColorAttachments","maxColorAttachmentBytesPerSample"];
  function limits(obj){const all={};for(const k of limitNames){try{all[k]=obj[k]}catch{}}return all;}
  wrap(window.GPU,"requestAdapter",function(orig,args){
    record("requestAdapter",args[0]||{});return orig.apply(this,args).then(a=>{if(!a){fatal("Adapter unavailable");return a;}record("Adapter features",Array.from(a.features));record("Adapter limits",limits(a.limits));return a;},e=>{fatal("Adapter request rejected",e);throw e;});
  });
  wrap(window.GPUAdapter,"requestDevice",function(orig,args){
    record("requestDevice features",Array.from(args[0]?.requiredFeatures||[]));record("requestDevice limits",args[0]?.requiredLimits||{});
    return orig.apply(this,args).then(device=>{
      record("Device ready",limits(device.limits));device.addEventListener("uncapturederror",e=>fatal("Uncaptured GPU error",e.error?.message||e.message));
      device.lost.then(info=>{if(info.reason!=="destroyed")fatal("Device lost",info.reason,info.message);});
      return device;
    },e=>{fatal("Device request rejected",e);throw e;});
  });
  wrap(window.GPUCanvasContext,"configure",function(orig,args){
    const c=args[0];record("Canvas configure",{format:c?.format,alphaMode:c?.alphaMode,usage:c?.usage,width:this.canvas?.width,height:this.canvas?.height});
    try{return orig.apply(this,args)}catch(e){fatal("Canvas configure failed",e);throw e;}
  });
  wrap(window.GPUDevice,"createShaderModule",function(orig,args){
    let shader;try{shader=orig.apply(this,args)}catch(e){fatal("Shader creation failed",args[0]?.label,e);throw e}
    try {shader.getCompilationInfo().then(i=>{for(const m of i.messages)if(m.type==="error")fatal("WGSL",args[0]?.label||"unnamed",m.lineNum+":"+m.linePos,m.message)},e=>record("Compilation info rejected",String(e)));}catch(e){record("Compilation info unavailable",String(e))}
    return shader;
  });
  for(const method of ["createComputePipeline","createRenderPipeline","createComputePipelineAsync","createRenderPipelineAsync"]){
    wrap(window.GPUDevice,method,function(orig,args){try{let r=orig.apply(this,args);if(r&&typeof r.then==="function")r.catch(e=>fatal(method,args[0]?.label,e));return r;}catch(e){fatal(method,args[0]?.label,e);throw e;}});
  }
  wrap(window.GPUQueue,"submit",function(orig,args){try{const r=orig.apply(this,args);if(!submitted){submitted=true;record("First GPU queue submission");}return r;}catch(e){fatal("GPU submit failed",e);throw e;}});
  for(const method of ["error","warn","log","info"]) {
    const original=console[method];console[method]=function(...values){
      if(method==="error"||method==="warn"||values.some(v=>typeof v==="string"&&/Horizon|wgpu|WebGPU|panic|shader|surface|startup/i.test(v)))record("console "+method,...values);
      return original.apply(this,values);
    };
  }
  window.addEventListener("error",e=>{if(!String(e.message).includes("Using exceptions for control flow"))fatal("JavaScript error",e.message||"Resource failed");});
  window.addEventListener("unhandledrejection",e=>{if(!String(e.reason).includes("Using exceptions for control flow"))fatal("Unhandled rejection",e.reason);});
  if(document.body)installUI();else window.addEventListener("DOMContentLoaded",installUI,{once:true});
  const status=document.getElementById("status");if(status){let prev="";new MutationObserver(()=>{const s=status.textContent.trim();if(s!==prev){prev=s;if(s)record("Startup",s);else record("Startup status cleared");}}).observe(status,{childList:true,characterData:true,subtree:true});}
  setTimeout(()=>{if(!submitted){record("No GPU submission after 45 seconds");show();}},45000);
})();
