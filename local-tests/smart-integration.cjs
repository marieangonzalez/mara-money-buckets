'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {randomUUID}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {chromium}=require('./node_modules/playwright');
const api='http://127.0.0.1:54321',root=path.resolve(__dirname,'..');
const cli=path.join(__dirname,'node_modules','supabase','dist','supabase.js');
const status=spawnSync(process.execPath,[cli,'status','-o','json','--workdir',__dirname],{encoding:'utf8'});
assert.equal(status.status,0,'Local Supabase must be running');
const cfg=JSON.parse(status.stdout);assert.equal(cfg.API_URL,api,'Refuse non-local API');
const key=cfg.ANON_KEY;assert.ok(key,'Local JWT anon key required');
const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sdkUrl=source.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]+)"><\/script>/)?.[1];
assert.ok(sdkUrl&&/@2\.\d+\.\d+\//.test(sdkUrl),'SDK must be pinned');
assert.ok(process.env.TEST_SUPABASE_SDK,'Provide local pinned SDK bundle');
const sdk=fs.readFileSync(process.env.TEST_SUPABASE_SDK);
const html=source.replace(/const cloudUrl = '[^']+';/,"const cloudUrl = '"+api+"';").replace(/const cloudPublicKey = '[^']+';/,"const cloudPublicKey = '"+key+"';").replace("const bankCanonical=()=>location.origin==='https://mara-money-test.pages.dev'&&cloudUrl==='https://qkasvabnygwlfqagafqd.supabase.co';","const bankCanonical=()=>false;");
assert.ok(!/https:\/\/[a-z0-9]+\.supabase\.co/.test(html),'No hosted endpoint allowed in fixture');
const code=source.match(/<script>([\s\S]*?)<\/script>/)[1];
const m=new Function(code.slice(0,code.indexOf('const el = id =>'))+'\nreturn {initial,validate,extendAccounts};')();
const rows='/rest/v1/mara_money_data';
let checks=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
async function request(route,{method='GET',token=key,body,prefer}={}){
 const url=new URL(route,api);assert.equal(url.origin,api);
 const r=await fetch(url,{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const t=await r.text();return {status:r.status,ok:r.ok,data:t?JSON.parse(t):null};
}
async function user(){
 const email='fixture-'+randomUUID()+'@example.invalid',password=randomUUID()+'aA!7';
 const r=await request('/auth/v1/signup',{method:'POST',body:{email,password}});
 assert.ok(r.ok&&r.data.access_token,'Synthetic signup must return a session');
 checks++;return {id:r.data.user.id,token:r.data.access_token,email,password};
}
const own=u=>rows+'?user_id=eq.'+u.id;
async function read(u){const r=await request(own(u)+'&select=*',{token:u.token});assert.ok(r.ok);return r.data[0];}
const financial=({syncWriteId,...d})=>d;
(async()=>{
 const a=await user(),b=await user(),day='2026-12-12';
 const empty=m.initial(),legacy={...empty};for(const f of ['smartSchema','smartFinance','business','debts','subBuckets'])delete legacy[f];
 for(const u of [a,b]){const r=await request(rows,{method:'POST',token:u.token,body:{user_id:u.id,data:legacy,updated_at:'2026-12-01T00:00:00Z'}});assert.ok(r.ok,'Legacy own insert');checks++;}
 const beforeB=await read(b),beforeA=await read(a);
 eq((await request(own(a),{token:b.token})).data,[],'Foreign read blocked');
 eq((await request(own(a),{method:'PATCH',token:b.token,body:{data:{invalid:true}},prefer:'return=representation'})).data,[],'Foreign update blocked');
 const forbidden=await request(own(a),{method:'PATCH',token:a.token,body:{user_id:b.id}});
 eq(forbidden.ok,false,'Owner reassignment blocked');
 const anonymous=await request(rows);assert.ok(!anonymous.ok||anonymous.data.length===0);checks++;
 eq(await read(a),beforeA);
 let d=m.extendAccounts(empty,['Origen de prueba','Reserva de prueba']);d.rates=[0,10000];d.opening=[0,100000];
 d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:[{account:1,role:'responsibilities',target:100000,protected:0,priority:10}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
 d.subBuckets=[{id:'fixture',name:'Reserva ficticia',account:1,target:20000,reserved:10000,priority:10,bill:null}];
 d.business.items=[{id:'stock',name:'Artículo ficticio',minimum:1,opening:{day,quantity:2,value:1000}}];
 d.business.invoices=[{id:'invoice',number:'A1',client:'Cliente ficticio',day,due:'2026-12-30',amount:4000}];
 d.debts=[{id:'loan',name:'Préstamo ficticio',balance:10000,apr:1200,payment:1000,asOf:day,due:'2026-12-30',account:1}];d=m.validate(d);
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const assets={'/academic.css':'text/css','/smart-dashboard.css':'text/css','/smart-finance.js':'application/javascript','/bank-reconciliation-draft.mjs':'application/javascript'};
  if(Object.hasOwn(assets,url.pathname)){res.setHeader('Content-Type',assets[url.pathname]);res.end(fs.readFileSync(path.join(root,url.pathname.slice(1))));return;}
  if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
  res.statusCode=404;res.end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  const app='http://127.0.0.1:'+server.address().port,errors=[];
  async function pageFor(u){
   const p=await browser.newPage({viewport:{width:390,height:844}});
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',route=>{
    const url=route.request().url();if(url===sdkUrl)return route.fulfill({body:sdk,contentType:'application/javascript'});
    return [api,app].includes(new URL(url).origin)?route.continue():route.abort();
   });
   await p.goto(app);await p.locator('#cloud-email').fill(u.email);await p.locator('#cloud-password').fill(u.password);await p.locator('#cloud-signin').click();await p.waitForFunction(()=>ready);
   return p;
  }
  const synced=p=>p.waitForFunction(()=>!cloudWriting&&!cloudPending&&!cloudInFlight&&!cloudFailed);
  const p=await pageFor(a),q=await pageFor(b);
  eq(await p.evaluate(()=>state.accounts),[]);eq(await q.evaluate(()=>state.accounts),[]);
  eq(await p.evaluate(x=>save(x),d),true);await synced(p);
  const saved=await read(a);eq(financial(saved.data),d,'Persist modern payload through real browser and Auth');
  eq(await read(b),beforeB,'Other user unchanged');
  await p.reload();await p.waitForFunction(()=>ready);eq(await p.evaluate(()=>state),d,'Reload preserves financial fields');
  eq(await q.evaluate(()=>state.accounts),[],'Second browser unaffected');
  const downgrade=await request(own(a),{method:'PATCH',token:a.token,body:{data:{...d,smartSchema:1}},prefer:'return=representation'});eq(downgrade.status,400);eq(downgrade.data.code,'23514');eq(await read(a),saved);
  const missing={...d};delete missing.subBuckets;
  const rejected=await request(own(a),{method:'PATCH',token:a.token,body:{data:missing}});eq(rejected.data.code,'23514');eq(await read(a),saved);
  const stale=await request(own(a)+'&updated_at=eq.'+encodeURIComponent(beforeA.updated_at),{method:'PATCH',token:a.token,body:{data:d},prefer:'return=representation'});eq(stale.data,[]);eq(await read(a),saved);
  const second=await pageFor(a);
  eq(await p.evaluate(()=>save(changeSubBucket(state,'fixture',1000,localDay()))),true);await synced(p);
  const updated=await read(a);eq(updated.data.subBuckets[0].reserved,11000);
  eq(await second.evaluate(()=>save(changeSubBucket(state,'fixture',2000,localDay()))),true);
  await second.waitForFunction(()=>cloudConflict);eq(await read(a),updated);
  await second.reload();await second.waitForFunction(()=>cloudConflict);eq(await second.evaluate(()=>state.subBuckets[0].reserved),12000,'Conflict draft retained');
  eq(await read(a),updated);eq(await read(b),beforeB);
  // The new client saves the payment atomically. Simulate a stale client that
  // has even reloaded the latest revision, but drops fields it cannot recognize.
  eq(await p.evaluate(()=>{const day=localDay();return save({...state,bills:[...state.bills,{id:'ledger-fixture',name:'Pago ficticio',category:'Vivienda y servicios',account:1,amount:2500,frequency:'monthly',due:day,anchor:Number(day.slice(-2)),lastPaid:null}]});}),true);
  await synced(p);
  eq(await p.evaluate(()=>{const bill=state.bills.find(b=>b.id==='ledger-fixture');return save(confirmManualBillPayment(state,bill.id,bill.due,localDay(),bill.amount,'new',localDay()));}),true);
  await synced(p);
  const ledgerSaved=await read(a);eq(ledgerSaved.data.paymentLedger,1);eq(ledgerSaved.data.expenses.at(-1).billPayment.id,'ledger-fixture');
  const staleFormat={...ledgerSaved.data,expenses:ledgerSaved.data.expenses.map(({billPayment,...e})=>e)};delete staleFormat.paymentLedger;
  const staleWrite=await request(own(a)+'&updated_at=eq.'+encodeURIComponent(ledgerSaved.updated_at),{method:'PATCH',token:a.token,body:{data:staleFormat},prefer:'return=representation'});
  eq(staleWrite.status,400);eq(staleWrite.data.code,'23514');eq(await read(a),ledgerSaved);
  const corrupt={...ledgerSaved.data,expenses:[...ledgerSaved.data.expenses,ledgerSaved.data.expenses.at(-1)]};
  const duplicate=await request(own(a),{method:'PATCH',token:a.token,body:{data:corrupt}});eq(duplicate.status,400);eq(duplicate.data.code,'23514');eq(await read(a),ledgerSaved);
  await p.reload();await p.waitForFunction(()=>ready);eq(await p.evaluate(()=>state.paymentLedger),1);eq(await p.evaluate(()=>state.expenses.at(-1).billPayment.id),'ledger-fixture');
  eq(await read(b),beforeB);
  // Sign out with no outstanding changes and prove that client UI no longer contains financial data.
  await p.evaluate(async()=>{const r=await cloudClient.auth.signOut({scope:'local'});if(r.error)throw r.error;});
  await p.waitForFunction(()=>!ready);eq(await p.evaluate(()=>state.accounts),[]);for(const id of ['home-money-section','home-payment-summary','home-bank-summary','home-details-section','home-next-action-content'])eq(await p.locator('#'+id).textContent(),'');eq(await p.locator('#home-today-card').isHidden(),true);eq(await p.locator('#home-summary').isHidden(),true);eq(await p.locator('#sub-summary').innerText(),'');
  eq(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
 console.log(checks+' real local Supabase Auth, REST, RLS, persistence and conflict checks passed; production never contacted');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
