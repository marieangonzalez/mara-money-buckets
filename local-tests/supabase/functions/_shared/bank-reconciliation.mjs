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

// Both posted legs must uniquely match on the same day. Multi-day transfers remain suggestions.
export function bankTransferPlan(doc,money,itemId,txId,today,now=Date.now()){
 if(!['2','3'].includes(String(money.smartSchema))||!Array.isArray(doc.items))return null;
 const permitted=new Set(['income','responsibilities','personal','savings','other']);
 const candidate=(item,t)=>{
  if(item.status!=='connected'||!t||!Number.isFinite(Date.parse(item.synced_at))||Date.parse(item.synced_at)>now||now-Date.parse(item.synced_at)>86400000)return null;
  if(!/\b(transfer|transferencia|traspaso|xfer)\b/i.test(String(t.name||'').normalize('NFKC'))||t.date>today)return null;
  let d;try{d=bankDraft(item,t.transaction_id,money);}catch{return null;}
  const a=item.accounts.find(a=>a.account_id===t.account_id);
  if(a?.type!=='depository'||a.balances?.iso_currency_code!=='USD'||!permitted.has(money.smartFinance?.rules?.find(r=>r.account===d.account)?.role))return null;
  if(doc.items.flatMap(x=>(x.accounts||[]).filter(a=>a.bucket===d.account)).length!==1)return null;
  if(doc.items.some(x=>x.transactions?.some(r=>r.reconciliation&&r.transaction_id===t.transaction_id)))return null;
  if((money.bills||[]).some(b=>b.account===d.account&&b.amount===d.amount&&b.due&&Math.abs(Date.parse(b.due)-Date.parse(d.day))<=3*86400000))return null;
  if((money.billHistory||[]).some(b=>b.account===d.account&&b.amount===d.amount&&Math.abs(Date.parse(b.day)-Date.parse(d.day))<=3*86400000))return null;
  if(bankCategoryView(doc,bankCategoryContext(item,t,money)).category)return null;
  return {item,t,d};
 };
 const item=doc.items.find(x=>x.id===itemId),tx=item?.transactions?.find(t=>t.transaction_id===txId);
 if(!item||!tx)return null;
 const selected=candidate(item,tx);if(!selected)return null;
 const opposites=x=>doc.items.flatMap(i=>(i.transactions||[]).filter(t=>t.date===x.d.day&&typeof t.amount==='number'&&Math.abs(t.amount+x.t.amount)<0.000001).map(t=>candidate(i,t)).filter(y=>y&&y.d.account!==x.d.account&&y.d.direction!==x.d.direction&&y.d.amount===x.d.amount&&y.d.day===x.d.day));
 const matches=opposites(selected);if(matches.length!==1)return null;
 const other=matches[0],reverse=opposites(other);
 if(reverse.length!==1||reverse[0].item.id!==selected.item.id||reverse[0].t.transaction_id!==selected.t.transaction_id)return null;
 const out=selected.d.direction==='outflow'?selected:other,inc=selected.d.direction==='inflow'?selected:other;
 const om=bankMatches(out.d,money),im=bankMatches(inc.d,money);
 let index=null;
 if(om.length||im.length){
  if(om.length!==1||im.length!==1||om[0].kind!=='transfer'||im[0].kind!=='transfer'||om[0].index!==im[0].index)return null;
  index=om[0].index;const r=money.manualTransfers[index];
  if(r.bankMovementId||r.sharedId||r.archived)return null;
  const remaining={...money,manualTransfers:money.manualTransfers.filter((_,n)=>n!==index)};
  try{if(bankDraft(out.item,out.t.transaction_id,remaining).possibleDuplicate||bankDraft(inc.item,inc.t.transaction_id,remaining).possibleDuplicate)return null;}catch{return null;}
 }else if(out.d.possibleDuplicate||inc.d.possibleDuplicate)return null;
 const plan={kind:index===null?'new':'existing',index,source:out.d.account,destination:inc.d.account,day:out.d.day,amount:out.d.amount,outItem:out.item.id,outTx:out.t.transaction_id,inItem:inc.item.id,inTx:inc.t.transaction_id};
 return {...plan,signature:JSON.stringify(plan)};
}
export function confirmBankTransfer(doc,money,body,today,makeId,now=Date.now()){
 const plan=bankTransferPlan(doc,money,body.item_id,body.transaction_id,today,now);
 if(!plan||body.signature!==plan.signature)throw Error('Transfer match changed or ambiguous');
 const nextDoc=structuredClone(doc),nextMoney=structuredClone(money);
 let index=plan.index;
 if(index===null){
  if(nextMoney.manualTransfers.length>=100000)throw Error('Movement capacity reached');
  index=nextMoney.manualTransfers.length;
  nextMoney.manualTransfers.push({source:plan.source,destination:plan.destination,day:plan.day,amount:plan.amount,note:'Transferencia bancaria confirmada'});
 }
 for(const [itemId,transaction_id] of [[plan.outItem,plan.outTx],[plan.inItem,plan.inTx]]){
  linkBankExisting(nextDoc,nextDoc.items.find(x=>x.id===itemId),{transaction_id,match:{kind:'transfer',index}},nextMoney,makeId);
 }
 return {doc:nextDoc,money:nextMoney};
}

