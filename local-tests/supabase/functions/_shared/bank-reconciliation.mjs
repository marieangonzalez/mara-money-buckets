// Read-only handoff from a reviewed bank transaction to a financial form.
// Never records a movement or changes bank review status.
export function bankDraft(item, transactionId, money) {
  if (item?.status !== 'connected') throw Error('Connection unavailable');
  const t = item.transactions?.find(row => row.transaction_id === transactionId);
  if (!t || t.pending || t.removed || t.recorded || t.reconciliation || ['existing','ignore','changed','recorded','linked'].includes(t.decision)) throw Error('Transaction unavailable');
  if (t.iso_currency_code !== 'USD' || typeof t.amount !== 'number' || !Number.isFinite(t.amount)) throw Error('Unsupported currency or amount');
  const amount = Math.round(Math.abs(t.amount) * 100);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000 || Math.abs(Math.abs(t.amount)*100-amount)>0.000001) throw Error('Invalid amount');
  if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw Error('Invalid date');
  const date = new Date(t.date+'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==t.date) throw Error('Invalid date');
  const a = item.accounts?.find(row => row.account_id === t.account_id);
  const i = a?.bucket;
  if (!Number.isInteger(i) || i<0 || i>=money.accounts.length || money.removedAccounts?.includes(i) || money.accounts[i]!==a.bucketName) throw Error('Relink bucket');
  const same = r => !r.archived && r.amount===amount && Math.abs(Date.parse(r.day)-date.getTime())<=3*86400000;
  const possibleSplitTransfer=(money.entries||[]).some(r=>!r.archived&&(r.parts||[]).some((part,destination)=>destination!==r.source&&!r.cancelled?.includes(destination)&&part===amount&&(t.amount<0?destination:r.source)===i&&Math.abs(Date.parse(r.completedOn?.[destination]||r.day)-date.getTime())<=3*86400000));
  const possibleDuplicate = Boolean(possibleSplitTransfer || money.expenses?.some(r=>same(r)&&r.account===i) || money.entries?.some(r=>same(r)&&(r.source===i||r.parts?.[i]===amount)) || money.manualTransfers?.some(r=>same(r)&&(r.source===i||r.destination===i)));
  return Object.freeze({itemId:item.id,transactionId:t.transaction_id,account:i,day:t.date,amount,direction:t.amount<0?'inflow':'outflow',possibleDuplicate,requiresClassification:true});
}

// Exact candidates are evidence for human review, not durable movement identifiers.
// Include both transfer legs and only completed split transfers.
export function bankMatches(draft,money) {
 const {account,day,amount,direction}=draft;
 const matches=[];
 const exact=r=>!r.archived&&r.day===day&&r.amount===amount;
 if(direction==='inflow') (money.entries||[]).forEach((r,index)=>{
   if(exact(r)&&r.source===account)matches.push({kind:'income',index});
 });
 if(direction==='outflow') (money.expenses||[]).forEach((r,index)=>{
   if(exact(r)&&r.account===account)matches.push({kind:'expense',index});
 });
 (money.manualTransfers||[]).forEach((r,index)=>{
   if(exact(r)&&(direction==='inflow'?r.destination:r.source)===account)matches.push({kind:'transfer',index});
 });
 (money.entries||[]).forEach((r,index)=>{
   if(r.archived)return;
   (r.parts||[]).forEach((part,destination)=>{
     if(destination===r.source||!r.done?.[destination]||r.cancelled?.includes(destination)||part!==amount||r.completedOn?.[destination]!==day)return;
     if((direction==='inflow'?destination:r.source)===account)matches.push({kind:'allocation-transfer',index,destination});
   });
 });
 return matches;
}

