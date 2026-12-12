const assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
const result=spawnSync(process.execPath,[path.join(__dirname,'node_modules/supabase/dist/supabase.js'),'status','--workdir',__dirname,'-o','json'],{encoding:'utf8',windowsHide:true});
if(result.status!==0)throw Error('Local Supabase required');
const cfg=JSON.parse(result.stdout),api='http://127.0.0.1:54321';assert.equal(cfg.API_URL,api);
const key=cfg.ANON_KEY,service=cfg.SERVICE_ROLE_KEY;let checks=0;
async function req(route,token=key,method='GET',body){
 const r=await fetch(api+route,{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 const text=await r.text();return {ok:r.ok,status:r.status,data:text?JSON.parse(text):null};
}
const bank=(user,body)=>req('/functions/v1/plaid-sandbox',user.token,'POST',body);
async function user(){const email='plaid-'+randomUUID()+'@example.invalid',password=randomUUID()+'aA7!';const r=await req('/auth/v1/signup',key,'POST',{email,password});assert.ok(r.ok);return {id:r.data.user.id,token:r.data.access_token,email,password};}
(async()=>{
 const a=await user(),b=await user();checks++;
 const money={version:1,accounts:['Ficticio A','Ficticio B'],rates:[5000,5000],purposes:['',''],buckets:Array(8).fill(-1),entries:[],expenses:[],opening:[0,0],manualTransfers:[],creditCards:[],coupleFinances:[],coupleSavings:null,goalPlan:null,bills:[],billHistory:[],nextRates:null,provisional:false};
 for(const u of [a,b])assert.ok((await req('/rest/v1/mara_money_data',u.token,'POST',{user_id:u.id,data:money})).ok);
 const item={id:'fake-'+randomUUID(),token:'encrypted-fixture-not-a-real-token',status:'connected',accounts:[{account_id:'fake-account',name:'Ficticia',bucket:0,bucketName:'Ficticio A',balances:{current:42,available:null,iso_currency_code:'USD'}}],transactions:[{transaction_id:'fake-tx',account_id:'fake-account',date:'2026-12-09',name:'Compra ficticia',amount:5,iso_currency_code:'USD',pending:false}]};
 assert.ok((await req('/rest/v1/bank_sandbox_state',service,'POST',{user_id:a.id,document:{items:[item]}})).ok);checks++;
 for(const token of [key,a.token,b.token]){
  assert.equal((await req('/rest/v1/bank_sandbox_state?select=*',token)).ok,false);
  assert.equal((await req('/rest/v1/rpc/commit_bank_sandbox',token,'POST',{p_user:a.id,p_revision:0,p_document:{items:[]}})).ok,false);checks+=2;
 }
 const anonymous=await req('/functions/v1/plaid-sandbox',key,'POST',{action:'list'});assert.equal(anonymous.ok,false);checks++;
 const foreign=await bank(b,{action:'map',item_id:item.id,account_id:'fake-account',bucket:0});assert.equal(foreign.status,404);checks++;
 const other=await bank(b,{action:'list'});assert.deepEqual(other.data.items,[]);checks++;
 const own=await bank(a,{action:'list'});assert.ok(own.ok,JSON.stringify(own.data));assert.equal(own.data.items.length,1);assert.ok(!JSON.stringify(own.data).includes(item.token));checks++;
 assert.equal((await bank(a,{action:'map',item_id:item.id,account_id:'fake-account',bucket:999})).ok,false);checks++;
 const read=async u=>(await req('/rest/v1/mara_money_data?user_id=eq.'+u.id,u.token)).data[0];
 const before=await read(a),beforeB=await read(b);
 const stale=await bank(a,{action:'review',item_id:item.id,transaction_id:'fake-tx',kind:'expense',money_revision:'2000-01-01T00:00:00Z'});assert.equal(stale.ok,false);assert.deepEqual((await read(a)).data,before.data);checks++;
 const body={action:'review',item_id:item.id,transaction_id:'fake-tx',kind:'expense',money_revision:before.updated_at};
 const concurrent=await Promise.all([bank(a,body),bank(a,body)]);assert.equal(concurrent.filter(r=>r.ok).length,1,JSON.stringify(concurrent));assert.equal((await read(a)).data.expenses.length,1);checks++;
 assert.equal((await bank(a,{...body,money_revision:(await read(a)).updated_at})).ok,false);assert.equal((await read(a)).data.expenses.length,1);checks++;
 assert.deepEqual(await read(b),beforeB);checks++;
 const after=await read(a);
 const rollback=await req('/rest/v1/rpc/commit_bank_sandbox',service,'POST',{p_user:a.id,p_revision:-1,p_document:{items:[]},p_money:{bad:true},p_money_revision:after.updated_at});assert.equal(rollback.ok,false);assert.deepEqual(await read(a),after);checks++;
 const fs=require('node:fs'),http=require('node:http');
 const root=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/const cloudUrl = '[^']+';/,"const cloudUrl = '"+api+"';").replace(/const cloudPublicKey = '[^']+';/,"const cloudPublicKey = '"+key+"';");
 const server=http.createServer((req,res)=>{
  const asset=new URL(req.url,'http://localhost').pathname.slice(1);
  if(/^(academic\.css|fonts\/[a-z]+\.woff2|images\/[a-z]+\.png)$/.test(asset)){res.setHeader('Content-Type',asset.endsWith('.css')?'text/css':asset.endsWith('.png')?'image/png':'font/woff2');res.end(fs.readFileSync(path.join(root,asset)));return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const {chromium}=require('playwright');browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
  const page=await browser.newPage(),errors=[],app='http://127.0.0.1:'+server.address().port;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());return [api,app].includes(u.origin) || u.origin==='https://cdn.jsdelivr.net'?route.continue():route.abort();});
  await page.goto(app);await page.locator('#cloud-email').fill(a.email);await page.locator('#cloud-password').fill(a.password);await page.locator('#cloud-signin').click();await page.waitForFunction(()=>ready);
  await page.locator('.primary-nav a[href="#preferences-title"]').click();await page.locator('#bank-refresh').click();await page.locator('.bank-institution > h4').first().waitFor();
  assert.ok((await page.locator('#bank-items').innerText()).includes('Disponible: No disponible'));checks++;
  assert.ok((await page.locator('#bank-review').innerText()).includes('Registrada anteriormente'));assert.equal(await page.locator('[data-bank-review]').count(),0);checks++;
  assert.equal(await page.locator('.bank-account-card').count(),1);checks++;
  assert.ok((await page.locator('.bank-transaction').innerText()).includes('Bucket: Ficticio A'));checks++;
  assert.equal(await page.locator('.bank-transaction .bank-negative').count(),1);checks++;
  await page.locator('#bank-filter-status').selectOption('pending');assert.equal(await page.locator('.bank-transaction').count(),0);checks++;
  await page.locator('#bank-filter-status').selectOption('recorded');assert.equal(await page.locator('.bank-transaction').count(),1);checks++;
  await page.locator('#bank-filter-from').fill('2026-12-10');assert.equal(await page.locator('.bank-transaction').count(),0);checks++;
  await page.locator('#bank-filter-from').fill('');await page.locator('#bank-filter-to').fill('2026-12-08');assert.equal(await page.locator('.bank-transaction').count(),0);checks++;
  await page.locator('#bank-filter-to').fill('');await page.locator('#bank-filter-account').selectOption(item.id+':fake-account');assert.equal(await page.locator('.bank-transaction').count(),1);checks++;
  await page.locator('#bank-filter-status').selectOption('');
  let exchanges=0;
  await page.route('https://cdn.plaid.com/link/v2/stable/link-initialize.js',route=>route.fulfill({contentType:'text/javascript',body:'window.Plaid={create(config){window.testLink=config;return {open(){setTimeout(()=>config.onSuccess("public-sandbox-browser-fixture"),30)},destroy(){}}}};'}));
  await page.route(api+'/functions/v1/plaid-sandbox',async route=>{
   const body=route.request().postDataJSON();
   if(body.action==='link')return route.fulfill({json:{link_token:'link-sandbox-browser-fixture'}});
   if(body.action==='exchange'){assert.equal(body.public_token,'public-sandbox-browser-fixture');exchanges++;return route.fulfill({json:own.data});}
   return route.continue();
  });
  await page.locator('#bank-connect').click();await page.waitForFunction(()=>window.testLink?.token==='link-sandbox-browser-fixture');await page.waitForFunction(()=>!bankBusy);await page.waitForTimeout(100);assert.equal(exchanges,1);checks++;
  await page.locator('#bank-refresh').click();await page.waitForFunction(()=>!bankBusy);
  await page.locator('[data-bank-map]').selectOption('1');await page.waitForFunction(()=>!bankBusy);assert.equal((await bank(a,{action:'list'})).data.items[0].accounts[0].bucket,1);checks++;
  fs.mkdirSync(path.join(__dirname,'private'),{recursive:true});
  for(const width of [390,1440]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.locator('#bank-connections').screenshot({path:path.join(__dirname,'private','bank-'+width+'.png')});checks++;}
  await page.evaluate(()=>cloudLock());assert.equal(await page.locator('#bank-items').innerText(),'');assert.equal(await page.locator('#bank-review').innerText(),'');assert.deepEqual(errors,[]);checks++;
  await page.evaluate(()=>{cloudEpoch++;window.testLink.onSuccess('public-sandbox-stale');});await page.waitForTimeout(50);assert.equal(exchanges,1);checks++;
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
 console.log(JSON.stringify({status:'PASS',checks,backend:'real local Auth, PostgreSQL, Edge Function and Chromium; fictional Plaid fixtures; no Plaid credentials'}));
})().catch(e=>{console.error(e);process.exitCode=1;});
