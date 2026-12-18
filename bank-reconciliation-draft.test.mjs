import assert from 'node:assert/strict';
import {bankDraft,bankMatches,linkBankExisting,bankLinkCurrent,bankReviewHint,bankPlanningHints,bankQuickPlan,bankLearnedSuggestion} from './bank-reconciliation-draft.mjs';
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

const planTx={transaction_id:'p',account_id:'out',amount:50,date:'2026-12-12',iso_currency_code:'USD',personal_finance_category:{primary:'RENT_AND_UTILITIES'}};
const planAccount={account_id:'out',bucket:0,bucketName:'A',type:'depository',balances:{iso_currency_code:'USD'}};
const planItem={id:'p1',status:'connected',accounts:[planAccount],transactions:[planTx]};
const counter={id:'p2',status:'connected',accounts:[{...planAccount,account_id:'in',bucket:1,bucketName:'B'}],transactions:[{...planTx,transaction_id:'counter',account_id:'in',amount:-50}]};
const planMoney={accounts:['A','B'],bills:[{id:'rent',name:'Renta',account:0,amount:5000,due:'2026-12-14'},{id:'late',name:'Otro',account:0,amount:5000,due:'2026-11-01'}],billHistory:[{id:'past',name:'Pago anterior',account:0,amount:5000,day:'2026-12-11'}]};
const planBefore=JSON.stringify({planItem,counter,planMoney});
const ph=(m=planMoney,i=planItem,others=[i,counter])=>bankPlanningHints(i,'p',m,others,'2026-12-14');
assert.deepEqual(ph(),{bills:[{id:'rent',name:'Renta',day:'2026-12-14'}],paid:[{id:'past',name:'Pago anterior',day:'2026-12-11'}],transfers:[{account:1,day:'2026-12-12'}],category:'Vivienda y servicios'});
assert.equal(ph({...planMoney,smartFinance:{rules:[{account:1,role:'managed'}]}}).transfers.length,0);
assert.equal(ph({...planMoney,smartFinance:{rules:[{account:0,role:'ivu'}]}}).bills.length,0);
assert.equal(ph(planMoney,{...planItem,transactions:[{...planTx,pending:true}]}).bills.length,0);
assert.equal(ph(planMoney,planItem,[planItem,{...counter,transactions:[{...counter.transactions[0],pending:true}]}]).transfers.length,0);
assert.equal(ph(planMoney,planItem,[planItem,counter,{...counter,id:'duplicate'}]).transfers.length,0);
assert.equal(ph(planMoney,planItem,[planItem,{...counter,transactions:[{...counter.transactions[0],date:'2026-12-15'}]}]).transfers.length,0);
assert.equal(JSON.stringify({planItem,counter,planMoney}),planBefore);
console.log('8 calendar, transfer and category evidence checks passed');

