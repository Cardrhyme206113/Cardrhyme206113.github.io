/* Local ZIP directory reader. Only a selected build is made available; no network upload. */
(function(g){
 'use strict';
 const MAX_FILE=150*1024*1024,MAX_TOTAL=512*1024*1024;
 const dec=new TextDecoder('utf-8',{fatal:true});
 function demand(c,m){if(!c)throw Error(m)}
 async function read(blob,start,length){demand(start>=0&&length>=0&&start+length<=blob.size,'Invalid ZIP bounds');return new Uint8Array(await blob.slice(start,start+length).arrayBuffer())}
 function view(b){return new DataView(b.buffer,b.byteOffset,b.byteLength)}
 async function catalog(file){
  demand(file.size>22&&file.size<MAX_TOTAL,'Unsupported ZIP size');
  const endStart=Math.max(0,file.size-65557),tail=await read(file,endStart,file.size-endStart),t=view(tail);
  let e=-1;for(let i=tail.length-22;i>=0;i--)if(t.getUint32(i,true)===0x06054b50&&i+22+t.getUint16(i+20,true)===tail.length){e=i;break}
  demand(e>=0,'ZIP directory missing');
  const count=t.getUint16(e+10,true),length=t.getUint32(e+12,true),offset=t.getUint32(e+16,true);
  demand(!t.getUint16(e+4,true)&&!t.getUint16(e+6,true)&&t.getUint16(e+8,true)===count&&count<3000&&length<4*1024*1024&&offset+length===endStart+e,'Unsupported ZIP directory');
  const dir=await read(file,offset,length),d=view(dir),items=new Map();let p=0,total=0;
  for(let i=0;i<count;i++){
   demand(p+46<=length&&d.getUint32(p,true)===0x02014b50,'Invalid ZIP entry');
   const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),packed=d.getUint32(p+20,true),size=d.getUint32(p+24,true),n=d.getUint16(p+28,true),x=d.getUint16(p+30,true),c=d.getUint16(p+32,true),local=d.getUint32(p+42,true);
   demand(p+46+n+x+c<=length,'Invalid ZIP entry length');
   const name=dec.decode(dir.subarray(p+46,p+46+n));p+=46+n+x+c;
   if(!name.startsWith('web/')||name.endsWith('/'))continue;
   const path=name.slice(4);
   demand(path.length&&path.length<=512&&!path.includes('\\')&&!path.split('/').some(s=>!s||s==='.'||s==='..')&&!/[\x00-\x1f?#]/.test(path),'Invalid ZIP path');
   demand(!items.has(path)&&!(flags&1)&&[0,8].includes(method)&&size<=MAX_FILE&&(total+=size)<=MAX_TOTAL&&local+30<offset,'Unsupported or oversized ZIP entry');
   // Avoid random reads against Android's file picker. Record offsets from the
   // central directory; resolve the local header only when the file is requested.
   items.set(path,{local,limit:offset,packed,size,method,name});
  }
  demand(p===length,'Invalid ZIP directory length');
  for(const name of ['lce_web_demo.html','lce_web_demo.js','lce_web_demo.wasm','lce_web_demo.data'])demand(items.has(name),'Select the complete build ZIP (missing '+name+')');
  return {files:[...items],total};
 }
 async function stream(file,e){
  let start=e.start; // compatible with builds imported using the first launcher
  if(start===undefined){
   const h=await read(file,e.local,30),v=view(h),nl=v.getUint16(26,true),extra=v.getUint16(28,true);
   start=e.local+30+nl+extra;
   demand(v.getUint32(0,true)===0x04034b50&&v.getUint16(8,true)===e.method&&start+e.packed<=e.limit,'Invalid local ZIP header');
   demand(dec.decode(await read(file,e.local+30,nl))===e.name,'ZIP entry name mismatch');
  }
  const s=file.slice(start,start+e.packed).stream();return e.method===8?s.pipeThrough(new DecompressionStream('deflate-raw')):s;
 }
 function db(){return new Promise((ok,no)=>{const r=indexedDB.open('mobile-build-launcher-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('build');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
 async function get(){const d=await db();try{return await new Promise((ok,no)=>{const r=d.transaction('build').objectStore('build').get('current');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}finally{d.close()}}
 async function set(value){const d=await db();try{await new Promise((ok,no)=>{const t=d.transaction('build','readwrite');if(value)t.objectStore('build').put(value,'current');else t.objectStore('build').delete('current');t.oncomplete=ok;t.onerror=t.onabort=()=>no(t.error||Error('Storage failed'))})}finally{d.close()}}
 g.LocalBuild={catalog,stream,get,set};
 if(typeof module!=='undefined'&&module.exports)module.exports=g.LocalBuild;
})(globalThis);

self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const prefix=new URL('run/',self.registration.scope).pathname;
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',wasm:'application/wasm',data:'application/octet-stream',json:'application/json',swf:'application/x-shockwave-flash',opus:'audio/ogg',png:'image/png',txt:'text/plain; charset=utf-8'};
const headers=()=>new Headers({'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
async function serve(request,path){
 const b=await LocalBuild.get(),e=b&&new Map(b.files).get(path);
 if(!e)return new Response('Build file not found. Return to the launcher and select the ZIP.',{status:404,headers:headers()});
 const h=headers();h.set('Content-Type',types[path.split('.').pop()]||'application/octet-stream');
 // Navigation must come from an isolated document; the original renderer and files remain local.
 if(path.endsWith('.html')){
  const text=await new Response(await LocalBuild.stream(b.file,e)).text();
  const mobile=text.includes('name="viewport"')?text:text.replace(/<head>/i,'<head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
  h.set('Content-Security-Policy',"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' blob: data:");
  const runtime=path==='lce_web_demo.html'?mobile.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+'<script src="../touch-controller.js?v=1"></script>'):mobile;
  return new Response(request.method==='HEAD'?null:runtime,{headers:h});
 }
 const range=request.headers.get('Range');
 if(range){
  const m=/^bytes=(\d+)-(\d*)$/.exec(range);
  if(!m)return new Response(null,{status:416,headers:h});
  const first=Number(m[1]),last=Math.min(e.size-1,m[2]?Number(m[2]):e.size-1);
  if(first>last)return new Response(null,{status:416,headers:h});
  const data=await new Response(await LocalBuild.stream(b.file,e)).blob();
  h.set('Accept-Ranges','bytes');h.set('Content-Range','bytes '+first+'-'+last+'/'+e.size);h.set('Content-Length',String(last-first+1));
  return new Response(data.slice(first,last+1),{status:206,headers:h});
 }
 h.set('Content-Length',String(e.size));
 return new Response(request.method==='HEAD'?null:await LocalBuild.stream(b.file,e),{headers:h});
}
self.addEventListener('fetch',ev=>{
 const url=new URL(ev.request.url);
 if(url.origin!==location.origin||!url.pathname.startsWith(prefix))return;
 const path=decodeURIComponent(url.pathname.slice(prefix.length));
 ev.respondWith(serve(ev.request,path).catch(e=>new Response('Local build error: '+e.message,{status:500,headers:headers()})));
});
