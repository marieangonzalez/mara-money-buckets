import assert from 'node:assert/strict';
import {bankDraft,bankMatches,linkBankExisting,bankLinkCurrent,bankReviewHint} from './bank-reconciliation-draft.mjs';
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

const draft={account:1,day:tx.date,amount:1000,direction:'inflow'};
const split={source:0,day:tx.date,amount:2000,parts:[1000,1000],done:[false,true],completedOn:[null,tx.date]};
const transfer={source:0,destination:1,day:tx.date,amount:1000};
const expense={account:1,day:tx.date,amount:1000};
assert.equal(bankMatches(draft,{entries:[split],manualTransfers:[transfer],expenses:[expense]}).length,2);
assert.deepEqual(bankMatches({...draft,direction:'outflow'},{expenses:[expense]}),[{kind:'expense',index:0}]);
assert.deepEqual(bankMatches(draft,{entries:[{...split,done:[false,false]}]}),[]);
assert.deepEqual(bankMatches(draft,{entries:[{...split,cancelled:[1]}]}),[]);
assert.deepEqual(bankMatches(draft,{entries:[{...split,completedOn:[null,null]}]}),[]);
assert.deepEqual(bankMatches(draft,{manualTransfers:[{...transfer,archived:true}]}),[]);
assert.deepEqual(bankMatches({...draft,day:'2026-12-11'},{manualTransfers:[transfer]}),[]);
assert.deepEqual(bankMatches(draft,{entries:[{source:1,day:tx.date,amount:1000}]}),[{kind:'income',index:0}]);
assert.deepEqual(bankMatches({...draft,account:0,direction:'outflow'},{entries:[split]}),[{kind:'allocation-transfer',index:0,destination:1}]);
console.log('Bank reconciliation matching tests passed');

const linkedMoney={...money,smartSchema:2,entries:[{day:tx.date,source:0,amount:2545}]};
const linkedItem={...item,transactions:[{...tx}]},doc={items:[linkedItem]};
const mid='00000000-0000-4000-8000-000000000001';
const req={transaction_id:'t',match:{kind:'income',index:0}};
const receipt=linkBankExisting(doc,linkedItem,req,linkedMoney,()=>mid);
assert.equal(linkedMoney.smartSchema,3);
assert.equal(linkedMoney.entries[0].bankMovementId,mid);
assert.equal(linkedItem.transactions[0].decision,'linked');
assert.equal(bankLinkCurrent(receipt,linkedMoney),true);
assert.throws(()=>linkBankExisting(doc,linkedItem,req,linkedMoney,()=>mid));
const other={...linkedItem,id:'other',transactions:[{...tx,transaction_id:'other'}]};doc.items.push(other);
assert.throws(()=>linkBankExisting(doc,other,{...req,transaction_id:'other'},linkedMoney,()=>mid),/already linked/);
assert.equal(bankLinkCurrent(receipt,{...linkedMoney,entries:[{...linkedMoney.entries[0],amount:1}]}),false);
assert.equal(bankLinkCurrent(receipt,{...linkedMoney,entries:[]}),false);
assert.equal(bankLinkCurrent(receipt,{...linkedMoney,entries:[{...linkedMoney.entries[0],archived:true}]}),false);
assert.equal(bankLinkCurrent(receipt,{...linkedMoney,entries:[{day:tx.date,source:0,amount:1},...linkedMoney.entries]}),true);
console.log('Persistent bank link tests passed');

const splitItem={...item,transactions:[{...tx,amount:-10}]};
assert.equal(bankDraft(splitItem,'t',{...money,accounts:['Test','Other'],entries:[{day:tx.date,source:1,amount:2000,parts:[1000,1000],done:[true,false],completedOn:[tx.date,null]}]}).possibleDuplicate,true);
assert.equal(bankDraft(splitItem,'t',{...money,accounts:['Test','Other'],entries:[{day:tx.date,source:1,amount:2000,parts:[1000,1000],done:[false,false]}]}).possibleDuplicate,true);
const lostId={...linkedMoney,entries:[{day:tx.date,source:0,amount:2545}]};
assert.throws(()=>linkBankExisting(doc,other,{...req,transaction_id:'other'},lostId,()=>'00000000-0000-4000-8000-000000000002'),/already linked/);
const bothMoney={smartSchema:2,accounts:['A','B'],entries:[],expenses:[],manualTransfers:[{source:0,destination:1,day:tx.date,amount:1000,note:''}]};
const bothItem={id:'both',status:'connected',accounts:[{account_id:'out',bucket:0,bucketName:'A'},{account_id:'in',bucket:1,bucketName:'B'}],transactions:[{...tx,transaction_id:'out',account_id:'out',amount:10},{...tx,transaction_id:'in',account_id:'in',amount:-10}]};
const bothDoc={items:[bothItem]};
const outReceipt=linkBankExisting(bothDoc,bothItem,{transaction_id:'out',match:{kind:'transfer',index:0}},bothMoney,()=>mid);
const inReceipt=linkBankExisting(bothDoc,bothItem,{transaction_id:'in',match:{kind:'transfer',index:0}},bothMoney,()=>{throw Error('ID must be reused');});
assert.equal(outReceipt.movementId,inReceipt.movementId);
assert.equal(bankLinkCurrent(outReceipt,bothMoney),true);
assert.equal(bankLinkCurrent(inReceipt,bothMoney),true);
console.log('Transfer leg and restored identifier checks passed');