// Bank-only analysis. It deliberately does not merge bank debits with ledger expenses.
export function bankSpendingInsights(doc,money,today,now=Date.now()){
 const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 if(!validDay(today))throw Error('Invalid analysis date');
 const month=today.slice(0,7),end=Number(today.slice(8)),last=new Date(today+'T00:00:00Z');
 last.setUTCDate(1);last.setUTCMonth(last.getUTCMonth()-1);
 const prior=last.toISOString().slice(0,7);
 const lastPriorDay=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()+1,0)).getUTCDate();
 const matchedEnd=prior+'-'+String(Math.min(end,lastPriorDay)).padStart(2,'0');
 const current={classified:0,unclassified:0,excluded:0,byCategory:{},count:0,earliest:null};
 const previous={classified:0,unclassified:0,excluded:0,byCategory:{},count:0,earliest:null};
 const connected=(doc.items||[]).filter(i=>i.status==='connected'),seen=new Set(),merchants=new Map();
 let stale=0,linkedAccounts=0,unlinkedAccounts=0;
 for(const item of connected){
  const stamp=Date.parse(item.transactions_synced_at||item.synced_at);
  if(!Number.isFinite(stamp)||stamp>now||now-stamp>86400000)stale++;
  for(const a of item.accounts||[]){
   if(a.type!=='depository'||a.balances?.iso_currency_code!=='USD')continue;
   if(Number.isInteger(a.bucket)&&a.bucket>=0&&money.accounts[a.bucket]===a.bucketName&&!money.removedAccounts?.includes(a.bucket)&&!['managed','ivu','tax'].includes(money.smartFinance?.rules?.find(r=>r.account===a.bucket)?.role))linkedAccounts++;else unlinkedAccounts++;
  }
  for(const tx of item.transactions||[]){
   if(tx.pending||tx.removed||!validDay(tx.date)||tx.date>today||tx.iso_currency_code!=='USD'||typeof tx.amount!=='number'||!Number.isFinite(tx.amount)||tx.amount<=0)continue;
   const id=tx.transaction_id;if(typeof id!=='string'||!id||seen.has(id))continue;seen.add(id);
   const cents=Math.round(tx.amount*100);if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000||Math.abs(tx.amount*100-cents)>0.000001)continue;
   const period=tx.date.startsWith(month)?current:tx.date.startsWith(prior)&&tx.date<=matchedEnd?previous:null;
   if(period){period.earliest=period.earliest===null||tx.date<period.earliest?tx.date:period.earliest;period.count++;}
   const context=bankCategoryContext(item,tx,money);
   const transfer=tx.reconciliation&&['transfer','allocation-transfer'].includes(tx.reconciliation.kind)||/\b(transfer|transferencia|traspaso|xfer|credit card payment|card payment)\b/i.test(String(tx.name||'').normalize('NFKC'))||/TRANSFER_|LOAN_PAYMENTS_CREDIT_CARD_PAYMENT/.test(String(tx.personal_finance_category?.detailed||''));
   if(!context||transfer||['ignore','changed'].includes(tx.decision)){
    if(period)period.excluded+=cents;continue;
   }
   const category=bankCategoryView(doc,context).category;
   if(period){
    if(category){period.classified+=cents;period.byCategory[category]=(period.byCategory[category]||0)+cents;}
    else period.unclassified+=cents;
   }
   // Recurrence suggestions require three distinct, confirmed, similarly priced monthly debits.
   if(category&&context.merchant){
    const key=JSON.stringify([context.scope,context.merchant,category]),rows=merchants.get(key)||[];
    rows.push({day:tx.date,amount:cents,name:tx.merchant_name,category});merchants.set(key,rows);
   }
  }
 }
 const recurring=[];
 for(const rows of merchants.values()){
  rows.sort((a,b)=>a.day.localeCompare(b.day));
  const last3=rows.slice(-3);if(last3.length!==3||new Set(last3.map(r=>r.day.slice(0,7))).size!==3)continue;
  const gaps=last3.slice(1).map((r,i)=>(Date.parse(r.day)-Date.parse(last3[i].day))/86400000);
  const average=Math.round(last3.reduce((sum,r)=>sum+r.amount,0)/3);
  if(gaps.some(n=>n<25||n>35)||last3.some(r=>Math.abs(r.amount-average)>Math.max(100,average*.1))||(Date.parse(today)-Date.parse(last3[2].day))/86400000>40)continue;
  recurring.push({name:last3[2].name,category:last3[2].category,amount:average,lastDay:last3[2].day});
 }
 recurring.sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name));
 return {month,prior,matchedEnd,current,previous,stale,linkedAccounts,unlinkedAccounts,connected:connected.length,recurring:recurring.slice(0,5),recurringCount:recurring.length,delta:current.classified-previous.classified};
}

