// Production handler, real LOCAL Auth/PostgreSQL, exclusively mocked Plaid HTTP.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
const status=spawnSync(process.execPath,['local-tests/node_modules/supabase/dist/supabase.js','status','--workdir','local-tests','-o','json'],{encoding:'utf8',windowsHide:true});
assert.equal(status.status,0,'Local stack required');
const cfg=JSON.parse(status.stdout),local='http://127.0.0.1:54321';assert.equal(cfg.API_URL,local);
const realFetch=globalThis.fetch,remote='https://fixture.supabase.co',origin='https://money.example';
const signup=async()=>{const r=await realFetch(local+'/auth/v1/signup',{method:'POST',headers:{apikey:cfg.ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.invalid',password:randomUUID()+'aA7!'})});const u=await r.json();assert.ok(u.access_token);return u;};
const a=await signup(),b=await signup();
const env={SUPABASE_URL:remote,SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,PLAID_ENV:'production',PLAID_PRODUCTION_USER_ID:a.user.id,PLAID_PRODUCTION_ORIGIN:origin,PLAID_PRODUCTION_RETURN_PATH:'/index.html',PLAID_PRODUCTION_REDIRECT_URI:origin+'/index.html',PLAID_CLIENT_ID:'fixture',PLAID_PRODUCTION_SECRET:'fixture',PLAID_PRODUCTION_TOKEN_KEY:randomBytes(32).toString('base64')};
let handler,calls=[],checks=0,exchanges=0,removes=0,institution='ins_123154',failCleanup=false,failInfo=false;
const token='access-production-FIXTURE-'+randomUUID();
globalThis.Deno={env:{get:n=>env[n]},serve:fn=>handler=fn};
globalThis.fetch=async(url,options)=>{
 const u=new URL(url);
 if(u.origin===remote)return realFetch(local+u.pathname+u.search,options);
 // Any unmocked network call aborts the suite, including Sandbox.
 assert.equal(u.origin,'https://production.plaid.com');calls.push(u.pathname);
 const body=JSON.parse(options.body);assert.equal(body.secret,'fixture');
 let data;
 switch(u.pathname){
 case '/link/token/create':assert.deepEqual(body.products,['transactions']);assert.equal(body.redirect_uri,env.PLAID_PRODUCTION_REDIRECT_URI);data={link_token:'link-production-FIXTURE'};break;
 case '/item/public_token/exchange':exchanges++;data={access_token:token,item_id:'item-'+exchanges};break;
 case '/item/get':data={item:{institution_id:institution}};break;
 case '/institutions/get_by_id':if(failInfo)return Response.json({error_code:'FIXTURE_FAILURE'},{status:400});data={institution:{name:'Banco ficticio'}};break;
 case '/accounts/balance/get':assert.equal(body.access_token,token);data={accounts:[{account_id:'a',name:'Ficticia',mask:'0000',balances:{current:100,available:null,iso_currency_code:'USD'}}]};break;
 case '/transactions/sync':data={added:[{transaction_id:'t',account_id:'a',amount:5,date:'2026-12-10',iso_currency_code:'USD',pending:false}],modified:[],removed:[],has_more:false,next_cursor:'private-cursor'};break;
 case '/item/remove':removes++;if(failCleanup)return Response.json({error_code:'FIXTURE_CLEANUP_FAILURE'},{status:400});data={};break;
 default:throw Error('Unexpected provider endpoint '+u.pathname);
 }return Response.json(data);
};
await import('./supabase/functions/plaid-firstbank-pilot/index.ts');
async function call(body,user=a.access_token,source=origin){const r=await handler(new Request(remote+'/functions/v1/plaid-production',{method:'POST',headers:{Authorization:'Bearer '+user,Origin:source,'Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};}
assert.equal((await call({action:'link'})).status,403);assert.equal(calls.length,0);checks++;
env.PLAID_PRODUCTION_ENABLED='true';
assert.equal((await call({action:'link'},'invalid')).status,401);checks++;
assert.equal((await call({action:'link'},b.access_token)).status,403);assert.equal(calls.length,0);checks++;
for(const action of ['list','exchange','sync','map','review','disconnect','cancel_link']){
 assert.equal((await call({action,item_id:'foreign'},b.access_token,'')).status,403);assert.equal(calls.length,0);checks++;
}
assert.equal((await call({action:'link'},'')).status,401);checks++;
assert.equal((await call({action:'link'},a.access_token,'https://evil.example')).status,403);checks++;
env.PLAID_ENV='sandbox';assert.equal((await call({action:'link'})).status,403);env.PLAID_ENV='production';checks++;
env.PLAID_PRODUCTION_REDIRECT_URI=origin+'/wrong';assert.equal((await call({action:'link'})).status,403);env.PLAID_PRODUCTION_REDIRECT_URI=origin+'/index.html';checks++;
for(const path of ['//evil.example','/../index.html','/%2f%2fevil','/\\evil','/index.html?next=https://evil.example']){
 env.PLAID_PRODUCTION_RETURN_PATH=path;env.PLAID_PRODUCTION_REDIRECT_URI=origin+path;
 assert.equal((await call({action:'link'})).status,403);assert.equal(calls.length,0);checks++;
}
env.PLAID_PRODUCTION_RETURN_PATH='/index.html';env.PLAID_PRODUCTION_REDIRECT_URI=origin+'/index.html';
const ro=await call({action:'list'});assert.equal(ro.status,200);assert.equal(ro.data.pilot_read_only,true);assert.deepEqual(ro.data.items,[]);checks++;
assert.equal((await call({action:'link'})).status,403);assert.equal(calls.length,0);checks++;
env.PLAID_PILOT_CONNECT_ENABLED='true';
const capability=await call({action:'list'});assert.equal(capability.data.pilot_connect,true);assert.equal(capability.data.pilot_read_only,false);checks++;
const link=await call({action:'link'});assert.equal(link.status,200);assert.ok(link.data.session_id);checks++;
assert.equal((await call({action:'link'})).status,400);checks++;
assert.equal((await call({action:'exchange',public_token:'public-sandbox-fake',session_id:link.data.session_id,institution_id:institution})).status,400);checks++;
const exchange={action:'exchange',public_token:'public-production-fixture',session_id:link.data.session_id,institution_id:institution};
assert.equal((await call({...exchange,institution_id:'ins_100070'})).status,400);assert.equal(exchanges,0);checks++;
const concurrent=await Promise.all([call(exchange),call(exchange)]);assert.equal(concurrent.filter(r=>r.status===200).length,1);assert.equal(exchanges,1);checks++;
assert.equal((await call(exchange)).status,400);assert.equal(exchanges,1);checks++;
const good=concurrent.find(r=>r.status===200);assert.ok(!JSON.stringify(good).includes(token));assert.ok(!JSON.stringify(good).includes('session_id'));checks++;
const admin=async(path,method='GET',body)=>realFetch(local+'/rest/v1/'+path,{method,headers:{apikey:cfg.SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
const money={version:1,accounts:['Manual','VegaCoop'],rates:[5000,5000],purposes:['',''],buckets:Array(8).fill(-1),entries:[],expenses:[],opening:[1234,5678],manualTransfers:[],creditCards:[],coupleFinances:[],coupleSavings:null,goalPlan:null,bills:[],billHistory:[],nextRates:null,provisional:false};
assert.ok((await admin('mara_money_data','POST',{user_id:a.user.id,data:money})).ok);checks++;
const readMoney=async()=> (await (await admin('mara_money_data?user_id=eq.'+a.user.id)).json())[0];
const beforeMoney=await readMoney();
const stored=await (await admin('bank_production_state?user_id=eq.'+a.user.id)).json();assert.ok(stored[0].document.items[0].token);assert.notEqual(stored[0].document.items[0].token,token);checks++;
for(const key of [cfg.ANON_KEY,a.access_token,b.access_token]){
 const headers={apikey:cfg.ANON_KEY,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 assert.equal((await realFetch(local+'/rest/v1/bank_production_state',{headers})).ok,false);
 assert.equal((await realFetch(local+'/rest/v1/rpc/commit_bank_production',{method:'POST',headers,body:JSON.stringify({p_user:a.user.id,p_revision:0,p_document:{items:[]}})})).ok,false);checks+=2;
}
const id=good.data.items[0].id;
const sync=await call({action:'sync',item_id:id});assert.equal(sync.status,200);assert.equal(sync.data.items[0].accounts[0].balances.current,100);assert.ok(!JSON.stringify(sync).includes('private-cursor'));checks++;
assert.equal((await call({action:'sync',item_id:id})).data.items[0].transactions.length,1);checks++;
assert.deepEqual(await readMoney(),beforeMoney,'sync must not overwrite manual balances or existing movements');checks++;
for(const action of ['map','review','transfer','import']){assert.equal((await call({action,item_id:id})).status,403);checks++;}
assert.deepEqual(await readMoney(),beforeMoney);checks++;
assert.equal((await call({action:'link'})).status,400);assert.equal(exchanges,1);checks++;
env.PLAID_PILOT_CONNECT_ENABLED='false';assert.equal((await call({action:'sync',item_id:id})).status,403);checks++;
env.PLAID_PILOT_CONNECT_ENABLED='true';assert.equal((await call({action:'disconnect',item_id:id})).status,200);assert.equal(removes,1);checks++;
assert.equal((await call({action:'link'})).status,400,'Disconnected Items still count toward first pilot limit');checks++;
assert.deepEqual(await readMoney(),beforeMoney);checks++;
console.log(checks+' FirstBank pilot checks passed; provider mocked and financial data unchanged');
