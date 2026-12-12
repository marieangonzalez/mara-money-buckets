import assert from 'node:assert/strict';
import {collectSync,applySync,review} from './supabase/functions/plaid-sandbox/core.mjs';
let checks=0;
const t={transaction_id:'t1',account_id:'a',date:'2026-12-09',amount:12.50,iso_currency_code:'USD',name:'Ficticio',pending:false};
let calls=[];
const result=await collectSync(async(_,b)=>{calls.push(b.cursor);return {added:b.cursor?[]:[t],modified:[],removed:[],has_more:!b.cursor,next_cursor:b.cursor?'end':'page2'};},'fake','');
assert.deepEqual(calls,[undefined,'page2']);assert.equal(result.cursor,'end');checks++;
let attempt=0;
const restart=await collectSync(async(_,b)=>{attempt++;if(attempt===2)throw Object.assign(Error(),{code:'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'});return {added:[{...t,transaction_id:String(attempt)}],modified:[],removed:[],has_more:attempt===1,next_cursor:'c'+attempt};},'fake','start');
assert.equal(restart.events.length,1);assert.equal(restart.events[0].t.transaction_id,'3');checks++;
await assert.rejects(()=>collectSync(async()=>{throw Object.assign(Error(),{code:'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'});},'fake',''));checks++;
await assert.rejects(()=>collectSync(async()=>({added:[],modified:[],removed:[],has_more:true,next_cursor:'same'}),'fake','same'));checks++;
const item={accounts:[{account_id:'a',bucket:0,bucketName:'A'}],transactions:[]};
applySync(item,result);applySync(item,result);assert.equal(item.transactions.length,1);checks++;
const money=()=>({accounts:['A','B'],entries:[],expenses:[],manualTransfers:[]});
const m=money();assert.equal(review(item,{transaction_id:'t1',kind:'expense'},m),true);assert.equal(m.expenses.length,1);checks++;
assert.throws(()=>review(item,{transaction_id:'t1',kind:'expense'},m));checks++;
applySync(item,{cursor:'new',events:[{kind:'upsert',t:{...t,amount:15}}]});assert.equal(item.transactions[0].decision,'changed');assert.equal(m.expenses[0].amount,1250);assert.throws(()=>review(item,{transaction_id:'t1',kind:'expense'},m));checks++;
applySync(item,{cursor:'removed',events:[{kind:'remove',t:{transaction_id:'t1'}}]});assert.equal(item.transactions[0].removed,true);assert.equal(m.expenses.length,1);checks++;
const fresh=(transaction=t)=>({accounts:item.accounts,transactions:[{...transaction}]});
const duplicate=money();duplicate.expenses.push({day:t.date,amount:1250,account:0});assert.throws(()=>review(fresh(),{transaction_id:'t1',kind:'expense'},duplicate),/duplicate/);checks++;
const deposit=fresh({...t,amount:-12.50}),dep=money();assert.throws(()=>review(deposit,{transaction_id:'t1',kind:''},dep));assert.equal(dep.entries.length,0);review(deposit,{transaction_id:'t1',kind:'income'},dep);assert.equal(dep.entries[0].parts[0],1250);checks++;
const transfer=money();review(fresh(),{transaction_id:'t1',kind:'transfer',destination:1},transfer);assert.equal(transfer.entries.length,0);assert.equal(transfer.manualTransfers.length,1);checks++;
assert.throws(()=>review(fresh({...t,amount:-12.50}),{transaction_id:'t1',kind:'transfer',destination:1},transfer),/duplicate/);checks++;
for(const tx of [{...t,pending:true},{...t,removed:true},{...t,iso_currency_code:'EUR'}]){assert.throws(()=>review(fresh(tx),{transaction_id:'t1',kind:'expense'},money()));checks++;}
const renamed=money();renamed.accounts[0]='Reused';assert.throws(()=>review(fresh(),{transaction_id:'t1',kind:'expense'},renamed));checks++;
for(const kind of ['ignore','existing']){const mm=money();assert.equal(review(fresh(),{transaction_id:'t1',kind},mm),false);assert.equal(mm.expenses.length,0);checks++;}
const pending=fresh({...t,transaction_id:'pending',pending:true});applySync(pending,{cursor:'posted',events:[{kind:'upsert',t:{...t,pending_transaction_id:'pending'}}]});assert.equal(pending.transactions.find(t=>t.transaction_id==='pending').removed,true);checks++;
for(const marker of [{smartSchema:2},{smartSchema:1},{subBuckets:[]},{business:{items:[]}}, {debts:[]},{smartFinance:null}]){
 for(const kind of ['expense','income','transfer']){const mm={...money(),...marker},tx=fresh({...t,amount:kind==='income'?-12.50:12.50}),before=JSON.stringify({mm,tx});assert.throws(()=>review(tx,{transaction_id:'t1',kind,destination:1},mm),/Smart finance import disabled/);assert.equal(JSON.stringify({mm,tx}),before);checks++;}
 const mm={...money(),...marker};assert.equal(review(fresh(),{transaction_id:'t1',kind:'existing'},mm),false);assert.equal(mm.expenses.length,0);checks++;
}
console.log(JSON.stringify({status:'PASS',checks,backend:'deterministic Plaid REST fixtures; no Sandbox credentials used'}));