const quickMoney={smartSchema:2,accounts:['Negocio','Personal'],rates:[6000,4000],nextRates:null,entries:[],expenses:[],manualTransfers:[],bills:[],billHistory:[],smartFinance:{rules:[{account:0,role:'income'},{account:1,role:'personal'}]}};
const quickItem={id:'quick',status:'connected',accounts:[{account_id:'a',bucket:0,bucketName:'Negocio',type:'depository',balances:{iso_currency_code:'USD'}}],transactions:[{transaction_id:'a1',account_id:'a',date:'2026-12-14',amount:-65,iso_currency_code:'USD'},{transaction_id:'a2',account_id:'a',date:'2026-12-14',amount:-65,iso_currency_code:'USD'},{transaction_id:'a3',account_id:'a',date:'2026-12-14',amount:12,iso_currency_code:'USD'}]};
const quickDoc={items:[quickItem]},selection=['a1','a2'].map(transaction_id=>({item_id:'quick',transaction_id,kind:'sale'}));
let quickId=10;
const makeQuickId=()=>('00000000-0000-4000-8000-'+String(++quickId).padStart(12,'0'));
const quickBefore=JSON.stringify({quickMoney,quickDoc});
const quick=(d=quickDoc,m=quickMoney,s=selection)=>bankQuickPlan(d,m,s,'2026-12-14',makeQuickId);
const planned=quick();assert.equal(planned.money.entries.length,2);
assert.deepEqual(planned.money.entries.map(e=>e.parts),[[3900,2600],[3900,2600]]);
assert.ok(planned.money.entries.every(e=>e.businessSale&&e.done.every(v=>!v)));
assert.ok(planned.doc.items[0].transactions.slice(0,2).every(t=>bankLinkCurrent(t.reconciliation,planned.money)));
assert.notEqual(planned.money.entries[0].bankMovementId,planned.money.entries[1].bankMovementId);
assert.equal(JSON.stringify({quickMoney,quickDoc}),quickBefore);
assert.throws(()=>quick(planned.doc,planned.money),/unavailable/);
assert.throws(()=>quick(quickDoc,quickMoney,[selection[0],selection[0]]),/repetido/);
assert.throws(()=>quick(quickDoc,{...quickMoney,entries:[{source:0,day:'2026-12-14',amount:6500}]}),/duplicado/);
assert.throws(()=>quick(quickDoc,quickMoney,[{...selection[0],expected:{amount:1}}]),/cambiaron/);
assert.throws(()=>quick(quickDoc,{...quickMoney,smartFinance:{rules:[{account:0,role:'income'},{account:1,role:'managed'}]}}),/porcentajes/);
assert.throws(()=>quick(quickDoc,quickMoney,[selection[0],{...selection[1],transaction_id:'absent'}]));
assert.equal(JSON.stringify({quickMoney,quickDoc}),quickBefore);
const spent=quick(planned.doc,planned.money,[{item_id:'quick',transaction_id:'a3',kind:'expense',category:'Otros'}]);assert.equal(spent.money.expenses[0].amount,1200);
assert.ok(bankLinkCurrent(spent.doc.items[0].transactions[2].reconciliation,spent.money));
assert.throws(()=>quick(quickDoc,{...quickMoney,bills:[{account:0,amount:1200,due:'2026-12-14',id:'due',name:'Factura'}]},[{item_id:'quick',transaction_id:'a3',kind:'expense',category:'Otros'}]),/responsabilidad/);
assert.throws(()=>quick(quickDoc,quickMoney,[{item_id:'quick',transaction_id:'a3',kind:'expense',category:'invalid'}]),/categoría/);
console.log('Atomic quick-review and equal-value payment tests passed');

import {quickAdaptiveEntry,validateQuickMoney} from './local-tests/supabase/functions/_shared/smart-quick-model.mjs';
const adaptiveData={version:1,smartSchema:2,accounts:['Negocio','Personal'],rates:[10000,0],nextRates:null,purposes:['',''],buckets:Array(8).fill(-1),provisional:false,opening:[0,0],entries:[],expenses:[],manualTransfers:[],creditCards:[],coupleFinances:[],coupleSavings:null,goalPlan:null,business:{items:[],usage:[],invoices:[]},debts:[],subBuckets:[],billHistory:[],bills:[{id:'rent',name:'Renta',account:1,amount:5000,frequency:'once',due:'2026-12-19',anchor:19,lastPaid:null}],smartFinance:{version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:[{account:0,role:'income',target:null,protected:0,priority:10},{account:1,role:'responsibilities',target:5000,protected:0,priority:60}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}}};
validateQuickMoney(adaptiveData);
const adaptiveSelection=selection.map(r=>({...r,mode:'adaptive'}));
const adaptive=bankQuickPlan(quickDoc,adaptiveData,adaptiveSelection,'2026-12-14',makeQuickId,quickAdaptiveEntry);
validateQuickMoney(adaptive.money);
assert.deepEqual(adaptive.rows.map(r=>r.parts),[[1500,5000],[6500,0]]);
assert.equal(adaptive.money.entries.every(e=>e.adaptive&&e.businessSale&&e.done.every(v=>!v)),true);
assert.equal(adaptive.money.entries[0].rates.reduce((a,b)=>a+b,0),10000);
assert.equal(adaptiveData.entries.length,0);
assert.throws(()=>bankQuickPlan(quickDoc,adaptiveData,adaptiveSelection,'2026-12-15',makeQuickId,quickAdaptiveEntry),/hoy/);
assert.throws(()=>bankQuickPlan(quickDoc,adaptiveData,adaptiveSelection,'2026-12-14',makeQuickId),/hoy/);
assert.throws(()=>bankQuickPlan(quickDoc,{...adaptiveData,expenses:[{day:'2026-12-15',account:0,amount:100,note:'Futuro',category:'Otros'}]},adaptiveSelection,'2026-12-14',makeQuickId,quickAdaptiveEntry),/fecha futura/);
assert.throws(()=>bankQuickPlan(quickDoc,adaptiveData,[{...adaptiveSelection[0],expected:{...adaptive.rows[0],parts:[6500,0]}}],'2026-12-14',makeQuickId,quickAdaptiveEntry),/cambiaron/);
console.log('Adaptive quick-review batch and approved preview checks passed');

