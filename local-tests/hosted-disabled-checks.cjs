'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const endpoint='https://qkasvabnygwlfqagafqd.supabase.co/functions/v1/plaid-production';
const site='https://mara-money-test.pages.dev/';
async function request(url,options={}){return fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});}
(async()=>{
 const post=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list'})});
 assert.equal(post.status,403,'Disabled endpoint must reject anonymous list');
 assert.equal((await post.json()).error,'Production disabled');
 console.log('PASS: hosted function rejects requests with deployment hold.');
 const foreign=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://untrusted.example.invalid'},body:JSON.stringify({action:'list'})});
 assert.equal(foreign.status,403);
 assert.equal((await foreign.json()).error,'Origin rejected');
 console.log('PASS: foreign origin rejected.');
 const get=await request(endpoint);
 assert.equal(get.status,405);
 console.log('PASS: unsupported GET rejected.');
 const manifest=await request(site+'SHA256SUMS.txt',{headers:{'Cache-Control':'no-cache'}});
 assert.equal(manifest.status,200,'Static release manifest');
 const rows=(await manifest.text()).trim().split(/\r?\n/);
 assert.equal(rows.length,15);
 for(const name of ['index.html','smart-dashboard.css','smart-finance.js','bank-reconciliation-draft.mjs']){
   const row=rows.find(line=>line.endsWith('  '+name));
   assert.ok(row,'Missing manifest entry: '+name);
   const expected=crypto.createHash('sha256').update(fs.readFileSync(name)).digest('hex');
   assert.equal(row.split('  ')[0],expected,'Production manifest differs from tested source: '+name);
   const response=await request(site+(name==='index.html'?'':name),{headers:{'Cache-Control':'no-cache'}});
   assert.equal(response.status,200);
   assert.equal(crypto.createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),expected,'Served file differs: '+name);
 }
 console.log('PASS: four deployed frontend assets match tested GitHub source.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
