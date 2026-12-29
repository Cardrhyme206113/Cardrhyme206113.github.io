"""Reproduce the exact verified HTML from the existing public file and an engine-only delta."""
import sys,re,json,hashlib,subprocess,tempfile
from pathlib import Path
src,delta,out=map(Path,sys.argv[1:4])
b=src.read_bytes()
assert hashlib.sha256(b).hexdigest()=='64889ff01f1474715efa276118d8949dd21bfb1686d591a95037a97b52a1bc72', 'Pages input changed, abort'
assert hashlib.sha256(delta.read_bytes()).hexdigest()=='acd8d2d3b9c102aa155ee434922c9e262c63be57289a249fc229801eeb8a5d11','bad patch'
script_tag=b'<script type="application/x-horizon-data" data-asset="'
head=b.split(script_tag,1)[0]
tail=b[b.rindex(b'<script type="module">\n'):]
m=re.search(rb'const manifest=(\{[^\n]+\});',tail)
manifest=json.loads(m[1])
reserved=[0,13,60,126,129,141,143,144,157]
esc={x:b'~'+bytes([65+i]) for i,x in enumerate(reserved)}
unesc={v:bytes([k]) for k,v in esc.items()}
pattern=re.compile(b'['+re.escape(bytes(reserved))+b']')
parts={}
for k,v in manifest.items():
 data=b''.join(re.sub(rb'~[A-I]',lambda m:unesc[m[0]],b[i:i+n]) for i,n,_ in v['chunks'])
 assert hashlib.sha256(data).hexdigest()==v['sha256'],k
 parts[k]=data
if len(sys.argv)>4: # locally verified precompressed bytes
 parts['wasm']=Path(sys.argv[4]).read_bytes()
else:
 with tempfile.TemporaryDirectory() as td:
  t=Path(td);(t/'old.br').write_bytes(parts['wasm'])
  subprocess.run(['node','-e',"const fs=require('fs'),z=require('zlib');fs.writeFileSync(process.argv[2],z.brotliDecompressSync(fs.readFileSync(process.argv[1])));",str(t/'old.br'),str(t/'old.wasm')],check=True)
  assert hashlib.sha256((t/'old.wasm').read_bytes()).hexdigest()=='9a7a5402a606353d074de29cd96dcd3f9d45549d9f5951df545e21b2afbcff14'
  subprocess.run(['zstd','-q','-d','--patch-from='+str(t/'old.wasm'),str(delta),'-o',str(t/'new.wasm')],check=True)
  assert hashlib.sha256((t/'new.wasm').read_bytes()).hexdigest()=='16d746eabbfef8c416308b72ed588602009d798233214474e626c067f65d0d56'
  parts['wasm']=subprocess.check_output(['node','-e',"const fs=require('fs'),z=require('zlib');process.stdout.write(z.brotliCompressSync(fs.readFileSync(process.argv[1]),{params:{[z.constants.BROTLI_PARAM_QUALITY]:10}}));",str(t/'new.wasm')])
fix=Path(__file__).with_name('pages-autorecover.py').read_text()
guard=fix.split("new=r'''",1)[1].split("'''",1)[0].encode()
a=tail.index(b'if(!crossOriginIsolated){');z=tail.index(b'if(!navigator.gpu)',a)
tail=tail[:a]+guard+tail[z:]
new_manifest={}
with out.open('wb') as f:
 f.write(head)
 for key,data in parts.items():
  chunks=[]
  for i in range(0,len(data),768*1024):
   raw=data[i:i+768*1024];encoded=pattern.sub(lambda m:esc[m[0][0]],raw)
   f.write(script_tag+key.encode()+b'">')
   chunks.append([f.tell(),len(encoded),len(raw)])
   f.write(encoded);f.write(b'</script>\n')
  new_manifest[key]={'chunks':chunks,'sha256':hashlib.sha256(data).hexdigest()}
 tail=re.sub(rb'const manifest=\{[^\n]+\};',b'const manifest='+json.dumps(new_manifest,separators=(',',':')).encode()+b';',tail,count=1)
 f.write(tail)
assert out.stat().st_size==24917140
digest=hashlib.sha256(out.read_bytes()).hexdigest()
assert digest=='3e8ee71302adf260b36e32b14fcfa785cc3c8a88f02452b3277e4917ddee38c9', digest
print(out.stat().st_size,digest)
