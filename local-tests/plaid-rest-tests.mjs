// Execute the very same Edge handler with only Plaid HTTP replaced by fixtures.
// Auth and all persistence use the real local Supabase instance.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const s=spawnSync(process.execPath,[path.join(here,'node_modules/supabase/dist/supabase.js'),'status','--workdir',here,'-o','json'],{encoding:'utf8',windowsHide:true});
assert.equal(s.status,0);const cfg=JSON.parse(s.stdout),base='http://127.0.0.1:54321';assert.equal(cfg.API_URL,base);
const variables={SUPABASE_URL:base,SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,PLAID_ENV:'sandbox',PLAID_LOCAL_ONLY:'true',PLAID_CLIENT_ID:'fake-client',PLAID_SANDBOX_SECRET:'fake-secret',PLAID_TOKEN_KEY:randomBytes(32).toString('base64')};
let handler,checks=0;
globalThis.Deno={env:{get:name=>variables[name]},serve:fn=>{handler=fn;}};
const originalFetch=globalThis.fetch;
const fakeToken='access-sandbox-fixture-'+randomUUID(),id='fixture-'+randomUUID();
let syncCalls=0,removeCalls=0;
globalThis.fetch=async(url,options)=>{
 const u=new URL(url);
 if(u.origin===base)return originalFetch(url,options);
 assert.equal(u.origin,'https://sandbox.plaid.com');
 const body=JSON.parse(options.body);assert.equal(body.secret,'fake-secret');
 let reply;
 if(u.pathname==='/link/token/create'){assert.equal(body.products[0],'transactions');reply={link_token:'link-sandbox-fixture'};}
 else if(u.pathname==='/item/public_token/exchange')reply={item_id:id,access_token:fakeToken};
 else {
  assert.equal(body.access_token,fakeToken,'encrypted token must decrypt only on server');
  if(u.pathname==='/accounts/balance/get')reply={accounts:[{account_id:'a',name:'Ficticia',mask:'0000',balances:{current:15,available:null,iso_currency_code:'USD'}}]};
  else if(u.pathname==='/transactions/sync'){
   syncCalls++;reply={added:syncCalls===1?[{transaction_id:'t',account_id:'a',date:'2026-12-09',name:'Test',amount:5,iso_currency_code:'USD',pending:false}]:[],modified:syncCalls===3?[{transaction_id:'t',account_id:'a',date:'2026-12-09',name:'Test modified',amount:7,iso_currency_code:'USD',pending:false}]:[],removed:syncCalls===4?[{transaction_id:'t'}]:[],has_more:syncCalls===1,next_cursor:'cursor'+syncCalls};
  }else if(u.pathname==='/item/remove'){removeCalls++;reply={request_id:'fake'};}else throw Error('Unexpected Plaid endpoint');
 }
 return Response.json(reply);
};
await import('./supabase/functions/plaid-sandbox/index.ts');
const signup=await originalFetch(base+'/auth/v1/signup',{method:'POST',headers:{apikey:cfg.ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:'rest-'+randomUUID()+'@example.invalid',password:randomUUID()+'aA7!'})});const user=await signup.json();assert.ok(user.access_token);
async function call(body,origin='http://127.0.0.1:4173') {const r=await handler(new Request(base+'/functions/v1/plaid-sandbox',{method:'POST',headers:{Authorization:'Bearer '+user.access_token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};}
assert.equal((await call({action:'list'},'https://example.com')).status,403);checks++;
variables.PLAID_ENV='production';assert.equal((await call({action:'list'})).status,403);variables.PLAID_ENV='sandbox';checks++;
assert.equal((await call({action:'link'})).data.link_token,'link-sandbox-fixture');checks++;
assert.equal((await call({action:'exchange',public_token:'public-production-fake'})).status,400);checks++;
const exchange=await call({action:'exchange',public_token:'public-sandbox-fake'});assert.equal(exchange.status,200,JSON.stringify(exchange));assert.ok(!JSON.stringify(exchange).includes(fakeToken));checks++;
const stored=await originalFetch(base+'/rest/v1/bank_sandbox_state?user_id=eq.'+user.user.id,{headers:{apikey:cfg.SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SERVICE_ROLE_KEY}}).then(r=>r.json());assert.notEqual(stored[0].document.items[0].token,fakeToken);assert.ok(stored[0].document.items[0].token);checks++;
const synced=await call({action:'sync',item_id:id});assert.equal(synced.status,200,JSON.stringify(synced));assert.equal(syncCalls,2);assert.equal(synced.data.items[0].transactions.length,1);assert.equal(synced.data.items[0].accounts[0].balances.available,null);assert.ok(!JSON.stringify(synced).includes('cursor2'));checks++;
const modified=await call({action:'sync',item_id:id});assert.equal(modified.data.items[0].transactions[0].amount,7);checks++;
const removed=await call({action:'sync',item_id:id});assert.equal(removed.data.items[0].transactions[0].removed,true);checks++;
const disconnected=await call({action:'disconnect',item_id:id});assert.equal(disconnected.status,200);assert.equal(disconnected.data.items[0].status,'disconnected');assert.equal(removeCalls,1);checks++;
assert.equal((await call({action:'sync',item_id:id})).status,400);checks++;
globalThis.fetch=originalFetch;
console.log(JSON.stringify({status:'PASS',checks,backend:'same Edge handler in Node; real local Auth/PostgreSQL; mocked Plaid HTTP; AES-GCM round trip verified'}));
