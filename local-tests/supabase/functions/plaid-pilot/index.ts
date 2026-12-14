import {collectSync,applySync,review} from '../_shared/plaid-core.mjs';
import {linkBankExisting,bankCategoryContext,classifyBankCategory,confirmBankTransfer,bankTransactionDue,confirmBankPayment,bankPilotToday} from '../_shared/bank-reconciliation.mjs';
const env=(name:string)=>Deno.env.get(name) || '';
const base=env('SUPABASE_URL');
// Second institution is disabled until an operator verifies its exact Plaid ID and Trial capacity.
const firstBankId='ins_123154';
function pilotPolicy(){
 const popular=env('PLAID_PILOT_POPULAR_INSTITUTION_ID');
 const second=env('PLAID_PILOT_MAX_ITEMS')==='2'&&/^ins_[a-zA-Z0-9]+$/.test(popular)&&popular!==firstBankId;
 return {ids:second?[firstBankId,popular]:[firstBankId],max:second?2:1};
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
 const r=await fetch('https://production.plaid.com'+path,{method:'POST',headers:{'Content-Type':'application/json','Plaid-Version':'2020-09-14'},body:JSON.stringify({client_id:env('PLAID_CLIENT_ID'),secret:env('PLAID_PRODUCTION_SECRET'),...body}),signal:AbortSignal.timeout(25000)});
 const data=await r.json();if(!r.ok) {const e=Error('Plaid Production: '+String(data.error_code || 'REQUEST_FAILED'));Object.assign(e,{code:data.error_code});throw e;}return data;
}
async function crypt(value:string,decrypt=false) {
 const raw=Uint8Array.from(atob(env('PLAID_PRODUCTION_TOKEN_KEY')),c=>c.charCodeAt(0));
 if(raw.length!==32)throw Error('Missing 32-byte token encryption key');
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 if(decrypt){const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12)));}
 const iv=crypto.getRandomValues(new Uint8Array(12)), encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv,...encrypted));
}
function sanitized(document:any){return {items:document.items.map(({token,cursor,...item}:any)=>item),category_labels:Array.isArray(document.category_labels)?document.category_labels:[],category_rules:Array.isArray(document.category_rules)?document.category_rules:[]};}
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
  const pilotCategory=env('PLAID_PILOT_CATEGORY_ENABLED')==='true';
  const pilotTransfer=env('PLAID_PILOT_TRANSFER_MATCH_ENABLED')==='true';
  const pilotPayment=env('PLAID_PILOT_PAYMENT_MATCH_ENABLED')==='true';
  const pilotAuto=env('PLAID_PILOT_AUTO_TRANSACTIONS_ENABLED')==='true'&&pilotConnect;
  // Financial reconciliation requires its own opt-in capability and both document revisions.
  if(body.action==='list'){
   const rows=await db('bank_production_state?user_id=eq.'+user.id);
   return reply({...sanitized(rows[0]?.document || {items:[]}),pilot_read_only:!pilotConnect,pilot_connect:pilotConnect,pilot_max_items:policy.max,pilot_map:pilotMap,pilot_category:pilotCategory,pilot_transfer:pilotTransfer,pilot_payment:pilotPayment,pilot_auto_transactions:pilotAuto,bank_revision:rows[0]?.revision??null});
  }
  if(body.action==='confirm_payment'?!pilotPayment:body.action==='sync_transactions'?!pilotAuto:body.action==='confirm_transfer'?!pilotTransfer:body.action==='classify'?!pilotCategory:body.action==='map'?!pilotMap:(!pilotConnect || !['link','cancel_link','exchange','sync','disconnect'].includes(body.action)))return reply({error:'Pilot action disabled'},403);
  let rows=await db('bank_production_state?user_id=eq.'+user.id);
  if(!rows.length&&['classify','confirm_transfer','confirm_payment','sync_transactions'].includes(body.action))return reply({error:'Connection not found'},404);
  if(!rows.length) {await db('bank_production_state?on_conflict=user_id','POST',{user_id:user.id});rows=await db('bank_production_state?user_id=eq.'+user.id);}
  const row=rows[0];let doc=row.document;
  if(body.action==='cancel_link') {
   if(!doc.link || doc.link.session_id!==body.session_id)throw Error('Link session unavailable');
   delete doc.link;
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply(sanitized(doc));
  }
  if(body.action==='link') {
   assertPilotCapacity(doc,policy);
   if(doc.link && Date.now()<doc.link.expires)throw Error('Link session already in progress');
   await crypt('configuration-check');
   const link=await plaid('/link/token/create',{user:{client_user_id:user.id},client_name:'Money Smart Buckets',products:['transactions'],country_codes:['US'],language:'es',redirect_uri:redirect});
   const session_id=crypto.randomUUID();doc.link={session_id,expires:Date.now()+25*60*1000};
   await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});
   return reply({link_token:link.link_token,session_id,redirect_uri:redirect});
  }
  let financial=null,financialRevision=null;
  if(body.action==='exchange') {
   if(typeof body.public_token!=='string' || !body.public_token.startsWith('public-production-'))throw Error('Production public token required');
   if(!doc.link || body.session_id!==doc.link.session_id || Date.now()>doc.link.expires)throw Error('Link expired or consumed');
   const institution=body.institution_id;
   if(!policy.ids.includes(institution))throw Error('Institution not authorized in this pilot');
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
   const info=await plaid('/institutions/get_by_id',{institution_id:institution,country_codes:['US']});
   doc.items=doc.items.filter((i:any)=>i.id!=='reservation-'+body.session_id);
   if(!doc.items.some((i:any)=>i.id===exchanged.item_id))doc.items.push({id:exchanged.item_id,institution_id:institution,institution_name:info.institution.name,token:await crypt(exchanged.access_token),accounts:[],transactions:[],status:'connected',synced_at:null});
  } else {
   const item=doc.items.find((i:any)=>i.id===body.item_id);
   if(!item) return reply({error:'Connection not found'},404);
   // A saved encrypted token must remain revocable after partial exchange failure.
   if(item.status!=='connected' && !(body.action==='disconnect' && item.token))throw Error('Institution disconnected; private operator review required');
   if(body.action==='sync') {
    const access_token=await crypt(item.token,true);
    const balances=await plaid('/accounts/balance/get',{access_token});
    const result=await collectSync(plaid,access_token,item.cursor);
    item.accounts=balances.accounts.map((a:any)=>{const old=item.accounts.find((x:any)=>x.account_id===a.account_id);return {account_id:a.account_id,name:a.name,mask:a.mask,type:a.type,subtype:a.subtype,balances:a.balances,bucket:old?.bucket ?? null,bucketName:old?.bucketName ?? null};});
    applySync(item,result);item.synced_at=new Date().toISOString();item.transactions_synced_at=item.synced_at;
   } else if(body.action==='sync_transactions') {
    if(body.consent!=='foreground-v1')return reply({error:'Foreground transaction consent required'},400);
    if(!bankTransactionDue(item))return reply({...sanitized(doc),money_changed:false,bank_revision:row.revision,pilot_auto_transactions:pilotAuto,transaction_sync_skipped:true});
    // Reserve this hour before contacting Plaid. Concurrent tabs and failures cannot create repeated paid calls.
    item.transactions_attempt_at=new Date().toISOString();
    await db('rpc/commit_bank_production','POST',{p_user:user.id,p_revision:row.revision,p_document:doc});row.revision++;
    const access_token=await crypt(item.token,true);
    const result=await collectSync(plaid,access_token,item.cursor);
    applySync(item,result);item.transactions_synced_at=new Date().toISOString();
    // Do not update item.synced_at or live balances using transaction data.
   } else if(body.action==='confirm_payment') {
    if(body.bank_revision!==row.revision)throw Error('Reload banking data before confirming payment');
    const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
    if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before confirming payment');
    const result=await confirmBankPayment(doc,moneyRow.data,body,bankPilotToday());
    doc=result.doc;financial=result.money;financialRevision=moneyRow.updated_at;
   } else if(body.action==='confirm_transfer') {
    if(body.bank_revision!==row.revision)throw Error('Reload banking data before matching');
    const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
    if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before matching');
    const result=confirmBankTransfer(doc,moneyRow.data,body,bankPilotToday(),()=>crypto.randomUUID());
    doc=result.doc;financial=result.money;financialRevision=moneyRow.updated_at;
   } else if(body.action==='classify') {
    if(body.bank_revision!==row.revision)throw Error('Reload banking data before classifying');
    const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
    if(!moneyRow||typeof body.money_revision!=='string'||body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before classifying');
    const tx=item.transactions.find((t:any)=>t.transaction_id===body.transaction_id);
    classifyBankCategory(doc,bankCategoryContext(item,tx,moneyRow.data),body);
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
  return reply({...sanitized(doc),money_changed:financial!==null,bank_revision:row.revision+1,pilot_category:pilotCategory,pilot_transfer:pilotTransfer,pilot_payment:pilotPayment,pilot_auto_transactions:pilotAuto});
 }catch(e){if(exchangedToken){try{await plaid('/item/remove',{access_token:exchangedToken});}catch{return reply({error:'Provider cleanup requires private operator review'},503);}}return reply({error:e instanceof Error?e.message:'Request failed'},400);}
});