const merchantTx=(id,day,amount=12,extra={})=>({transaction_id:id,account_id:'a',merchant_name:'Tienda de prueba',date:day,amount,iso_currency_code:'USD',...extra});
const learnedDoc={items:[{...quickItem,transactions:[merchantTx('l1','2026-11-01'),merchantTx('l2','2026-11-20',15),merchantTx('l3','2026-12-14',20)]}]};
const learned=bankQuickPlan(learnedDoc,quickMoney,['l1','l2'].map(transaction_id=>({item_id:'quick',transaction_id,kind:'expense',category:'Transporte'})),'2026-12-14',makeQuickId);
const ls=(d=learned.doc,m=learned.money)=>bankLearnedSuggestion(d,'quick','l3',m,'2026-12-14');
const beforeLearned=JSON.stringify(learned);
assert.deepEqual(ls(),{kind:'expense',category:'Transporte',count:2});
assert.equal(JSON.stringify(learned),beforeLearned);
const changed=fn=>{const d=JSON.parse(JSON.stringify(learned));fn(d);return ls(d.doc,d.money);};
assert.equal(changed(d=>d.money.expenses[0].category='Salud'),null);
assert.equal(changed(d=>d.money.expenses[0].archived=true),null);
assert.equal(changed(d=>d.doc.items[0].transactions[0].decision='changed'),null);
assert.equal(changed(d=>d.doc.items[0].transactions[0].reconciliationHistory=[{}]),null);
assert.equal(changed(d=>d.doc.items[0].transactions[0].account_id='other'),null);
assert.equal(changed(d=>d.doc.items[0].transactions[2].merchant_name='ATH Móvil'),null);
assert.equal(changed(d=>delete d.doc.items[0].transactions[2].merchant_name),null);
assert.equal(changed(d=>d.doc.items[0].transactions[2].personal_finance_category={primary:'TRANSFER_OUT'}),null);
assert.equal(changed(d=>d.money.bills=[{id:'bill',name:'Pago',account:0,amount:2000,due:'2026-12-15'}]),null);
assert.equal(changed(d=>d.money.expenses.push({day:'2026-12-14',amount:2000,account:0})),null);
console.log('Learned suggestions require consistent, independently confirmed merchant history');


 // Provider-identified transfers must remain in specialized review even
 // if the other leg is not visible in the connected bank accounts.
 for(const [id,primary,request] of [
  ['a1','TRANSFER_IN',selection[0]],
  ['a3','TRANSFER_OUT',{item_id:'quick',transaction_id:'a3',kind:'expense',category:'Otros'}],
  ['a3','LOAN_PAYMENTS',{item_id:'quick',transaction_id:'a3',kind:'expense',category:'Otros'}]
 ]){
  const candidate=JSON.parse(JSON.stringify(quickDoc));
  candidate.items[0].transactions.find(t=>t.transaction_id===id).personal_finance_category={primary};
  const before=JSON.stringify(candidate);
  assert.throws(()=>quick(candidate,quickMoney,[request]),/transferencia o pago de responsabilidad/);
  assert.equal(JSON.stringify(candidate),before);
  assert.equal(JSON.stringify(quickMoney),JSON.stringify(JSON.parse(quickBefore).quickMoney));
 }
 console.log('Unpaired provider transfer and loan quick-review guards passed');


