import {collectSync,applySync,review} from '../_shared/plaid-core.mjs';
import {linkBankExisting} from '../_shared/bank-reconciliation.mjs';
const env=(name:string)=>Deno.env.get(name) || '';
const base=env('SUPABASE_URL');
const allowed=(origin:string)=>/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
const headers=(origin:string)=>({'Content-Type':'application/json','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'});
async function db(path:string,method='GET',body?:unknown) {
 const r=await fetch(base+'/rest/v1/'+path,{method,headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:'Bearer '+env('SUPABASE_SERVICE_ROLE_KEY'),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok) throw Error('Database operation failed or revision conflict');
 const text=await r.text();return text?JSON.parse(text):null;
}
async function plaid(path:string,body:Record<string,unknown>) {
 if(!env('PLAID_CLIENT_ID') || !env('PLAID_SANDBOX_SECRET'))throw Error('Configure private Plaid Sandbox credentials on the local server');
 const r=await fetch('https://sandbox.plaid.com'+path,{method:'POST',headers:{'Content-Type':'application/json','Plaid-Version':'2020-09-14'},body:JSON.stringify({client_id:env('PLAID_CLIENT_ID'),secret:env('PLAID_SANDBOX_SECRET'),...body}),signal:AbortSignal.timeout(25000)});
 const data=await r.json();if(!r.ok) {const e=Error('Plaid Sandbox: '+String(data.error_code || 'REQUEST_FAILED'));Object.assign(e,{code:data.error_code});throw e;}return data;
}
async function crypt(value:string,decrypt=false) {
 const raw=Uint8Array.from(atob(env('PLAID_TOKEN_KEY')),c=>c.charCodeAt(0));
 if(raw.length!==32)throw Error('Missing 32-byte token encryption key');
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 if(decrypt){const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12)));}
 const iv=crypto.getRandomValues(new Uint8Array(12)), encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv,...encrypted));
}
function sanitized(document:any){return {items:document.items.map(({token,cursor,...item}:any)=>item)};}
Deno.serve(async req=>{
 const origin=req.headers.get('origin') || '';
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
 if(origin && !allowed(origin))return reply({error:'Local origins only'},403);
 if(req.method==='OPTIONS')return new Response(null,{headers:headers(origin)});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 // Fail closed even if this function is accidentally deployed.
 if(env('PLAID_ENV')!=='sandbox' || env('PLAID_LOCAL_ONLY')!=='true' || !/^http:\/\/(kong|127\.0\.0\.1|localhost)(:\d+)?$/.test(base))return reply({error:'Local Sandbox only'},403);
 try {
  const auth=req.headers.get('authorization') || '';
  const ar=await fetch(base+'/auth/v1/user',{headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:auth}});
  if(!ar.ok)return reply({error:'Authentication required'},401);
  const user=await ar.json();if(!user.id)return reply({error:'Authentication required'},401);
  const body=await req.json();
  let rows=await db('bank_sandbox_state?user_id=eq.'+user.id);
  if(!rows.length) {await db('bank_sandbox_state?on_conflict=user_id','POST',{user_id:user.id});rows=await db('bank_sandbox_state?user_id=eq.'+user.id);}
  const row=rows[0],doc=row.document;
  if(body.action==='list')return reply(sanitized(doc));
  if(body.action==='link')return reply({link_token:(await plaid('/link/token/create',{user:{client_user_id:user.id},client_name:'Money Smart Buckets Sandbox',products:['transactions'],country_codes:['US'],language:'es'})).link_token});
  let financial=null,financialRevision=null,exchangedToken=null;
  if(body.action==='exchange') {
   if(typeof body.public_token!=='string' || !body.public_token.startsWith('public-sandbox-'))throw Error('Sandbox public token required');
   await crypt('configuration-check');
   const exchanged=await plaid('/item/public_token/exchange',{public_token:body.public_token});
   exchangedToken=exchanged.access_token;
   if(!doc.items.some((i:any)=>i.id===exchanged.item_id))doc.items.push({id:exchanged.item_id,token:await crypt(exchanged.access_token),accounts:[],transactions:[],status:'connected',synced_at:null});
  } else {
   const item=doc.items.find((i:any)=>i.id===body.item_id);
   if(!item) return reply({error:'Connection not found'},404);
   if(item.status!=='connected')throw Error('Institution disconnected');
   if(body.action==='sync') {
    const access_token=await crypt(item.token,true);
    const balances=await plaid('/accounts/balance/get',{access_token});
    const result=await collectSync(plaid,access_token,item.cursor);
    item.accounts=balances.accounts.map((a:any)=>{const old=item.accounts.find((x:any)=>x.account_id===a.account_id);return {account_id:a.account_id,name:a.name,mask:a.mask,type:a.type,subtype:a.subtype,balances:a.balances,bucket:old?.bucket ?? null,bucketName:old?.bucketName ?? null};});
    applySync(item,result);item.synced_at=new Date().toISOString();
   } else if(body.action==='map' || body.action==='review') {
    const moneyRow=(await db('mara_money_data?user_id=eq.'+user.id))[0];
    if(!moneyRow)throw Error('Create a bucket first');
    if(body.action==='map'){
     const a=item.accounts.find((a:any)=>a.account_id===body.account_id),i=body.bucket;
     if(!a || (i!==null && (!Number.isInteger(i) || i<0 || i>=moneyRow.data.accounts.length || moneyRow.data.removedAccounts?.includes(i))))throw Error('Invalid bucket');
     const newName=i===null?null:moneyRow.data.accounts[i];
     if(a.bucket!==i||a.bucketName!==newName)for(const t of item.transactions)if(t.account_id===a.account_id&&t.reconciliation)t.decision='changed';
     a.bucket=i;a.bucketName=newName;
    }else {
     if(body.money_revision!==moneyRow.updated_at)throw Error('Reload financial data before review');
     if(body.kind==='link_existing'){
      linkBankExisting(doc,item,body,moneyRow.data,()=>crypto.randomUUID());
      financial=moneyRow.data;financialRevision=moneyRow.updated_at;
     }else{
     if(review(item,body,moneyRow.data)){financial=moneyRow.data;financialRevision=moneyRow.updated_at;}
     }
    }
   } else if(body.action==='disconnect') {
    try {await plaid('/item/remove',{access_token:await crypt(item.token,true)});}
    catch(e){if(!(e instanceof Error) || !('code' in e) || !['INVALID_ACCESS_TOKEN','ITEM_NOT_FOUND'].includes(String(e.code)))throw e;}
    item.status='disconnected';item.token=null;item.cursor=null;
   } else throw Error('Unknown action');
  }
  try {await db('rpc/commit_bank_sandbox','POST',{p_user:user.id,p_revision:row.revision,p_document:doc,p_money:financial,p_money_revision:financialRevision});}
  catch(e){
   // Do not leave a newly exchanged Item active after a failed local commit.
   if(exchangedToken)await plaid('/item/remove',{access_token:exchangedToken});
   throw e;
  }
  return reply({...sanitized(doc),money_changed:financial!==null});
 }catch(e){return reply({error:e instanceof Error?e.message:'Request failed'},400);}
});
