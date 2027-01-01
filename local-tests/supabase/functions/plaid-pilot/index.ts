import {collectSync,applySync,review} from '../_shared/plaid-core.mjs';
import {linkBankExisting,bankQuickPlan,updateBankMerchantRule,bankCalendarPlan,bankTransferPlan} from '../_shared/bank-reconciliation.mjs';
import {quickAdaptiveEntry,validateQuickMoney,quickCalendarProposal} from '../_shared/smart-quick-model.mjs';
const env=(name:string)=>Deno.env.get(name) || '';
const base=env('SUPABASE_URL');
// Second institution is disabled until an operator verifies its exact Plaid ID and Trial capacity.
const firstBankId='ins_123154';
function pilotPolicy(){
 const popular=env('PLAID_PILOT_POPULAR_INSTITUTION_ID');
 const cap=env('PLAID_PILOT_MAX_ITEMS'),second=['2','3','4'].includes(cap)&&/^ins_[a-zA-Z0-9]+$/.test(popular)&&popular!==firstBankId;
 const credit=env('PLAID_PILOT_CREDIT_INSTITUTION_ID'),third=['3','4'].includes(cap)&&second&&/^ins_[a-zA-Z0-9]+$/.test(credit)&&![firstBankId,popular].includes(credit);
 const extra=env('PLAID_PILOT_SECOND_CREDIT_INSTITUTION_ID'),fourth=cap==='4'&&third&&/^ins_[a-zA-Z0-9]+$/.test(extra)&&![firstBankId,popular,credit].includes(extra);
 const ids=fourth?[firstBankId,popular,credit,extra]:third?[firstBankId,popular,credit]:second?[firstBankId,popular]:[firstBankId];
 return {ids,max:ids.length,creditIds:ids.slice(2)};
}
function assertPilotCapacity(doc:any,policy:ReturnType<typeof pilotPolicy>){
 if(doc.items.some((i:any)=>['reserved','verification_required'].includes(i.status)))throw Error('Resolve pending connections before opening Link');
 if(doc.items.length>=policy.max)throw Error('Pilot connection limit reached; operator review required');
}

