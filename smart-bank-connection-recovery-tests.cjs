'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('const bankRecoveryCodes='),end=html.indexOf('// View-only comparison.',start);
assert.ok(start>=0&&end>start);
const {refreshConnectedBanks,bankSyncPaused,bankConnectionLabel}=new Function(html.slice(start,end)+';return {refreshConnectedBanks,bankSyncPaused,bankConnectionLabel}')();
const now=Date.now(),bank=(id,health)=>({id,status:'connected',institution_name:id,balance_synced_at:new Date(now).toISOString(),transactions_synced_at:new Date(now).toISOString(),...(health?{connection_health:health}:{})});
const paused=bank('blocked',{code:'RATE_LIMIT',needs_reconnect:true,retry_after:now+10000}),healthy=bank('healthy');
async function run(){
 let calls=[],doc={pilot_split_sync:true,items:[paused,healthy]};
 const result=await refreshConnectedBanks({request:async b=>{calls.push(b);return doc;},canSync:()=>true,isCurrent:()=>true,onData:()=>{}});
 assert.equal(result.updated,1);assert.equal(result.failed,1);
 assert.ok(!calls.some(b=>b.item_id==='blocked'));
 assert.equal(calls.filter(b=>b.item_id==='healthy').length,2);
 assert.equal(bankConnectionLabel(paused),'En pausa por seguridad');
 assert.ok(bankSyncPaused(paused,now+20000),'Expired cooldown still requires reauthentication');
 calls=[];doc={pilot_split_sync:true,items:[bank('blocked'),healthy]};
 const failed=await refreshConnectedBanks({request:async b=>{calls.push(b);if(b.item_id==='blocked')throw Object.assign(Error('fixture'),{bankSyncReason:'Plaid: ITEM_LOGIN_REQUIRED'});return doc;},canSync:()=>true,isCurrent:()=>true,onData:()=>{}});
 assert.equal(failed.updated,1);assert.equal(calls.filter(b=>b.item_id==='blocked').length,1,'Never call second endpoint after authentication failure');
 assert.equal(calls.filter(b=>b.item_id==='healthy').length,2);
 calls=[];doc={...doc,reconnect_pending:{item_id:'blocked',expires:now+60000}};
 await refreshConnectedBanks({request:async b=>{calls.push(b);return doc;},canSync:()=>true,isCurrent:()=>true,onData:()=>{}});
 assert.ok(!calls.some(b=>b.item_id==='blocked'),'Pending reconnection blocks only that bank');
 console.log('PASS: per-institution recovery, stale status, no repeated calls, independent sync');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