const hintItem={...item,accounts:[{...item.accounts[0],type:'depository',balances:{iso_currency_code:'USD'}}]};
const hintMoney={...money,entries:[],expenses:[],manualTransfers:[]},today='2026-12-13';
const hintBefore=JSON.stringify({hintItem,hintMoney});
const hint=(m=hintMoney,i=hintItem)=>bankReviewHint(i,'t',m,today);
const entry={source:0,day:tx.date,amount:2545};
assert.deepEqual(hint(),{kind:'none'});
assert.deepEqual(hint({...hintMoney,entries:[entry]}),{kind:'exact',movementKind:'income'});
assert.deepEqual(hint({...hintMoney,entries:[entry,{...entry}]}),{kind:'multiple',count:2});
assert.deepEqual(hint({...hintMoney,entries:[{...entry,day:'2026-12-11'}]}),{kind:'near'});
assert.deepEqual(hint({...hintMoney,entries:[{...entry,archived:true}]}),{kind:'none'});
assert.deepEqual(hint({...hintMoney,accounts:['Renamed']}),{kind:'unmapped'});
assert.deepEqual(hint(hintMoney,{...hintItem,transactions:[{...tx,pending:true}]}),{kind:'skip'});
assert.deepEqual(hint(hintMoney,{...hintItem,transactions:[{...tx,date:'2026-12-14'}]}),{kind:'future'});
assert.deepEqual(hint(hintMoney,{...hintItem,transactions:[{...tx,iso_currency_code:'EUR'}]}),{kind:'unsupported'});
assert.equal(JSON.stringify({hintItem,hintMoney}),hintBefore);
console.log('Read-only bank review hints passed');

import {bankCategoryContext,bankCategoryView,classifyBankCategory} from './bank-reconciliation-draft.mjs';
const ca={account_id:'a',type:'depository',bucket:0,bucketName:'Test',balances:{iso_currency_code:'USD'}};
const ct={...tx,amount:25.45,merchant_name:'Example Shop',name:'EXAMPLE SHOP'};
const ci={...item,accounts:[ca],transactions:[ct]},cm={...money,smartFinance:{rules:[{account:0,role:'personal'}]}};
const cx=bankCategoryContext(ci,ct,cm),cd={items:[ci]};assert.ok(cx);
const cb={fingerprint:cx.fingerprint,category:'Compras personales',preference:'remember'};
classifyBankCategory(cd,cx,cb);assert.deepEqual(bankCategoryView(cd,cx),{category:'Compras personales',suggested:'Compras personales'});
const futureContext=bankCategoryContext(ci,{...ct,transaction_id:'next',date:'2026-12-13'},cm);
assert.deepEqual(bankCategoryView(cd,futureContext),{category:null,suggested:'Compras personales'});
const changed=bankCategoryContext(ci,{...ct,amount:30},cm);
assert.deepEqual(bankCategoryView(cd,changed),{category:null,suggested:'Compras personales'});
const otherCategoryScope=bankCategoryContext({...ci,id:'other'},ct,cm);assert.deepEqual(bankCategoryView(cd,otherCategoryScope),{category:null,suggested:null});
for(const invalid of [{...ct,pending:true},{...ct,amount:-1},{...ct,removed:true},{...ct,iso_currency_code:'EUR'}])assert.equal(bankCategoryContext(ci,invalid,cm),null);
assert.equal(bankCategoryContext(ci,ct,{...cm,smartFinance:{rules:[{account:0,role:'managed'}]}}),null);
assert.throws(()=>classifyBankCategory(cd,cx,{...cb,category:'Invalid'}));
assert.throws(()=>classifyBankCategory(cd,cx,{...cb,fingerprint:'changed'}));
const noMerchant=bankCategoryContext(ci,{...ct,merchant_name:null},cm);assert.throws(()=>classifyBankCategory(cd,noMerchant,{...cb,fingerprint:noMerchant.fingerprint}));
classifyBankCategory(cd,cx,{...cb,category:null,preference:'forget'});assert.deepEqual(bankCategoryView(cd,cx),{category:null,suggested:null});
console.log('Bank category and scoped merchant learning tests passed');

