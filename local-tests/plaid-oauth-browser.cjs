// Browser-level OAuth return checks; every request is intercepted, no bank traffic.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('./node_modules/playwright');
const original=fs.readFileSync('index.html','utf8');
const origin='https://marieangonzalez.github.io',callback=origin+'/mara-money-buckets/index.html';
const mock=`<script>window.supabase={createClient(){return {auth:{onAuthStateChange(){},getSession(){return new Promise(()=>{})}},functions:{async invoke(name,{body}){(window.requests??=[]).push({name,body});return {data:{items:[]},error:null};}}}}};window.Plaid={create(config){window.linkConfig=config;return {open(){window.linkOpened=true},destroy(){}}}};</script>`;
const html=original.replace(/<script src="https:\/\/cdn.jsdelivr.net[^>]*><\/script>/,mock).replace('const bankProductionEnabled=false;','const bankProductionEnabled=true;');
let checks=0;
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 try{
  async function pageFor({session={},query='?oauth_state_id=fixture',enabled=true}={}){
   const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin && u.pathname==='/mara-money-buckets/index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:enabled?html:html.replace('const bankProductionEnabled=true;','const bankProductionEnabled=false;')});return route.abort();});
   await page.addInitScript(({session,callback})=>sessionStorage.setItem('msb-plaid-oauth',JSON.stringify({link_token:'link-production-fixture',session_id:'session-fixture',user:'A',mode:'production',expires:Date.now()+60000,redirect_uri:callback,...session})),{session,callback});
   await page.goto(callback+query);
   assert.equal(await page.evaluate(()=>window.linkOpened || false),false,'must wait for authentication');
   await page.evaluate(()=>{ready=true;cloudUser={id:'A'};});
   await page.waitForFunction(()=>window.linkOpened || document.getElementById('bank-message').textContent.includes('inválido'));
   assert.deepEqual(errors,[]);return page;
  }
  let page=await pageFor();checks++;
  assert.deepEqual(await page.evaluate(()=>({token:linkConfig.token,received:linkConfig.receivedRedirectUri})),{token:'link-production-fixture',received:callback+'?oauth_state_id=fixture'});checks++;
  await page.evaluate(()=>linkConfig.onSuccess('public-production-fixture',{institution:{institution_id:'ins_1'}}));await page.waitForFunction(()=>!bankBusy);
  assert.deepEqual(await page.evaluate(()=>requests),[{name:'plaid-production',body:{action:'exchange',public_token:'public-production-fixture',session_id:'session-fixture',institution_id:'ins_1'}}]);checks++;
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('msb-plaid-oauth')),null);assert.equal(new URL(page.url()).search,'');checks++;await page.close();
  for(const params of [{session:{user:'B'}},{session:{expires:0}},{session:{mode:'sandbox'}},{session:{redirect_uri:origin+'/wrong'}},{query:'?oauth_state_id=fixture&next=https://evil.example'},{query:'?oauth_state_id=fixture#untrusted'},{enabled:false}]){
   page=await pageFor(params);assert.equal(await page.evaluate(()=>window.linkOpened || false),false);assert.equal(await page.evaluate(()=>window.requests?.length || 0),0);assert.equal(await page.evaluate(()=>sessionStorage.getItem('msb-plaid-oauth')),null);checks++;await page.close();
  }
  page=await pageFor();await page.evaluate(()=>{cloudEpoch++;linkConfig.onSuccess('public-production-stale',{institution:{institution_id:'ins_1'}});});assert.equal(await page.evaluate(()=>window.requests?.length || 0),0);checks++;await page.close();
  page=await pageFor();await page.evaluate(()=>linkConfig.onExit());await page.waitForFunction(()=>!bankBusy);assert.equal((await page.evaluate(()=>requests))[0].body.action,'cancel_link');assert.equal(new URL(page.url()).search,'');checks++;await page.close();
  console.log(JSON.stringify({status:'PASS',checks,backend:'Chromium; intercepted HTTPS application; mocked Supabase and Plaid; OAuth session binding, expiry, safe return and stale callbacks'}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