import {bankMerchantRuleKey} from './bank-reconciliation-draft.mjs';
const ruleKey=(i=learnedDoc.items[0],m=quickMoney,items=[i])=>bankMerchantRuleKey(i,'l3',m,items,'2026-12-14');
const key=ruleKey();
assert.deepEqual(JSON.parse(key),['quick','a',0,'Negocio','outflow','tienda de prueba']);
const rulePatch=p=>({...learnedDoc.items[0],transactions:learnedDoc.items[0].transactions.map(t=>t.transaction_id==='l3'?{...t,...p}:t)});
assert.equal(ruleKey(rulePatch({merchant_name:'  TIENDA   DE PRUEBA '})),key);
assert.notEqual(ruleKey(rulePatch({amount:-20})),key);
assert.notEqual(ruleKey({...learnedDoc.items[0],id:'other'}),key);
for(const p of [{pending:true},{removed:true},{merchant_name:'ATH Móvil'},{merchant_name:'Deposit'},{merchant_name:null},{personal_finance_category:{primary:'TRANSFER_IN'}},{personal_finance_category:{primary:'LOAN_PAYMENTS'}}])assert.equal(ruleKey(rulePatch(p)),null);
assert.equal(ruleKey(learnedDoc.items[0],{...quickMoney,smartFinance:{rules:[{account:0,role:'managed'}]}}),null);
assert.equal(ruleKey(learnedDoc.items[0],{...quickMoney,bills:[{id:'r',name:'Pago',account:0,amount:2000,due:'2026-12-14'}]}),null);
assert.equal(ruleKey(learnedDoc.items[0],{...quickMoney,expenses:[{day:'2026-12-14',amount:2000,account:0}]}),null);
assert.equal(ruleKey(learnedDoc.items[0],quickMoney,[learnedDoc.items[0],{...learnedDoc.items[0],id:'duplicate'}]),null);
console.log('Merchant rule scope and protected/ambiguous movement guards passed');


import {updateBankMerchantRule} from './bank-reconciliation-draft.mjs';
const ruleDoc={...learnedDoc},newRule={key,expected:null,choice:{kind:'expense',category:'Salud'},transaction_id:'l3'};
const ruleBefore=JSON.stringify({ruleDoc,quickMoney});
const savedRules=updateBankMerchantRule(ruleDoc,quickMoney,newRule,'2026-12-14');
assert.deepEqual(savedRules,[{key,kind:'expense',category:'Salud'}]);
assert.equal(JSON.stringify({ruleDoc,quickMoney}),ruleBefore);
const savedDoc={...ruleDoc,merchant_rules:savedRules};
assert.throws(()=>updateBankMerchantRule(savedDoc,quickMoney,newRule,'2026-12-14'),/otro dispositivo/);
const edit={key,expected:savedRules[0],choice:{kind:'expense',category:'Transporte'}};
assert.deepEqual(updateBankMerchantRule(savedDoc,quickMoney,edit,'2026-12-14'),[{key,kind:'expense',category:'Transporte'}]);
assert.deepEqual(updateBankMerchantRule(savedDoc,quickMoney,{...edit,choice:null},'2026-12-14'),[]);
assert.throws(()=>updateBankMerchantRule(ruleDoc,quickMoney,{...newRule,transaction_id:'absent'},'2026-12-14'),/no admite/);
assert.throws(()=>updateBankMerchantRule(ruleDoc,quickMoney,{...newRule,choice:{kind:'income'}},'2026-12-14'),/inválida/);
assert.throws(()=>updateBankMerchantRule(ruleDoc,{...quickMoney,smartFinance:{rules:[{account:0,role:'managed'}]}},newRule,'2026-12-14'),/revisión/);
console.log('Cloud merchant rule edits, stale writes and no ledger mutation checks passed');


import {bankCalendarPlan} from './bank-reconciliation-draft.mjs';
import {quickCalendarProposal} from './local-tests/supabase/functions/_shared/smart-quick-model.mjs';
const calendarMoney={...adaptiveData,bills:[{id:'phone',name:'Celular',category:'Vivienda y servicios',account:0,amount:1200,frequency:'monthly',due:'2026-12-15',anchor:15,lastPaid:null}]};
const calendarRequest={item_id:'quick',transaction_id:'a3'};
const calendarSnapshot=JSON.stringify({calendarMoney,quickDoc});
const cp=(m=calendarMoney,d=quickDoc,req=calendarRequest)=>bankCalendarPlan(d,m,req,'2026-12-14',makeQuickId,quickCalendarProposal);
const payment=cp();
assert.equal(payment.preview.created,true);
assert.equal(payment.preview.nextDue,'2027-01-15');
assert.equal(payment.money.expenses.length,1);
assert.equal(payment.money.billHistory.length,1);
assert.equal(payment.money.billHistory[0].due,'2026-12-15');
assert.equal(payment.money.bills[0].due,'2027-01-15');
assert.equal(bankLinkCurrent(payment.receipt,payment.money),true);
assert.equal(payment.doc.items[0].transactions.find(t=>t.transaction_id==='a3').decision,'linked');
validateQuickMoney(payment.money);
assert.equal(JSON.stringify({calendarMoney,quickDoc}),calendarSnapshot);
assert.throws(()=>cp(payment.money,payment.doc),/unavailable/);
assert.throws(()=>cp(calendarMoney,quickDoc,{...calendarRequest,expected:{...payment.preview,amount:1}}),/cambió/);
const calendarExisting={...calendarMoney,expenses:[{day:'2026-12-14',account:0,amount:1200,note:'Celular',category:'Vivienda y servicios'}]};
const reused=cp(calendarExisting);
assert.equal(reused.preview.created,false);
assert.equal(reused.money.expenses.length,1);
assert.equal(bankLinkCurrent(reused.receipt,reused.money),true);
assert.throws(()=>cp({...calendarMoney,bills:[...calendarMoney.bills,{...calendarMoney.bills[0],id:'other'}]}),/coincidencia única/);
assert.throws(()=>cp({...calendarMoney,bills:[{...calendarMoney.bills[0],category:'Contribuciones'}]}),/especializado/);
const transferCalendarDoc=JSON.parse(JSON.stringify(quickDoc));
transferCalendarDoc.items[0].transactions.find(t=>t.transaction_id==='a3').personal_finance_category={primary:'TRANSFER_OUT'};
assert.throws(()=>cp(calendarMoney,transferCalendarDoc),/especializada/);
console.log('Atomic calendar reconciliation, reuse, next due, stale preview and retry guards passed');


