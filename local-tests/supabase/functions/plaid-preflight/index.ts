// Read-only, temporary operator preflight. Does not create Link tokens, Items or database rows.
const origin='https://mara-money-test.pages.dev';
const base='https://qkasvabnygwlfqagafqd.supabase.co';
const env=(key)=>Deno.env.get(key)||'';
Deno.serve(async req=>{
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
 if(req.headers.get('origin')!==origin)return reply({error:'Origin rejected'},403);
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer \S+$/i.test(auth))return reply({error:'Authentication required'},401);
 try{
  if(env('SUPABASE_URL')!==base)return reply({error:'Wrong project'},503);
  const ar=await fetch(base+'/auth/v1/user',{headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:auth},signal:AbortSignal.timeout(10000)});
  if(!ar.ok)return reply({error:'Authentication required'},401);
  const user=await ar.json();
  if(!user.id||user.is_anonymous||!env('PLAID_PRODUCTION_USER_ID')||user.id!==env('PLAID_PRODUCTION_USER_ID'))return reply({error:'User not authorized'},403);
  if(env('PLAID_PRODUCTION_ENABLED')!=='false'||env('PLAID_ENV')!=='production'||env('PLAID_PRODUCTION_ORIGIN')!==origin||env('PLAID_PRODUCTION_RETURN_PATH')!=='/'||env('PLAID_PRODUCTION_REDIRECT_URI')!==origin+'/')return reply({error:'Check disabled flag and return configuration'},409);
  if(!env('PLAID_CLIENT_ID')||!env('PLAID_PRODUCTION_SECRET'))return reply({error:'Missing Plaid credentials'},409);
  let raw;
  try{raw=Uint8Array.from(atob(env('PLAID_PRODUCTION_TOKEN_KEY')),c=>c.charCodeAt(0));if(raw.length!==32)throw Error('length');await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);}catch{return reply({error:'Invalid encryption key'},409);}
  const institutions=[];
  for(const query of ['FirstBank','Banco Popular']){
   const r=await fetch('https://production.plaid.com/institutions/search',{method:'POST',headers:{'Content-Type':'application/json','Plaid-Version':'2020-09-14'},body:JSON.stringify({client_id:env('PLAID_CLIENT_ID'),secret:env('PLAID_PRODUCTION_SECRET'),query,products:null,country_codes:['US'],options:{include_optional_metadata:true}}),signal:AbortSignal.timeout(15000)});
   const data=await r.json();
   if(!r.ok){const code=typeof data.error_code==='string'&&/^[A-Z0-9_]{1,80}$/.test(data.error_code)?data.error_code:'REQUEST_FAILED';return reply({error:'Plaid credential or directory check failed',code},502);}
   if(!Array.isArray(data.institutions))return reply({error:'Unexpected directory response'},502);
   institutions.push({query,results:data.institutions.map(i=>({name:i.name,institution_id:i.institution_id,website:i.url||null,transactions:i.products?.includes('transactions')===true,balance:i.products?.includes('balance')===true,oauth:i.oauth===true}))});
  }
  return reply({authorized:true,credentials_valid:true,encryption_key_valid:true,local_return_configuration_valid:true,banking_disabled:true,institutions});
 }catch{return reply({error:'Preflight unavailable'},503);}
});
