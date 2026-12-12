import assert from 'node:assert/strict';
import {bankDraft} from './bank-reconciliation-draft.mjs';
const tx={transaction_id:'t',account_id:'a',amount:-25.45,date:'2026-12-12',iso_currency_code:'USD'};
const item={id:'i',status:'connected',transactions:[tx],accounts:[{account_id:'a',bucket:0,bucketName:'Test'}]};
const money={accounts:['Test'],expenses:[],entries:[],manualTransfers:[]};
const snapshot=JSON.stringify({item,money});
const d=bankDraft(item,'t',money);
assert.deepEqual(d,{itemId:'i',transactionId:'t',account:0,day:tx.date,amount:2545,direction:'inflow',possibleDuplicate:false,requiresClassification:true});
assert.equal(JSON.stringify({item,money}),snapshot);
assert.equal(bankDraft({...item,transactions:[{...tx,amount:25.45}]},'t',money).direction,'outflow');
for(const patch of [{pending:true},{removed:true},{recorded:true},{decision:'existing'},{decision:'ignore'},{decision:'changed'},{amount:0},{amount:1.001},{amount:NaN},{iso_currency_code:'EUR'},{date:'2026-02-30'}]) assert.throws(()=>bankDraft({...item,transactions:[{...tx,...patch}]},'t',money));
for(const m of [{...money,removedAccounts:[0]},{...money,accounts:['Other']}]) assert.throws(()=>bankDraft(item,'t',m));
assert.throws(()=>bankDraft({...item,status:'disconnected'},'t',money));
for(const [key,row] of [['entries',{source:0}],['expenses',{account:0}],['manualTransfers',{destination:0}]]) {
 const movement={...row,amount:2545,day:tx.date};
 assert.equal(bankDraft(item,'t',{...money,[key]:[movement]}).possibleDuplicate,true);
 assert.equal(bankDraft(item,'t',{...money,[key]:[{...movement,archived:true}]}).possibleDuplicate,false);
}
console.log('Bank reconciliation draft tests passed');
