// Horizon-only cross-origin isolation. No unrelated pages or requests are changed.
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
function injectDiagnostics(body) {
  const encoder=new TextEncoder(), marker=encoder.encode('<script type="module">');
  const inject=encoder.encode('<script src="./horizon-debug.js?v=2"></script>\n');
  let tail=new Uint8Array(),done=false;
  return body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      if(done){controller.enqueue(chunk);return;}
      const joined=new Uint8Array(tail.length+chunk.length);joined.set(tail);joined.set(chunk,tail.length);
      let hit=-1;
      outer:for(let i=0;i<=joined.length-marker.length;i++){if(joined[i]!==marker[0])continue;for(let j=1;j<marker.length;j++)if(joined[i+j]!==marker[j])continue outer;hit=i;break;}
      if(hit>=0){if(hit)controller.enqueue(joined.subarray(0,hit));controller.enqueue(inject);controller.enqueue(joined.subarray(hit));tail=new Uint8Array();done=true;}
      else {const keep=Math.min(joined.length,marker.length-1),cut=joined.length-keep;if(cut)controller.enqueue(joined.subarray(0,cut));tail=joined.slice(cut);}
    },
    flush(controller){if(tail.length)controller.enqueue(tail);}
  }));
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== "GET" || u.origin !== scope.origin || u.pathname !== scope.pathname) return;
  e.respondWith((async () => {
    const r = await fetch(e.request);
    if (!r.ok || r.type === "opaque") return r;
    const h = new Headers(r.headers);
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Embedder-Policy", "require-corp");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    // Micro embeds binary data in a Windows-1252 HTML document.
    const html = (h.get("Content-Type") || "").includes("text/html");
    if (html) h.set("Content-Type", "text/html; charset=windows-1252");
    if (html && r.body && u.searchParams.get("diag")==="1") {
      h.delete("Content-Length");h.delete("Content-Encoding");
      return new Response(injectDiagnostics(r.body), {status:r.status,statusText:r.statusText,headers:h});
    }
    return new Response(r.body, {status:r.status,statusText:r.statusText,headers:h});
  })());
});