import {bankTransferPlan} from './bank-reconciliation-draft.mjs';
const transferNow=Date.parse('2026-12-14T18:00:00Z');
const transferDoc={items:[{...quickItem,transactions_synced_at:'2026-12-14T17:00:00Z',accounts:[quickItem.accounts[0],{...quickItem.accounts[0],account_id:'b',bucket:1,bucketName:'Personal'}],transactions:[
 {transaction_id:'out',account_id:'a',name:'Transferencia',amount:40,date:'2026-12-14',iso_currency_code:'USD',personal_finance_category:{primary:'TRANSFER_OUT'}},
 {transaction_id:'in',account_id:'b',name:'Transferencia',amount:-40,date:'2026-12-14',iso_currency_code:'USD',personal_finance_category:{primary:'TRANSFER_IN'}}
]}]};
const transferMoney={...adaptiveData,bills:[],billHistory:[]};
const transferReq={item_id:'quick',transaction_id:'out'};
const tp=(m=transferMoney,d=transferDoc,r=transferReq)=>bankTransferPlan(d,m,r,'2026-12-14',makeQuickId,transferNow);
const transferBefore=JSON.stringify({transferDoc,transferMoney});
const freshTransfer=tp();
assert.equal(freshTransfer.preview.kind,'new');
assert.equal(freshTransfer.money.manualTransfers.length,1);
assert.equal(freshTransfer.money.entries.length,0);
assert.equal(freshTransfer.money.expenses.length,0);
const transferReceipts=freshTransfer.doc.items[0].transactions.map(t=>t.reconciliation);
assert.equal(transferReceipts[0].movementId,transferReceipts[1].movementId);
assert.ok(transferReceipts.every(r=>bankLinkCurrent(r,freshTransfer.money)));
validateQuickMoney(freshTransfer.money);
assert.equal(JSON.stringify({transferDoc,transferMoney}),transferBefore);
assert.throws(()=>tp(freshTransfer.money,freshTransfer.doc),/no elegible/);
assert.throws(()=>tp(transferMoney,transferDoc,{...transferReq,expected:{...freshTransfer.preview,amount:1}}),/cambió/);
const priorTransfer=tp({...transferMoney,manualTransfers:[{day:'2026-12-14',source:0,destination:1,amount:4000,note:'Manual'}]});
assert.equal(priorTransfer.preview.kind,'existing');
assert.equal(priorTransfer.money.manualTransfers.length,1);
const splitTransferMoney={...transferMoney,entries:[{day:'2026-12-13',amount:10000,source:0,rates:[6000,4000],parts:[6000,4000],done:[false,false]}]};
const splitTransfer=tp(splitTransferMoney);
assert.equal(splitTransfer.preview.kind,'allocation-pending');
assert.equal(splitTransfer.money.manualTransfers.length,0);
assert.equal(splitTransfer.money.entries[0].done[1],true);
assert.equal(splitTransfer.money.entries[0].completedOn[1],'2026-12-14');
assert.ok(splitTransfer.doc.items[0].transactions.every(t=>bankLinkCurrent(t.reconciliation,splitTransfer.money)));
validateQuickMoney(splitTransfer.money);
const completedTransfer=tp({...splitTransferMoney,entries:[{...splitTransferMoney.entries[0],done:[false,true],completedOn:[null,'2026-12-14']}]});
assert.equal(completedTransfer.preview.kind,'allocation-existing');
assert.throws(()=>tp({...splitTransferMoney,entries:[...splitTransferMoney.entries,...splitTransferMoney.entries]}),/varios repartos/);
const ambiguousTransfer=JSON.parse(JSON.stringify(transferDoc));ambiguousTransfer.items[0].transactions.push({...ambiguousTransfer.items[0].transactions[1],transaction_id:'other'});
assert.throws(()=>tp(transferMoney,ambiguousTransfer),/contraparte única/);
assert.throws(()=>tp(transferMoney,{items:[{...transferDoc.items[0],transactions_synced_at:'2026-12-12T17:00:00Z'}]}),/no elegible/);
assert.throws(()=>tp({...transferMoney,bills:[{id:'b',name:'Pago',account:0,amount:4000,due:'2026-12-14'}]}),/no elegible/);
assert.throws(()=>tp({...transferMoney,smartFinance:{...transferMoney.smartFinance,rules:[{account:0,role:'income'},{account:1,role:'managed'}]}}),/contraparte única/);
console.log('Atomic transfer pairs, pending allocations, uniqueness and retry safeguards passed');