// Persistent reconciliation: only adds a movement identifier and a review receipt.
// The caller must commit both documents atomically with their observed revisions.
export function bankLinkCurrent(receipt, money) {
 if(!receipt || !['income','expense','transfer','allocation-transfer'].includes(receipt.kind))return false;
 const rows=receipt.kind==='expense'?money.expenses:receipt.kind==='transfer'?money.manualTransfers:money.entries;
 const records=(rows||[]).filter(r=>r.bankMovementId===receipt.movementId);
 if(records.length!==1)return false;
 const r=records[0];
 if(r.archived || money.removedAccounts?.includes(receipt.account) || money.accounts[receipt.account]!==receipt.bucketName)return false;
 const exact=bankMatches(receipt,money);
 return exact.some(m=>m.kind===receipt.kind&&rows[m.index]===r&&m.destination===receipt.destination);
}
export function linkBankExisting(doc,item,body,money,makeId) {
 if(![2,3].includes(money.smartSchema))throw Error('Update financial format before linking');
 const draft=bankDraft(item,body.transaction_id,money);
 const matches=bankMatches(draft,money);
 if(matches.length!==1)throw Error('Exactly one active financial movement is required');
 const m=matches[0];
 if(body.match?.kind!==m.kind||body.match?.index!==m.index||body.match?.destination!==m.destination)throw Error('Financial match changed');
 const rows=m.kind==='expense'?money.expenses:m.kind==='transfer'?money.manualTransfers:money.entries;
 const record=rows[m.index];
 const id=(record.bankMovementId||makeId()).toLowerCase();
 if(typeof id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error('Invalid movement identifier');
 const all=[...(money.entries||[]),...(money.expenses||[]),...(money.manualTransfers||[])];
 if(all.some(r=>r!==record&&typeof r.bankMovementId==='string'&&r.bankMovementId.toLowerCase()===id))throw Error('Duplicate movement identifier');
 const receipt={movementId:id,kind:m.kind,account:draft.account,bucketName:money.accounts[draft.account],day:draft.day,amount:draft.amount,direction:draft.direction,...(m.destination===undefined?{}:{destination:m.destination})};
 const leg=r=>r.kind==='income'||r.kind==='expense'?r.kind:r.kind+':'+(r.destination??'manual')+':'+r.direction;
 if(doc.items.some(i=>i.transactions?.some(t=>t.reconciliation&&leg(t.reconciliation)===leg(receipt)&&(t.reconciliation.movementId===id||['account','bucketName','day','amount','direction'].every(k=>t.reconciliation[k]===receipt[k])))))throw Error('Financial movement leg already linked');
 record.bankMovementId=id;money.smartSchema=3;
 const t=item.transactions.find(x=>x.transaction_id===body.transaction_id);
 t.reconciliation=receipt;t.decision='linked';
 return receipt;
}

// Read-only evidence, not an authorization to import or mark a transaction reconciled.
export function bankReviewHint(item,transactionId,money,today){
 const tx=item?.transactions?.find(t=>t.transaction_id===transactionId);
 if(!tx||item.status!=='connected'||tx.pending||tx.removed||tx.recorded||tx.reconciliation||['existing','ignore','changed','recorded','linked'].includes(tx.decision))return {kind:'skip'};
 const account=item.accounts?.find(a=>a.account_id===tx.account_id);
 if(account?.type!=='depository'||account.balances?.iso_currency_code!=='USD'||tx.iso_currency_code!=='USD')return {kind:'unsupported'};
 if(!Number.isInteger(account.bucket)||account.bucket<0||money.removedAccounts?.includes(account.bucket)||money.accounts[account.bucket]!==account.bucketName)return {kind:'unmapped'};
 let draft;
 try{draft=bankDraft(item,transactionId,money);}catch{return {kind:'unsupported'};}
 if(draft.day>today)return {kind:'future'};
 const matches=bankMatches(draft,money);
 if(matches.length>1)return {kind:'multiple',count:matches.length};
 if(matches.length===1)return {kind:'exact',movementKind:matches[0].kind};
 return {kind:draft.possibleDuplicate?'near':'none'};
}

// User-confirmed labels remain separate from the financial ledger and Plaid's original records.
// A remembered merchant is scoped to the same bank account and named bucket.
export const bankExpenseCategories=Object.freeze(['Comida y supermercado','Transporte','Vivienda y servicios','Salud','Compras personales','Suscripciones y entretenimiento','Negocio y materiales','Viajes','Deudas y quiebra','Contribuciones','Otros']);
const merchantKey=t=>typeof t?.merchant_name==='string'&&t.merchant_name.length<=160?t.merchant_name.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
const categoryArray=(doc,key)=>Array.isArray(doc?.[key])?doc[key]:[];
export function bankCategoryContext(item,t,money){
 if(!item||!t||item.status!=='connected'||t.pending||t.removed||t.iso_currency_code!=='USD'||typeof t.amount!=='number'||!Number.isFinite(t.amount)||t.amount<=0||typeof t.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(t.date))return null;
 const cents=Math.round(t.amount*100);
 if(!Number.isSafeInteger(cents)||cents<1||cents>100000000||Math.abs(t.amount*100-cents)>0.000001)return null;
 const date=new Date(t.date+'T00:00:00Z');
 if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==t.date)return null;
 const a=item.accounts?.find(x=>x.account_id===t.account_id),i=a?.bucket;
 if(a?.type!=='depository'||a.balances?.iso_currency_code!=='USD'||!Number.isInteger(i)||i<0||i>=money.accounts.length||money.removedAccounts?.includes(i)||money.accounts[i]!==a.bucketName||['managed','ivu','tax'].includes(money.smartFinance?.rules?.find(r=>r.account===i)?.role))return null;
 if([item.id,t.transaction_id,a.account_id].some(x=>typeof x!=='string'||!x||x.length>512))return null;
 const merchant=merchantKey(t);
 const scope=JSON.stringify([item.id,a.account_id,i,a.bucketName]);
 const key=JSON.stringify([item.id,t.transaction_id]);
 const fingerprint=JSON.stringify([scope,t.date,cents,merchant,String(t.name||'').slice(0,512)]);
 return {scope,key,fingerprint,merchant};
}
export function bankCategoryView(doc,context){
 if(!context)return {category:null,suggested:null};
 const label=categoryArray(doc,'category_labels').find(r=>r.key===context.key&&r.fingerprint===context.fingerprint&&bankExpenseCategories.includes(r.category));
 const rule=context.merchant?categoryArray(doc,'category_rules').find(r=>r.scope===context.scope&&r.merchant===context.merchant&&bankExpenseCategories.includes(r.category)):null;
 return {category:label?.category||null,suggested:rule?.category||null};
}
export function classifyBankCategory(doc,context,body){
 if(!context||body.fingerprint!==context.fingerprint||!(body.category===null||bankExpenseCategories.includes(body.category))||!['once','remember','forget'].includes(body.preference))throw Error('Invalid category or transaction changed');
 if(body.preference!=='once'&&!context.merchant)throw Error('Merchant unavailable for recurring preference');
 if(body.preference==='remember'&&body.category===null)throw Error('Choose a category to remember');
 const labels=categoryArray(doc,'category_labels').filter(r=>r.key!==context.key);
 let rules=categoryArray(doc,'category_rules');
 if(body.category!==null)labels.push({key:context.key,fingerprint:context.fingerprint,category:body.category});
 if(body.preference!=='once'){
  rules=rules.filter(r=>r.scope!==context.scope||r.merchant!==context.merchant);
  if(body.preference==='remember')rules.push({scope:context.scope,merchant:context.merchant,category:body.category});
 }
 if(labels.length>5000||rules.length>500)throw Error('Category capacity reached; remove an old label or preference');
 doc.category_labels=labels;doc.category_rules=rules;
}
