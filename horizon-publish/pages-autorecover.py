from pathlib import Path
w=Path('/tmp/horizon-native-touch')
p=w/'bootstrap.mjs'
s=p.read_text()
a=s.index('if(!crossOriginIsolated){')
b=s.index('if(!navigator.gpu)',a)
new=r'''if(!crossOriginIsolated){
  const u=new URL(location.href);
  if(u.protocol==="https:"&&u.hostname.toLowerCase()==="cardrhyme206113.github.io"&&u.pathname==="/horizon.html"&&isSecureContext&&navigator.serviceWorker){
    if(u.searchParams.get("__horizon_coi_retry")!=="1"){
      status.textContent="Starting Horizon...";
      try{
        const worker=new URL("./horizon-coi.js",u);
        const reg=await navigator.serviceWorker.register(worker,{scope:u.pathname,updateViaCache:"none"});
        const deadline=Date.now()+30000;
        while(!reg.active||reg.active.state!=="activated"){
          if(Date.now()>deadline)throw Error("Isolation worker activation timed out.");
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        u.searchParams.set("__horizon_coi_retry","1");
        location.replace(u.href);return;
      }catch(err){
        status.textContent="Horizon could not start its isolation worker: "+err.message+"\nAllow site data and service workers, then reload.";return;
      }
    }
    status.textContent="Horizon could not activate browser isolation. Allow site data and service workers, then reopen horizon.html in a normal browser tab.";return;
  }
  status.textContent="Horizon Compact needs a secure, cross-origin isolated web page.\nPlace this HTML in your Horizon web folder and open it through your running server (HTTPS or localhost). Opening it directly as a local file cannot start WebGPU threads.";return;
}
'''
s=s[:a]+new+s[b:]
p.write_text(s)