// Business settlement origin is independent of the receiving bucket.
import {bankBusinessSource} from './bank-reconciliation-draft.mjs';
const businessMoney={...quickMoney,smartFinance:{rules:[{account:0,role:'responsibilities'},{account:1,role:'personal'}]}};
const businessTx=(name,amount=-65,extra={})=>({...quickItem.transactions[0],name,amount,...extra});
const businessDoc=tx=>({items:[{...quickItem,transactions:[tx]}]});
for(const name of ['ATH MOVIL BUSINESS','  ATH Móvil  Business ','GlossGenius']){
 const t=businessTx(name),doc=businessDoc(t),before=JSON.stringify({doc,businessMoney});
 assert.ok(bankBusinessSource(t));
 const approved=quick(doc,businessMoney,[selection[0]]);
 assert.equal(approved.rows[0].account,0);
 assert.equal(approved.money.entries[0].source,0);
 assert.equal(approved.money.entries[0].businessSale,true);
 assert.ok(bankLinkCurrent(approved.doc.items[0].transactions[0].reconciliation,approved.money));
 const k=bankMerchantRuleKey(doc.items[0],'a1',businessMoney,doc.items,'2026-12-14');
 assert.ok(k);
 assert.deepEqual(updateBankMerchantRule(doc,businessMoney,{key:k,expected:null,choice:{kind:'sale'},transaction_id:'a1'},'2026-12-14'),[{key:k,kind:'sale'}]);
 assert.equal(JSON.stringify({doc,businessMoney}),before);
}
assert.equal(bankBusinessSource(businessTx('ATM/POS')),null);
assert.equal(bankBusinessSource(businessTx('ATH Móvil')),null);
assert.equal(bankBusinessSource(businessTx('ATH Móvil Business refund',-65)),null);
assert.equal(bankBusinessSource(businessTx('ATH Móvil Business',65)),null);
assert.equal(bankBusinessSource(businessTx('random',-65,{merchant_name:'ATH MÓVIL BUSINESS'})),'ath movil business');
assert.throws(()=>quick(businessDoc(businessTx('ATH Móvil')),businessMoney,[selection[0]]),/propósito/);
assert.throws(()=>quick(businessDoc(businessTx('ATH Móvil Business',65)),businessMoney,[selection[0]]),/propósito/);
assert.throws(()=>quick(businessDoc(businessTx('ATH Móvil Business',-65,{personal_finance_category:{primary:'TRANSFER_IN'}})),businessMoney,[selection[0]]),/transferencia/);
assert.throws(()=>quick(businessDoc(businessTx('ATH Móvil Business')),{...businessMoney,entries:[{source:0,day:'2026-12-14',amount:6500}]},[selection[0]]),/duplicado/);
assert.throws(()=>quick(businessDoc(businessTx('GlossGenius')),{...businessMoney,smartFinance:{rules:[{account:0,role:'managed'},{account:1,role:'personal'}]}},[selection[0]]),/propósito/);
assert.throws(()=>quick(businessDoc(businessTx('GlossGenius')),{...businessMoney,entries:[{source:1,day:'2026-12-14',amount:6500,businessSale:true}]},[selection[0]]),/duplicado/);
console.log('Business origin identification, receipt account, manual approval and duplicate guards passed');
import {bankAmbiguousDeposit} from './bank-reconciliation-draft.mjs';
const atmTx=businessTx('ATM/POS',-65,{merchant_name:'ATM/POS',personal_finance_category:{primary:'TRANSFER_IN'}});
const atmDoc=businessDoc(atmTx),atmReq={...selection[0],manualDeposit:'client_payment'};
const atmBefore=JSON.stringify({atmDoc,quickMoney});
assert.equal(bankAmbiguousDeposit(atmTx),true);
assert.equal(bankAmbiguousDeposit(businessTx(' atm / pos ')),true);
assert.equal(bankAmbiguousDeposit(businessTx('ATM/POS',65)),false);
assert.equal(bankAmbiguousDeposit(businessTx('ATM/POS OTHER')),false);
assert.throws(()=>quick(atmDoc,quickMoney,[selection[0]]),/individualmente/);
assert.throws(()=>quick(atmDoc,quickMoney,[{...selection[0],kind:'income'}]),/individualmente/);
const atmSale=quick(atmDoc,quickMoney,[atmReq]);
assert.equal(atmSale.rows[0].manualDeposit,'client_payment');
assert.equal(atmSale.money.entries[0].source,0);
assert.equal(atmSale.money.entries[0].businessSale,true);
assert.equal(atmSale.money.entries[0].amount,6500);
assert.ok(bankLinkCurrent(atmSale.doc.items[0].transactions[0].reconciliation,atmSale.money));
assert.equal(JSON.stringify({atmDoc,quickMoney}),atmBefore);
assert.throws(()=>quick(atmSale.doc,atmSale.money,[atmReq]),/unavailable/);
assert.throws(()=>quick(atmDoc,quickMoney,[atmReq,selection[1]]),/individualmente/);
assert.throws(()=>quick(atmDoc,businessMoney,[atmReq]),/individualmente/);
assert.throws(()=>quick(atmDoc,quickMoney,[{...atmReq,kind:'income'}]),/individualmente/);
assert.throws(()=>quick(atmDoc,quickMoney,[{...atmReq,manualDeposit:true}]),/individualmente/);
assert.throws(()=>quick(businessDoc(businessTx('GlossGenius')),quickMoney,[atmReq]),/individualmente/);
assert.throws(()=>quick(businessDoc(businessTx('ATM/POS',-65,{pending:true})),quickMoney,[atmReq]),/unavailable/);
assert.throws(()=>quick(businessDoc(businessTx('ATM/POS',-65,{personal_finance_category:{primary:'LOAN_PAYMENTS'}})),quickMoney,[atmReq]),/transferencia/);
assert.throws(()=>quick(atmDoc,{...quickMoney,entries:[{source:0,amount:6500,day:'2026-12-14'}]},[atmReq]),/duplicado/);
assert.throws(()=>quick(atmDoc,{...quickMoney,entries:[{source:1,amount:6500,day:'2026-12-14',businessSale:true}]},[atmReq]),/duplicado/);
assert.throws(()=>quick(atmDoc,quickMoney,[{...atmReq,expected:{...atmSale.rows[0],manualDeposit:undefined}}]),/cambiaron/);
const noCategoryATM=businessDoc({...atmTx,personal_finance_category:{primary:'INCOME'}});
assert.equal(bankMerchantRuleKey(noCategoryATM.items[0],'a1',quickMoney,noCategoryATM.items,'2026-12-14'),null);
assert.equal(bankLearnedSuggestion(noCategoryATM,'quick','a1',quickMoney,'2026-12-14'),null);
const pairedATM={items:[{...transferDoc.items[0],transactions:[
 {...atmTx,transaction_id:'a1'},
 {...transferDoc.items[0].transactions[0],account_id:'b',amount:65,transaction_id:'counter-atm'}
]}]};
assert.throws(()=>quick(pairedATM,quickMoney,[atmReq]),/transferencia/);
const reconciledATM=tp(transferMoney,pairedATM,{item_id:'quick',transaction_id:'a1'});
assert.equal(reconciledATM.money.manualTransfers.length,1);
assert.equal(reconciledATM.money.entries.length,0);
console.log('Ambiguous ATM/POS credits require individual explicit classification, block duplicates and preserve own-account transfer review');