{
 const {bankTransferPlan,confirmBankTransfer}=await import('./bank-reconciliation-draft.mjs');
 const day='2026-12-13',now=Date.parse(day+'T18:00:00Z');
 const accounts=['A','B'],finance={smartSchema:2,accounts,expenses:[],entries:[],manualTransfers:[],bills:[],billHistory:[],smartFinance:{rules:[{account:0,role:'income'},{account:1,role:'savings'}]}};
 const account=(id,bucket)=>({account_id:id,bucket,bucketName:accounts[bucket],type:'depository',balances:{iso_currency_code:'USD'}});
 const transaction=(id,account_id,amount)=>({transaction_id:id,account_id,amount,date:day,name:'TRANSFER',iso_currency_code:'USD',pending:false});
 const bank={items:[{id:'first',status:'connected',synced_at:day+'T17:00:00Z',accounts:[account('a',0)],transactions:[transaction('out','a',100)]},{id:'second',status:'connected',synced_at:day+'T17:00:00Z',accounts:[account('b',1)],transactions:[transaction('in','b',-100)]}]};
 const original=JSON.stringify([bank,finance]),plan=(doc=bank,m=finance)=>bankTransferPlan(doc,m,'first','out',day,now);
 const fresh=plan();assert.equal(fresh.kind,'new');assert.equal(fresh.amount,10000);
 const result=confirmBankTransfer(bank,finance,{item_id:'first',transaction_id:'out',signature:fresh.signature},day,()=>mid,now);
 assert.equal(result.money.manualTransfers.length,1);assert.equal(result.money.entries.length,0);assert.equal(result.money.expenses.length,0);
 assert.equal(result.doc.items[0].transactions[0].reconciliation.movementId,result.doc.items[1].transactions[0].reconciliation.movementId);
 assert.equal(bankLinkCurrent(result.doc.items[1].transactions[0].reconciliation,result.money),true);
 assert.equal(plan(result.doc,result.money),null);
 const existing={...finance,manualTransfers:[{source:0,destination:1,day,amount:10000,note:'Already recorded'}]},prior=plan(bank,existing);
 assert.equal(prior.kind,'existing');
 assert.equal(confirmBankTransfer(bank,existing,{item_id:'first',transaction_id:'out',signature:prior.signature},day,()=>mid,now).money.manualTransfers.length,1);
 for(const change of [{pending:true},{amount:-99},{name:'PURCHASE'},{date:'2026-12-12'}]){
  const altered=structuredClone(bank);Object.assign(altered.items[1].transactions[0],change);assert.equal(plan(altered),null);
 }
 const ambiguous=structuredClone(bank);ambiguous.items[1].transactions.push(transaction('extra','b',-100));assert.equal(plan(ambiguous),null);
 const protectedMoney={...finance,smartFinance:{rules:[{account:0,role:'income'},{account:1,role:'managed'}]}};assert.equal(plan(bank,protectedMoney),null);
 assert.equal(plan(bank,{...finance,expenses:[{day,account:0,amount:10000}]}),null);
 assert.throws(()=>confirmBankTransfer(bank,finance,{item_id:'first',transaction_id:'out',signature:'stale'},day,()=>mid,now));
 assert.equal(JSON.stringify([bank,finance]),original);
 console.log('Transfer matching tests passed');
}

{
 const {bankSpendingInsights,bankCategoryContext,classifyBankCategory}=await import('./bank-reconciliation-draft.mjs');
 const day='2026-12-14',now=Date.parse(day+'T18:00:00Z'),m={accounts:['Own','Protected'],smartFinance:{rules:[{account:0,role:'personal'},{account:1,role:'managed'}]}};
 const a=(id,bucket)=>({account_id:id,bucket,bucketName:m.accounts[bucket],type:'depository',balances:{iso_currency_code:'USD'}});
 const tx=(id,date,amount=20,patch={})=>({transaction_id:id,account_id:'own',date,amount,iso_currency_code:'USD',name:'EXAMPLE SHOP',merchant_name:'Example Shop',...patch});
 const item={id:'bank',status:'connected',synced_at:day+'T17:00:00Z',accounts:[a('own',0),a('protected',1)],transactions:[tx('oct','2026-10-12'),tx('nov','2026-11-12'),tx('dec','2026-12-12'),tx('unclassified','2026-12-13',15),tx('pending','2026-12-13',10,{pending:true}),tx('transfer','2026-12-13',150,{name:'TRANSFER'}),tx('protected','2026-12-13',25,{account_id:'protected'}),tx('removed','2026-12-13',10,{removed:true}),tx('future','2026-12-15',10),tx('income','2026-12-13',-100)]};
 const doc={items:[item]};for(const r of item.transactions.slice(0,3)){const x=bankCategoryContext(item,r,m);classifyBankCategory(doc,x,{fingerprint:x.fingerprint,category:'Compras personales',preference:'once'});}
 const before=JSON.stringify([doc,m]),r=bankSpendingInsights(doc,m,day,now);
 assert.equal(r.current.classified,2000);assert.equal(r.previous.classified,2000);assert.equal(r.current.unclassified,1500);assert.equal(r.current.excluded,17500);assert.equal(r.recurringCount,1);assert.equal(r.delta,0);assert.equal(r.stale,0);assert.equal(r.linkedAccounts,1);assert.equal(r.unlinkedAccounts,1);assert.equal(JSON.stringify([doc,m]),before);
 const changed=structuredClone(doc);changed.items[0].transactions.find(t=>t.transaction_id==='dec').amount=21;assert.equal(bankSpendingInsights(changed,m,day,now).current.classified,0);
 const expired=structuredClone(doc);expired.items[0].synced_at='2026-12-10T10:00:00Z';assert.equal(bankSpendingInsights(expired,m,day,now).stale,1);
 console.log('Bank spending insights tests passed');
}
