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
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);});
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
   await page.locator('.primary-nav a[href="#operations-title"]').click();await page.locator('#open-buckets').click();
   await page.locator('#bank-account-name').fill('Bucket ficticio');await page.locator('#bank-account-add').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);assert.equal((await read(a)).data.accounts[0],'Bucket ficticio');checks++;
   await page.keyboard.press('Escape');await page.locator('.primary-nav a[href="#preferences-title"]').click();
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
