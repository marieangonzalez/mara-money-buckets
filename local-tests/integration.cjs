const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const api='http://127.0.0.1:54321';
const cli=path.join(__dirname,'node_modules','supabase','dist','supabase.js');
const status=spawnSync(process.execPath,[cli,'status','-o','json','--workdir',__dirname],{encoding:'utf8',windowsHide:true});
if(status.status!==0){console.error('Supabase local no está disponible. Inicia Docker y ejecuta supabase start desde local-tests.');process.exit(1);}
let config;try{config=JSON.parse(status.stdout);}catch{throw Error('No se pudo leer el estado local sin exponer claves.');}
assert.equal(config.API_URL,api,'Only the local test API is allowed');
const key=config.ANON_KEY || config.PUBLISHABLE_KEY;
assert.ok(key,'Missing local public key');
const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const model={};vm.createContext(model);vm.runInContext(source.split('<script>')[1].split('const el =')[0]+';this.empty=initial();',model);
const empty=JSON.parse(JSON.stringify(model.empty));
let checks=0;
async function request(route,{token=key,method='GET',body,prefer}={}){
  const url=new URL(route,api);assert.equal(url.origin,api);
  const response=await fetch(url,{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body?JSON.stringify(body):undefined});
  const text=await response.text();return {ok:response.ok,status:response.status,data:text?JSON.parse(text):null};
}
async function createUser(){
  const email='test-'+randomUUID()+'@example.invalid',password=randomUUID()+'aA!7';
  const signup=await request('/auth/v1/signup',{method:'POST',body:{email,password}});
  assert.ok(signup.ok && signup.data.access_token,'Local signup must return a session');
  return {id:signup.data.user.id,token:signup.data.access_token,email,password};
}
const rows='/rest/v1/mara_money_data';
const read=async user=>{const r=await request(rows+'?user_id=eq.'+user.id+'&select=*',{token:user.token});assert.ok(r.ok);return r.data[0];};
(async()=>{
 const a=await createUser(),b=await createUser();checks++;
 for(const user of [a,b]){
   const r=await request(rows,{token:user.token,method:'POST',body:{user_id:user.id,data:empty,updated_at:'2026-12-01T00:00:00.000Z'}});assert.ok(r.ok,'own insert');
 }checks++;
 const foreign=await request(rows+'?user_id=eq.'+a.id+'&select=*',{token:b.token});assert.deepEqual(foreign.data,[]);checks++;
 const changeOther=await request(rows+'?user_id=eq.'+a.id,{token:b.token,method:'PATCH',body:{data:{foreign:true}},prefer:'return=representation'});assert.ok(changeOther.ok);assert.deepEqual(changeOther.data,[]);assert.deepEqual((await read(a)).data,empty);checks++;
 const hijack=await request(rows+'?user_id=eq.'+a.id,{token:a.token,method:'PATCH',body:{user_id:b.id}});assert.equal(hijack.ok,false);assert.equal(hijack.data.code,'42501');checks++;
 const anon=await request(rows+'?select=*');assert.ok(!anon.ok || anon.data.length===0);checks++;
 const saved=await read(a);
 const one=await request(rows+'?user_id=eq.'+a.id+'&updated_at=eq.'+encodeURIComponent(saved.updated_at),{token:a.token,method:'PATCH',body:{data:empty,updated_at:'2026-12-02T00:00:00.000Z'},prefer:'return=representation'});assert.equal(one.data.length,1);
 const stale=await request(rows+'?user_id=eq.'+a.id+'&updated_at=eq.'+encodeURIComponent(saved.updated_at),{token:a.token,method:'PATCH',body:{data:{stale:true},updated_at:'2026-12-03T00:00:00.000Z'},prefer:'return=representation'});assert.deepEqual(stale.data,[]);assert.deepEqual((await read(a)).data,empty);checks++;
 // Serve a memory-only copy, replacing exactly the cloud endpoint and public key.
 let html=source.replace(/const cloudUrl = '[^']+';/,"const cloudUrl = '"+api+"';").replace(/const cloudPublicKey = '[^']+';/,"const cloudPublicKey = '"+key+"';");
 assert.ok(!html.includes('qkasvabnygwlfqagafqd.supabase.co'));
 const server=http.createServer((req,res)=>{
   const asset=new URL(req.url,'http://127.0.0.1').pathname.slice(1);
   if(asset==='academic.css' || /^images\/[a-z]+\.png$/.test(asset)){
     res.setHeader('Content-Type',asset.endsWith('.css')?'text/css':'image/png');res.end(fs.readFileSync(path.join(__dirname,'..',asset)));return;
   }
   res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 let browser;
 try{
   browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
   const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.hostname==='127.0.0.1' || ['cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.continue();
     return route.abort();
   });
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#cloud-email').fill(a.email);await page.locator('#cloud-password').fill(a.password);await page.locator('#cloud-signin').click();
   await page.waitForFunction(()=>ready);assert.equal(await page.evaluate(()=>state.accounts.length),0);checks++;
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('#bank-account-name').fill('Bucket ficticio');await page.locator('#bank-account-add').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);assert.equal((await read(a)).data.accounts[0],'Bucket ficticio');checks++;
   await page.locator('#bank-account-name').fill('Ahorros');await page.locator('#bank-account-add').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   await page.locator('[data-manage-bucket="1"]').click();
   assert.equal(await page.locator('#bank-choice').inputValue(),'1');
   await page.locator('#bank-new-name').fill('Ahorros de prueba');await page.locator('#bank-rate').fill('25');await page.locator('#bank-rate-target').selectOption('0');
   await page.locator('#edit-bank button[type=submit]').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   assert.deepEqual((await read(a)).data.rates,[7500,2500]);assert.equal((await read(a)).data.accounts[1],'Ahorros de prueba');checks++;
   const scheduled=(await read(a)).data;scheduled.nextRates=[7000,3000];
   const scheduledWrite=await request(rows+'?user_id=eq.'+a.id,{token:a.token,method:'PATCH',body:{data:scheduled,updated_at:new Date().toISOString()}});assert.ok(scheduledWrite.ok);
   await page.reload();await page.waitForFunction(()=>ready);await page.locator('.primary-nav a[href="#preferences-title"]').click();
   assert.equal(await page.locator('.rate').nth(0).inputValue(),'70');
   await page.locator('.rate').nth(0).fill('65');await page.locator('.rate').nth(1).fill('35');await page.locator('#save-settings').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   const configured=(await read(a)).data;assert.deepEqual(configured.rates,[7500,2500]);assert.deepEqual(configured.nextRates,[6500,3500]);checks++;
   await page.locator('#open-goal-plan').click();await page.locator('#goal-income').fill('1000');await page.locator('#goal-income-cadence').selectOption('weekly');
   await page.locator('#goal-purpose-0').fill('Hogar de ejemplo');await page.locator('#goal-amount-0').fill('440');await page.locator('#goal-cadence-0').selectOption('biweekly');
   await page.locator('.goal-external-fields').first().locator('summary').click();await page.locator('#goal-external-0').fill('400');await page.locator('#goal-external-cadence-0').selectOption('biweekly');await page.locator('#goal-budget-0').fill('800');await page.locator('#goal-budget-cadence-0').selectOption('biweekly');
   await page.locator('#goal-purpose-1').fill('Ahorro de ejemplo');await page.locator('#goal-remainder').selectOption('1');await page.locator('#goal-plan-form button[type=submit]').click();
   assert.equal((await read(a)).data.goalPlan,null,'a proposal must not write');checks++;
   await page.locator('#apply-goal-plan').click();await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   const withGoals=(await read(a)).data;assert.deepEqual(withGoals.rates,[7500,2500]);assert.deepEqual(withGoals.nextRates,[2200,7800]);assert.equal(withGoals.goalPlan.income,100000);assert.equal((await read(b)).data.goalPlan,null);checks++;
   await page.reload();await page.waitForFunction(()=>ready);await page.locator('.primary-nav a[href="#preferences-title"]').click();await page.locator('#open-goal-plan').click();
   assert.equal(await page.locator('#goal-income').inputValue(),'1000.00');assert.equal(await page.locator('#goal-external-0').inputValue(),'400.00');await page.locator('#close-goal-plan').click();checks++;
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('#amount').fill('400');await page.locator('#source').selectOption('0');await page.locator('#income-allocation').selectOption('direct');await page.locator('#save-entry').click();await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   assert.deepEqual((await read(a)).data.entries.at(-1).rates,[10000,0]);assert.equal((await read(a)).data.goalPlan.income,100000);checks++;
   await page.locator('#opening-form').evaluate(e=>{e.closest('details').open=true;});
   await page.locator('#opening-1').fill('20');await page.locator('#save-opening').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   await page.locator('[data-manage-bucket="1"]').click();await page.locator('#delete-bank').click();
   await page.locator('#confirm-delete-bank').click();await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   const afterDelete=(await read(a)).data;assert.deepEqual(afterDelete.removedAccounts,[1]);assert.deepEqual(afterDelete.rates,[10000,0]);
   assert.equal(afterDelete.manualTransfers[0].amount,2000);assert.equal(afterDelete.manualTransfers[0].destination,0);assert.equal(await page.locator('[data-manage-bucket]').count(),1);checks++;
   await page.locator('.primary-nav a[href="#tracking-title"]').click();await page.locator('#report-scope').selectOption('historical');
   const historicalDownload=page.waitForEvent('download');await page.locator('#download-report').click();
   const csv=fs.readFileSync(await (await historicalDownload).path(),'utf8');assert.match(csv,/Ahorros de prueba/);assert.match(csv,/ID cuenta origen/);checks++;
   await page.locator('.primary-nav a[href="#preferences-title"]').click();
   await page.locator('#feedback-name').fill('Prueba local');await page.locator('#feedback-email').fill(a.email);await page.locator('#feedback-category').selectOption('Diseño');await page.locator('#feedback-message').fill('Sugerencia ficticia para verificar el formulario.');await page.locator('#feedback-form button').click();
   assert.match(await page.locator('#feedback-status').innerText(),/únicamente en este navegador/);checks++;
   await page.locator('#backup-section > summary').click();await page.locator('#open-reset').click();
   const download=page.waitForEvent('download');await page.locator('#reset-backup').click();await download;
   await page.locator('#backup-confirmed').check();await page.locator('#reset-confirmation').fill('REINICIAR');await page.locator('#reset-mode').selectOption('all');await page.locator('#reset-form button[type=submit]').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   assert.deepEqual((await read(a)).data.accounts,[]);assert.deepEqual((await read(b)).data,empty);checks++;
   const login=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:a.email,password:a.password}});assert.ok(login.ok && login.data.access_token);checks++;
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
 console.log(JSON.stringify({status:'PASS',localIntegrationChecks:checks,endpoint:api,production:'never contacted'},null,2));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