function allowed(origin:string) {
 try {const url=new URL(origin);return origin===env('PLAID_PRODUCTION_ORIGIN') && url.protocol==='https:' && url.origin===origin && !url.username && !url.password;}
 catch {return false;}
}
const headers=(origin:string)=>({'Content-Type':'application/json','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'});
async function db(path:string,method='GET',body?:unknown) {
 const r=await fetch(base+'/rest/v1/'+path,{method,headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:'Bearer '+env('SUPABASE_SERVICE_ROLE_KEY'),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok) throw Error('Database operation failed or revision conflict');
 const text=await r.text();return text?JSON.parse(text):null;
}
async function plaid(path:string,body:Record<string,unknown>) {
 if(!env('PLAID_CLIENT_ID') || !env('PLAID_PRODUCTION_SECRET'))throw Error('Configure private Plaid Production credentials on the local server');
 // Balance is a synchronous bank extraction and can exceed 30s. Give only
 // this endpoint 90s, below the hosted 150s response limit. Never retry.
 const balance=path==='/accounts/balance/get';
 const signal=AbortSignal.timeout(balance?90000:25000);
 try{
  const r=await fetch('https://production.plaid.com'+path,{method:'POST',headers:{'Content-Type':'application/json','Plaid-Version':'2020-09-14'},body:JSON.stringify({client_id:env('PLAID_CLIENT_ID'),secret:env('PLAID_PRODUCTION_SECRET'),...body}),signal});
  const data=await r.json();if(!r.ok) {const e=Error('Plaid Production: '+String(data.error_code || 'REQUEST_FAILED'));Object.assign(e,{code:data.error_code});throw e;}return data;
 }catch(e){
  if(signal.aborted||e instanceof DOMException&&e.name==='TimeoutError')throw Error('Plaid Production: '+(balance?'BALANCE_TIMEOUT':'REQUEST_TIMEOUT'));
  throw e;
 }
}
async function crypt(value:string,decrypt=false) {
 const raw=Uint8Array.from(atob(env('PLAID_PRODUCTION_TOKEN_KEY')),c=>c.charCodeAt(0));
 if(raw.length!==32)throw Error('Missing 32-byte token encryption key');
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 if(decrypt){const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12)));}
 const iv=crypto.getRandomValues(new Uint8Array(12)), encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv,...encrypted));
}
// Persist only a whitelisted status, never credentials, error text or provider identifiers.
const reconnectErrors=['ITEM_LOGIN_REQUIRED','ITEM_LOCKED','RATE_LIMIT'];
const cooldownMs=48*60*60*1000;
function providerCode(e:unknown){return e instanceof Error&&'code' in e&&typeof e.code==='string'?e.code:'';}
function healthBlocked(item:any){const h=item.connection_health;return h?.needs_reconnect===true||Number(h?.retry_after)>Date.now();}
function noteHealth(item:any,code:string,fromLink=false){
 if(!reconnectErrors.includes(code))return false;
 const old=item.connection_health,now=Date.now();
 item.connection_health={code,observed_at:now,needs_reconnect:fromLink||code!=='RATE_LIMIT'||old?.needs_reconnect===true,retry_after:code==='RATE_LIMIT'?Math.max(now+cooldownMs,Number(old?.retry_after)||0):Number(old?.retry_after)||0};
 return true;
}
function pendingReconnect(document:any){const s=document.link;return s?.mode==='update'&&typeof s.item_id==='string'&&Number.isFinite(s.expires)&&s.expires>Date.now()?{item_id:s.item_id,expires:s.expires}:null;}
function sanitized(document:any){return {items:document.items.map(({token,cursor,...item}:any)=>item),merchant_rules:document.merchant_rules??[],reconnect_pending:pendingReconnect(document)};}
Deno.serve(async req=>{
 const origin=req.headers.get('origin') || '';
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
 if(origin && !allowed(origin))return reply({error:'Origin rejected'},403);
 if(req.method==='OPTIONS')return new Response(null,{headers:headers(origin)});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 if(env('PLAID_PRODUCTION_ENABLED')!=='true' || env('PLAID_ENV')!=='production' || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base))return reply({error:'Production disabled'},403);
 const redirect=env('PLAID_PRODUCTION_REDIRECT_URI');
 const returnPath=env('PLAID_PRODUCTION_RETURN_PATH');
 if(!allowed(env('PLAID_PRODUCTION_ORIGIN')) || !/^\/(?!\/)[a-zA-Z0-9_./-]*$/.test(returnPath) || returnPath.split('/').some(p=>p==='.' || p==='..') || redirect!==env('PLAID_PRODUCTION_ORIGIN')+returnPath)return reply({error:'Invalid return configuration'},403);
 let exchangedToken=null;
 try {
  const auth=req.headers.get('authorization') || '';
  if(!/^Bearer \S+$/i.test(auth))return reply({error:'Authentication required'},401);
  const ar=await fetch(base+'/auth/v1/user',{headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:auth}});
  if(!ar.ok)return reply({error:'Authentication required'},401);
  const user=await ar.json();if(!user.id)return reply({error:'Authentication required'},401);
  if(!env('PLAID_PRODUCTION_USER_ID') || user.id!==env('PLAID_PRODUCTION_USER_ID') || user.is_anonymous)return reply({error:'Production user not authorized'},403);
  const body=await req.json();
  const pilotConnect=env('PLAID_PILOT_CONNECT_ENABLED')==='true';
  const policy=pilotPolicy();
  const pilotMap=env('PLAID_PILOT_MAP_ENABLED')==='true';
  const pilotReview=env('PLAID_PILOT_REVIEW_ENABLED')==='true';
  const pilotQuick=pilotReview&&env('PLAID_PILOT_QUICK_REVIEW_ENABLED')==='true';
  // Financial import needs its own explicit capability in addition to review.
  if(body.action==='list'){
   const rows=await db('bank_production_state?user_id=eq.'+user.id);
   return reply({...sanitized(rows[0]?.document || {items:[]}),pilot_read_only:!pilotConnect,pilot_connect:pilotConnect,pilot_reconnect:true,pilot_max_items:policy.max,pilot_map:pilotMap,pilot_review:pilotReview,pilot_quick_review:pilotQuick,pilot_merchant_rules:pilotQuick,pilot_calendar_atomic:pilotQuick,pilot_payment_ledger:pilotQuick,pilot_transfer_atomic:pilotQuick,pilot_split_sync:true});
  }
  if(body.action==='review'?!pilotReview:body.action==='map'?!pilotMap:((!pilotConnect && !['reconnect','finish_reconnect','cancel_link','cancel_reconnect'].includes(body.action)) || !['link','cancel_link','cancel_reconnect','exchange','reconnect','finish_reconnect','sync','sync_balance','sync_transactions','disconnect'].includes(body.action)))return reply({error:'Pilot action disabled'},403);
  let rows=await db('bank_production_state?user_id=eq.'+user.id);
  if(!rows.length) {await db('bank_production_state?on_conflict=user_id','POST',{user_id:user.id});rows=await db('bank_production_state?user_id=eq.'+user.id);}
  const row=rows[0],doc=row.document;
  if(body.action==='cancel_link'||body.action==='cancel_reconnect') {
   if(!doc.link)throw Error('Link session unavailable');
   if(body.action==='cancel_reconnect'){
    // Explicitly cancel only the displayed session, even after a browser restart.
    if(doc.link.mode!=='update'||doc.link.item_id!==body.item_id||doc.link.expires!==body.expires)throw Error('Reconnect session changed; refresh connections');
   }else if(doc.link.session_id!==body.session_id)throw Error('Link session unavailable');
   if(!pilotConnect && doc.link.mode!=='update')return reply({error:'Pilot action disabled'},403);
   if(body.action==='cancel_link'&&doc.link.mode==='update'&&Date.now()<doc.link.expires){
    const existing=doc.items.find((i:any)=>i.id===doc.link.item_id&&i.status==='connected');
    if(existing&&typeof body.exit_code==='string')noteHealth(existing,body.exit_code,true);
   }
   delete doc.link;
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply(sanitized(doc));
  }
  if(body.action==='reconnect') {
   const item=doc.items.find((i:any)=>i.id===body.item_id&&i.status==='connected'&&policy.ids.includes(i.institution_id)&&typeof i.token==='string');
   if(!item)throw Error('Existing pilot connection unavailable');
   if(Number(item.connection_health?.retry_after)>Date.now())return reply({error:'Plaid Production: RATE_LIMIT'},400);
   if(doc.link&&Date.now()<doc.link.expires)throw Error('Link session already in progress');
   if(doc.items.some((i:any)=>['reserved','verification_required'].includes(i.status)))throw Error('Pending connection requires review');
   const access_token=await crypt(item.token,true);
   let link;
   try{link=await plaid('/link/token/create',{user:{client_user_id:user.id},client_name:'Money Smart Buckets',access_token,country_codes:['US'],language:'es',redirect_uri:redirect});}
   catch(e){if(noteHealth(item,providerCode(e),true))await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});throw e;}
   const session_id=crypto.randomUUID();
   doc.link={session_id,item_id:item.id,mode:'update',expires:Date.now()+25*60*1000};
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply({link_token:link.link_token,session_id,item_id:item.id,update_mode:true,redirect_uri:redirect,reconnect_expires:doc.link.expires});
  }
  if(body.action==='link') {
   assertPilotCapacity(doc,policy);
   if(doc.link && Date.now()<doc.link.expires)throw Error('Link session already in progress');
   await crypt('configuration-check');
   const creditInstitution=doc.items.length>=2?policy.ids[doc.items.length]:null;
   const creditOnly=!!creditInstitution&&policy.creditIds.includes(creditInstitution);
   const link=await plaid('/link/token/create',{user:{client_user_id:user.id},client_name:'Money Smart Buckets',products:['transactions'],country_codes:['US'],language:'es',redirect_uri:redirect,...(creditOnly?{account_filters:{credit:{account_subtypes:['credit card','paypal']}}}:{})});
   const session_id=crypto.randomUUID();doc.link={session_id,expires:Date.now()+25*60*1000,...(creditOnly?{credit_only:true,credit_institution_id:creditInstitution}:{})};
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply({link_token:link.link_token,session_id,redirect_uri:redirect});
  }
  let financial=null,financialRevision=null;
  if(body.action==='review'&&body.kind==='transfer_pair'){
   if(!pilotQuick)return reply({error:'Atomic transfer review disabled'},403);
   if(!body.expected||typeof body.expected!=='object')throw Error('Approved transfer preview required');
   const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
   if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before review');
   const today=new Date(Date.now()-4*3600000).toISOString().slice(0,10);
   validateQuickMoney(moneyRow.data);
   const result=bankTransferPlan(doc,moneyRow.data,body,today,()=>crypto.randomUUID());
   validateQuickMoney(result.money);
   doc.items=result.doc.items;financial=result.money;financialRevision=moneyRow.updated_at;
  } else if(body.action==='review'&&body.kind==='calendar_payment'){
   if(!pilotQuick)return reply({error:'Atomic calendar review disabled'},403);
   if(!body.expected||typeof body.expected!=='object')throw Error('Approved calendar preview required');
   const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
   if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before review');
   const today=new Date(Date.now()-4*3600000).toISOString().slice(0,10);
   validateQuickMoney(moneyRow.data);
   const result=bankCalendarPlan(doc,moneyRow.data,body,today,()=>crypto.randomUUID(),quickCalendarProposal);
   validateQuickMoney(result.money);
   doc.items=result.doc.items;financial=result.money;financialRevision=moneyRow.updated_at;
  } else if(body.action==='review'&&body.kind==='merchant_rule'){
   if(!pilotQuick)return reply({error:'Merchant rule review disabled'},403);
   const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
   if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before editing rules');
   const today=new Date(Date.now()-4*3600000).toISOString().slice(0,10);
   validateQuickMoney(moneyRow.data);
   doc.merchant_rules=updateBankMerchantRule(doc,moneyRow.data,body,today);
  } else if(body.action==='review'&&body.kind==='quick_batch'){
   if(!pilotQuick)return reply({error:'Quick review disabled'},403);
   if(!Array.isArray(body.selections)||body.selections.some((s:any)=>!s?.expected))throw Error('Approved preview required');
   const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
   if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before review');
   const today=new Date(Date.now()-4*3600000).toISOString().slice(0,10); // Authorized Puerto Rico pilot.
   validateQuickMoney(moneyRow.data);
   const result=bankQuickPlan(doc,moneyRow.data,body.selections,today,()=>crypto.randomUUID(),quickAdaptiveEntry);
   validateQuickMoney(result.money);
   doc.items=result.doc.items;financial=result.money;financialRevision=moneyRow.updated_at;
  } else if(body.action==='finish_reconnect') {
   const session=doc.link;
   if(!session||session.mode!=='update'||session.session_id!==body.session_id||session.item_id!==body.item_id||Date.now()>session.expires)throw Error('Reconnect session expired or invalid');
   const item=doc.items.find((i:any)=>i.id===session.item_id&&i.status==='connected'&&typeof i.token==='string');
   if(!item)throw Error('Original bank connection unavailable');
   const verified=await plaid('/item/get',{access_token:await crypt(item.token,true)});
   if(verified.item?.item_id!==item.id||verified.item?.institution_id!==item.institution_id)throw Error('Original bank connection mismatch');
   if(verified.item.error)throw Error('Bank connection still requires attention');
   // Auth restored; keep previous observations visibly stale until refreshed.
   if(item.connection_health)item.connection_health={code:'REFRESH_REQUIRED',observed_at:Date.now(),needs_reconnect:false,retry_after:0};
   delete doc.link;
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply(sanitized(doc));
  } else if(body.action==='exchange') {
   if(typeof body.public_token!=='string' || !body.public_token.startsWith('public-production-'))throw Error('Production public token required');
   if(!doc.link || body.session_id!==doc.link.session_id || Date.now()>doc.link.expires)throw Error('Link expired or consumed');
   if(doc.link.mode==='update')throw Error('Update mode cannot exchange a public token');
   const institution=body.institution_id;
   const creditOnly=doc.link.credit_only===true;
   const expectedCredit=doc.items.length>=2?policy.ids[doc.items.length]:null;
   if(!policy.ids.includes(institution)||(creditOnly?institution!==expectedCredit:policy.creditIds.includes(institution)))throw Error('Institution not authorized in this pilot');
   if(creditOnly!== (!!expectedCredit&&policy.creditIds.includes(expectedCredit))||(doc.link.credit_institution_id&&doc.link.credit_institution_id!==expectedCredit))throw Error('Connection policy changed; open Link again');
   assertPilotCapacity(doc,policy);
   if(doc.items.some((i:any)=>i.institution_id===institution))throw Error('Institution already connected or previously reserved');
   doc.items.push({id:'reservation-'+body.session_id,institution_id:institution,status:'reserved',accounts:[],transactions:[]});delete doc.link;
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});row.revision++;

   await crypt('configuration-check');
   const exchanged=await plaid('/item/public_token/exchange',{public_token:body.public_token});
   exchangedToken=exchanged.access_token;
   // Keep a recoverable encrypted token if verification or provider cleanup fails.
   const reservation=doc.items.find((i:any)=>i.id==='reservation-'+body.session_id);
   reservation.token=await crypt(exchangedToken);reservation.status='verification_required';
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});row.revision++;
   const verified=await plaid('/item/get',{access_token:exchangedToken});
   if(verified.item.institution_id!==institution)throw Error('Institution mismatch');
   if(creditOnly){const accountResult=await plaid('/accounts/get',{access_token:exchanged.access_token});const accounts=accountResult.accounts;if(!Array.isArray(accounts)||!accounts.length||accounts.some((a:any)=>a.type!=='credit'||!['credit card','paypal'].includes(a.subtype)||typeof a.account_id!=='string'))throw Error('Select only the authorized credit card');}
   const info=await plaid('/institutions/get_by_id',{institution_id:institution,country_codes:['US']});
   doc.items=doc.items.filter((i:any)=>i.id!=='reservation-'+body.session_id);
   if(!doc.items.some((i:any)=>i.id===exchanged.item_id))doc.items.push({id:exchanged.item_id,institution_id:institution,institution_name:info.institution.name,token:await crypt(exchanged.access_token),accounts:[],transactions:[],status:'connected',synced_at:null,...(creditOnly?{credit_only:true}:{})});
  } else {
   const item=doc.items.find((i:any)=>i.id===body.item_id);
   if(!item) return reply({error:'Connection not found'},404);
   // A saved encrypted token must remain revocable after partial exchange failure.
   if(item.status!=='connected' && !(body.action==='disconnect' && item.token))throw Error('Institution disconnected; private operator review required');
   if(['sync','sync_balance','sync_transactions'].includes(body.action)) {
    if(pendingReconnect(doc)?.item_id===item.id)return reply({error:'Link session already in progress'},400);
    if(healthBlocked(item))return reply({error:'Plaid Production: '+(Number(item.connection_health?.retry_after)>Date.now()?'RATE_LIMIT':item.connection_health?.code==='ITEM_LOCKED'?'ITEM_LOCKED':'ITEM_LOGIN_REQUIRED')},400);
    const before=structuredClone(item);
    try{
    const access_token=await crypt(item.token,true);
    // Legacy timestamps are copied once before either independent refresh.
    // A transaction-only refresh must never make cached bank balances appear fresh.
    if(!Object.hasOwn(item,'balance_synced_at'))item.balance_synced_at=item.synced_at??null;
    if(!Object.hasOwn(item,'transactions_synced_at'))item.transactions_synced_at=item.synced_at??null;
    if(body.action!=='sync_transactions'){
     const balances=await plaid('/accounts/balance/get',{access_token});
     if(!Array.isArray(balances.accounts)||balances.accounts.some((a:any)=>typeof a.account_id!=='string'||!a.balances))throw Error('Incomplete bank balance response');
     if(item.credit_only&&(balances.accounts.length===0||balances.accounts.some((a:any)=>a.type!=='credit'||!['credit card','paypal'].includes(a.subtype))))throw Error('Credit account selection changed; private review required');
     item.accounts=balances.accounts.map((a:any)=>{const old=item.accounts.find((x:any)=>x.account_id===a.account_id);return {account_id:a.account_id,name:a.name,mask:a.mask,type:a.type,subtype:a.subtype,balances:a.balances,bucket:old?.bucket ?? null,bucketName:old?.bucketName ?? null};});
     item.balance_synced_at=new Date().toISOString();
    }
    if(body.action!=='sync_balance'){
     const result=await collectSync(plaid,access_token,item.cursor);
     if(item.credit_only&&result.events.some((e:any)=>e.kind==='upsert'&&!item.accounts.some((a:any)=>a.type==='credit'&&a.account_id===e.t.account_id)))throw Error('Credit transaction account mismatch; update credit balances first');
     applySync(item,result);item.transactions_synced_at=new Date().toISOString();
    }
    // Keep the combined timestamp compatible with older clients, but never
    // advance it for a transaction-only call.
    if(body.action!=='sync_transactions')item.synced_at=item.balance_synced_at;
    if(item.connection_health&&Date.parse(item.balance_synced_at)>=item.connection_health.observed_at&&Date.parse(item.transactions_synced_at)>=item.connection_health.observed_at)delete item.connection_health;
    }catch(e){
     // Fail atomically: restore the complete previous cache, adding only health metadata.
     if(noteHealth(before,providerCode(e))){
      doc.items[doc.items.indexOf(item)]=before;
      await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
     }
     throw e;
    }
   } else if(body.action==='map' || body.action==='review') {
    const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
    if(!moneyRow)throw Error('Create a bucket first');
    if(body.action==='map'){
     const a=item.accounts.find((a:any)=>a.account_id===body.account_id),i=body.bucket;
     if(!a || (i!==null && (!Number.isInteger(i) || i<0 || i>=moneyRow.data.accounts.length || moneyRow.data.removedAccounts?.includes(i))))throw Error('Invalid bucket');
     if(typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before linking');
     if(i!==null&&(a.type!=='depository'||a.balances?.iso_currency_code!=='USD'))throw Error('Only USD deposit accounts can be linked');
     const newName=i===null?null:moneyRow.data.accounts[i];
     if(body.bucket_name!==newName)throw Error('Bucket name changed; reload before linking');
     if(i!==null&&doc.items.some((other:any)=>other.status==='connected'&&other.accounts.some((candidate:any)=>!(other.id===item.id&&candidate.account_id===a.account_id)&&candidate.bucket===i)))throw Error('Bucket already linked to another account');
     if(a.bucket!==i||a.bucketName!==newName)for(const t of item.transactions)if(t.account_id===a.account_id&&t.reconciliation)t.decision='changed';
     a.bucket=i;a.bucketName=newName;
    }else {
     if(body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before review');
     if(body.kind==='link_existing'){
      linkBankExisting(doc,item,body,moneyRow.data,()=>crypto.randomUUID());
      financial=moneyRow.data;financialRevision=moneyRow.updated_at;
     }else{
     if(!['ignore','reopen'].includes(body.kind))throw Error('Direct financial import is disabled; use the financial forms');
     review(item,body,moneyRow.data);
     }
    }
   } else if(body.action==='disconnect') {
    try {await plaid('/item/remove',{access_token:await crypt(item.token,true)});}
    catch(e){if(!(e instanceof Error) || !('code' in e) || !['INVALID_ACCESS_TOKEN','ITEM_NOT_FOUND'].includes(String(e.code)))throw e;}
    item.status='disconnected';item.token=null;item.cursor=null;
   } else throw Error('Unknown action');
  }
  try {await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc,p_money:financial,p_money_revision:financialRevision});}
  catch(e){
   // Do not leave a newly exchanged Item active after a failed local commit.
   // Outer catch cleans up the new Item.
   throw e;
  }
  return reply({...sanitized(doc),money_changed:financial!==null});
 }catch(e){if(exchangedToken){try{await plaid('/item/remove',{access_token:exchangedToken});}catch{return reply({error:'Provider cleanup requires private operator review'},503);}}return reply({error:e instanceof Error?e.message:'Request failed'},400);}
});
