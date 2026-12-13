'use strict';
const assert=require('node:assert/strict');
const endpoint='https://qkasvabnygwlfqagafqd.supabase.co/functions/v1/plaid-production';
const origin='https://mara-money-test.pages.dev';
async function check(name,headers,expected,message,action='list'){
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,expected,name);
 const data=await r.json();
 assert.equal(data.error,message,name);
 console.log('PASS: '+name);
}
(async()=>{
 await check('Anonymous request rejected',{Origin:origin},401,'Authentication required');
 await check('Invalid bearer rejected',{Origin:origin,Authorization:'Bearer invalid-fixture'},401,'Authentication required');
 await check('Foreign origin rejected',{Origin:'https://untrusted.example.invalid'},403,'Origin rejected');
 await check('Anonymous link rejected',{Origin:origin},401,'Authentication required','link');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