// Transaction-only refresh never claims a new live balance. Shared server/browser cooldown.
export const bankTransactionInterval=3600000;
export function bankTransactionDue(item,now=Date.now()){
 if(item?.status!=='connected'||!Number.isFinite(now))return false;
 const stamps=[item.synced_at,item.transactions_synced_at,item.transactions_attempt_at].filter(x=>x!==null&&x!==undefined);
 if(stamps.some(x=>typeof x!=='string'||!Number.isFinite(Date.parse(x))||Date.parse(x)>now))return false;
 return !stamps.length||now-Math.max(...stamps.map(x=>Date.parse(x)))>=bankTransactionInterval;
}

async function bankPaymentMovementId(transactionId){
 if(typeof transactionId!=='string'||!transactionId||transactionId.length>512)throw Error('Movimiento bancario inválido.');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('msb:bill-payment:v1:'+transactionId));
 const bytes=new Uint8Array(digest).slice(0,16);bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}

const paymentDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='2000-01-01'&&value<='2199-12-31'&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
function paymentNextDue(b){
 if(b.frequency==='once')return null;
 const days={weekly:7,biweekly:14}[b.frequency],months={monthly:1,quarterly:3,yearly:12}[b.frequency];
 const d=new Date(b.due+'T00:00:00Z');
 if(days)d.setUTCDate(d.getUTCDate()+days);
 else if(months&&Number.isInteger(b.anchor)&&b.anchor>=1&&b.anchor<=31){
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
  d.setUTCDate(Math.min(b.anchor,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 }else throw Error('Invalid payment frequency');
 const next=d.toISOString().slice(0,10);
 if(!paymentDay(next)||next<=b.due)throw Error('Invalid next due date');return next;
}
export const bankPaymentSignature=p=>p?JSON.stringify([p.kind,p.billId,p.name,p.due,p.day,p.account,p.amount,p.id,p.index]):'';
export function bankPilotToday(now=Date.now()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
 const part=k=>parts.find(p=>p.type===k).value;return part('year')+'-'+part('month')+'-'+part('day');
}
// Validate the payment on both client and server. The server is the only writer.
export async function bankPaymentPlan(doc,data,itemId,txId,day,now=Date.now()){
 if(!globalThis.crypto?.subtle||!paymentDay(day)||![2,3].includes(data.smartSchema)||!Array.isArray(doc.items))return null;
 const item=doc.items.find(i=>i.id===itemId),t=item?.transactions?.find(t=>t.transaction_id===txId);
 if(!item||!t||item.status!=='connected'||!(t.amount>0))return null;
 const stamp=Date.parse(item.transactions_synced_at||item.synced_at);
 if(!Number.isFinite(stamp)||stamp>now||now-stamp>86400000)return null;
 let draft;try{draft=bankDraft(item,t.transaction_id,data);}catch{return null;}
 if(draft.direction!=='outflow'||!paymentDay(draft.day)||draft.day>day)return null;
 const account=draft.account,a=item.accounts.find(a=>a.account_id===t.account_id);
 if(a?.type!=='depository'||a.balances?.iso_currency_code!=='USD'||data.smartFinance?.rules?.find(r=>r.account===account)?.role!=='responsibilities')return null;
 if(doc.items.flatMap(x=>(x.accounts||[]).filter(a=>a.bucket===account)).length!==1)return null;
 const words=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const description=words([t.name,t.merchant_name].filter(Boolean).join(' '));
 if(/\b(transfer|transferencia|traspaso|xfer)\b/.test(description))return null;
 const near=(a,b)=>paymentDay(a)&&paymentDay(b)&&Math.abs(Date.parse(a)-Date.parse(b))<=3*86400000;
 const history=data.billHistory||[];
 if(history.some(b=>b.account===account&&b.amount===draft.amount&&near(b.day,draft.day)))return null;
 const candidates=(data.bills||[]).filter(b=>b.account===account&&b.amount===draft.amount&&near(b.due,draft.day));
 if(candidates.length!==1)return null;
 const bill=candidates[0],key=words(bill.name);
 if(key.length<3||!(' '+description+' ').includes(' '+key+' '))return null;
 if(bill.lastPaid?.due>=bill.due||history.some(p=>p.id===bill.id&&p.due>=bill.due)||history.length>=20000)return null;
 const id=await bankPaymentMovementId(t.transaction_id);
 if([...(data.entries||[]),...(data.expenses||[]),...(data.manualTransfers||[])].some(r=>r.bankMovementId===id))return null;
 const matches=bankMatches(draft,data);let index=null,expenses=data.expenses||[];
 if(matches.length){
  if(matches.length!==1||matches[0].kind!=='expense')return null;
  index=matches[0].index;const e=expenses[index];
  if(!e||e.bankMovementId||e.shared||e.ivuPayment||e.stock||e.businessExpense)return null;
  try{if(bankDraft(item,t.transaction_id,{...data,expenses:expenses.filter((_,n)=>n!==index)}).possibleDuplicate)return null;}catch{return null;}
  expenses=expenses.map((e,n)=>n===index?{...e,bankMovementId:id}:e);
 }else{
  if(draft.possibleDuplicate||expenses.length>=100000)return null;
  const category=bankCategoryView(doc,bankCategoryContext(item,t,data)).category||bill.category;
  expenses=[...expenses,{day:draft.day,account,amount:draft.amount,note:('Pago de '+bill.name).slice(0,120),bankMovementId:id,...(bankExpenseCategories.includes(category)?{category}:{})}];
 }
 let due;try{due=paymentNextDue(bill);}catch{return null;}
 const paid={...bill,due,lastPaid:{due:bill.due,day:draft.day}};
 const record={id:bill.id,name:bill.name,category:bill.category||'',account,amount:bill.amount,due:bill.due,day:draft.day,schedule:{frequency:bill.frequency,anchor:bill.anchor}};
 const next={...data,version:2,smartSchema:3,bills:data.bills.map(b=>b.id===bill.id?paid:b),billHistory:[...history,record],expenses};
 return {kind:index===null?'new':'existing',billId:bill.id,name:bill.name,due:bill.due,day:draft.day,account,amount:draft.amount,id,index,next};
}
export async function confirmBankPayment(doc,money,body,today,now=Date.now()){
 const plan=await bankPaymentPlan(doc,money,body.item_id,body.transaction_id,today,now);
 if(!plan||body.signature!==bankPaymentSignature(plan))throw Error('Payment match changed or ambiguous');
 const nextDoc=structuredClone(doc),nextMoney=structuredClone(plan.next);
 const index=plan.index===null?nextMoney.expenses.length-1:plan.index;
 linkBankExisting(nextDoc,nextDoc.items.find(i=>i.id===body.item_id),{transaction_id:body.transaction_id,match:{kind:'expense',index}},nextMoney,()=>plan.id);
 return {doc:nextDoc,money:nextMoney};
}
