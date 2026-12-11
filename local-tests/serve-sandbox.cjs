// Local-only server; credentials are never written into index.html.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const r=spawnSync(process.execPath,[path.join(__dirname,'node_modules/supabase/dist/supabase.js'),'status','-o','json','--workdir',__dirname],{encoding:'utf8',windowsHide:true});
if(r.status!==0)throw Error('Supabase local no está disponible');
const status=JSON.parse(r.stdout);
if(status.API_URL!=='http://127.0.0.1:54321')throw Error('Local API required');
const root=path.resolve(__dirname,'..');
http.createServer((req,res)=>{
 const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(p==='/' || p==='/index.html'){
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/const cloudUrl = '[^']+';/,"const cloudUrl = 'http://127.0.0.1:54321';").replace(/const cloudPublicKey = '[^']+';/,"const cloudPublicKey = '"+(status.ANON_KEY || status.PUBLISHABLE_KEY)+"';");
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;
 }
 if(!/^\/(academic\.css|fonts\/[a-z]+\.woff2|images\/[a-z]+\.png)$/.test(p)){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.png')?'image/png':'font/woff2');res.end(fs.readFileSync(path.join(root,p)));
}).listen(4173,'127.0.0.1',()=>console.log('Sandbox local: http://127.0.0.1:4173'));