// A single bank transfer may complete all the allocations of one income day,
// retaining each original amount, income link, other destination and date.
const groupedMoney={...transferMoney,entries:[
 {day:'2026-12-13',amount:5000,source:0,rates:[6000,4000],parts:[3000,2000],done:[false,false],bankMovementId:'10000000-0000-4000-8000-000000000001'},
 {day:'2026-12-13',amount:5000,source:0,rates:[6000,4000],parts:[3000,2000],done:[false,false]}
]};
const groupedBefore=JSON.stringify({groupedMoney,transferDoc});
const grouped=tp(groupedMoney);
assert.equal(grouped.preview.kind,'allocation-group-pending');
assert.equal(grouped.preview.incomeDay,'2026-12-13');
assert.deepEqual(grouped.preview.members,[{index:0,amount:2000},{index:1,amount:2000}]);
assert.equal(grouped.money.manualTransfers.length,0);
assert.equal(grouped.money.expenses.length,0);
assert.equal(grouped.money.entries.length,2);
assert.ok(grouped.money.entries.every(r=>r.done[1]&&r.completedOn[1]==='2026-12-14'&&!r.done[0]&&r.amount===5000));
assert.equal(grouped.money.entries[0].bankMovementId,groupedMoney.entries[0].bankMovementId);
assert.equal(new Set(grouped.money.entries.map(r=>r.bankMovementId)).size,2);
const groupReceipts=grouped.doc.items[0].transactions.map(t=>t.reconciliation);
assert.ok(groupReceipts.every(r=>r.kind==='allocation-group'&&r.members.length===2&&bankLinkCurrent(r,grouped.money)));
assert.deepEqual(groupReceipts[0].members,groupReceipts[1].members);
validateQuickMoney(grouped.money);
assert.equal(JSON.stringify({groupedMoney,transferDoc}),groupedBefore);
assert.throws(()=>tp(grouped.money,grouped.doc),/no elegible/);
assert.throws(()=>tp(groupedMoney,transferDoc,{...transferReq,expected:{...grouped.preview,members:[{index:0,amount:4000}]}}),/cambió/);
const changedGroup=structuredClone(grouped.money);changedGroup.entries[1].done[1]=false;
assert.ok(groupReceipts.every(r=>!bankLinkCurrent(r,changedGroup)));
assert.ok(groupReceipts.every(r=>!bankLinkCurrent({...r,members:[r.members[0],r.members[0]]},grouped.money)));
assert.throws(()=>tp({...groupedMoney,entries:[groupedMoney.entries[0],{...groupedMoney.entries[1],day:'2026-12-12'}]}),/sin coincidencia exacta/);
assert.throws(()=>tp({...groupedMoney,entries:[...groupedMoney.entries,{...groupedMoney.entries[1]}]}),/sin coincidencia exacta/);
assert.throws(()=>tp({...groupedMoney,entries:[...groupedMoney.entries,{...splitTransferMoney.entries[0],amount:15000,parts:[9000,6000]}]}),/no cubre todos/);
assert.throws(()=>tp({...groupedMoney,entries:[...groupedMoney.entries,...groupedMoney.entries.map(r=>({...r,day:'2026-12-12'}))]}),/varios repartos/);
assert.throws(()=>tp({...groupedMoney,entries:[...groupedMoney.entries,...splitTransferMoney.entries.map(r=>({...r,day:'2026-12-12'}))]}),/sin coincidencia exacta|varios repartos|cubre todos/);
const groupReopened=structuredClone(grouped.doc);for(const t of groupReopened.items[0].transactions){t.reconciliationHistory=[t.reconciliation];delete t.reconciliation;t.decision='review';}
assert.throws(()=>tp(grouped.money,groupReopened),/no elegible/);
assert.throws(()=>tp(grouped.money,transferDoc),/completados relacionados/);
// Prevent linking any component to a new pair after a grouped reconciliation.
const componentDoc=structuredClone(grouped.doc);
const extraPair=transferDoc.items[0].transactions.map(t=>({...t,transaction_id:t.transaction_id+'-component',amount:t.amount/2}));
componentDoc.items[0].transactions.push(...extraPair);
assert.throws(()=>tp(grouped.money,componentDoc,{...transferReq,transaction_id:extraPair[0].transaction_id}),/ambigua|agrupada/);
console.log('Grouped transfer reconciliation: exact daily totals, immutable originals, stale previews, link validation and duplicate safeguards passed');
