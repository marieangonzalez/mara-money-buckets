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
// A grouped receipt refers to the original income records, not a new transfer.
export function bankGroupReceiptCurrent(receipt,money){
 if(!receipt||receipt.kind!=='allocation-group'||!['inflow','outflow'].includes(receipt.direction)||!Array.isArray(receipt.members)||receipt.members.length<2||receipt.members.length>25||receipt.movementId!==receipt.members[0]?.movementId||receipt.source===receipt.destination||receipt.account!==(receipt.direction==='inflow'?receipt.destination:receipt.source)||money.accounts[receipt.account]!==receipt.bucketName||money.removedAccounts?.includes(receipt.source)||money.removedAccounts?.includes(receipt.destination))return false;
 const ids=new Set();let total=0;
 for(const member of receipt.members){
  if(!member||typeof member.movementId!=='string'||ids.has(member.movementId)||!Number.isSafeInteger(member.amount)||member.amount<=0)return false;
  ids.add(member.movementId);total+=member.amount;
  const matches=money.entries.filter(r=>r.bankMovementId===member.movementId);
  if(matches.length!==1)return false;
  const r=matches[0];
  if(r.archived||r.external||r.ivu||r.day!==receipt.incomeDay||r.source!==receipt.source||r.parts?.[receipt.destination]!==member.amount||!r.done?.[receipt.destination]||r.cancelled?.includes(receipt.destination)||r.completedOn?.[receipt.destination]!==receipt.day)return false;
 }
 return total===receipt.amount;
}
const bankReceipts=doc=>doc.items.flatMap(i=>(i.transactions||[]).flatMap(t=>[t.reconciliation,...(t.reconciliationHistory||[])].filter(Boolean)));
const groupContains=(receipt,id,destination)=>receipt.kind==='allocation-group'&&receipt.destination===destination&&receipt.members?.some(m=>m.movementId===id);
export function bankLinkCurrent(receipt, money) {
 if(receipt?.kind==='allocation-group')return bankGroupReceiptCurrent(receipt,money);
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
 if(m.kind==='allocation-transfer'&&bankReceipts(doc).some(r=>groupContains(r,id,m.destination)))throw Error('Este reparto ya forma parte de una conciliación agrupada.');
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


// Suggestions only: calendar payments are not ledger expenses; opposite bank legs
// are not proof of a transfer. Do not mark a bill paid or create a movement here.
export function bankPlanningHints(item,transactionId,money,items,today){
 const baseline=bankReviewHint(item,transactionId,money,today);
 if(!['none','near','exact','multiple'].includes(baseline.kind))return {bills:[],paid:[],transfers:[],category:null};
 const draft=bankDraft(item,transactionId,money),tx=item.transactions.find(t=>t.transaction_id===transactionId);
 const dateDistance=(a,b)=>Math.abs(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
 const own=i=>!money.removedAccounts?.includes(i)&&!money.smartFinance?.rules?.some(r=>r.account===i&&['managed','ivu'].includes(r.role));
 const safeDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'));
 const empty={bills:[],paid:[],transfers:[],category:null};
 if(!own(draft.account))return empty;
 const label=v=>typeof v==='string'?v.slice(0,100):'';
 const bills=[],paid=[],transfers=[];
 if(draft.direction==='outflow'){
  for(const b of money.bills||[])if(b.account===draft.account&&b.amount-(b.paidTowardDue||0)===draft.amount&&safeDay(b.due)&&dateDistance(b.due,draft.day)<=7)bills.push({id:b.id,name:label(b.name),day:b.due});
  for(const b of money.billHistory||[])if(b.account===draft.account&&b.amount===draft.amount&&safeDay(b.day)&&dateDistance(b.day,draft.day)<=3)paid.push({id:b.id,name:label(b.name),day:b.day});
 }
 for(const other of items||[]){
  if(other.status!=='connected')continue;
  for(const t of other.transactions||[]){
   if((other.id===item.id&&t.transaction_id===transactionId)||t.pending||t.removed||t.recorded||t.reconciliation||['existing','ignore','changed','recorded','linked'].includes(t.decision)||!safeDay(t.date)||t.date>today||dateDistance(t.date,draft.day)>3||t.iso_currency_code!=='USD'||typeof t.amount!=='number'||!Number.isFinite(t.amount)||Math.abs(t.amount+tx.amount)>0.000001)continue;
   const a=other.accounts?.find(a=>a.account_id===t.account_id);
   if(a?.type!=='depository'||a.balances?.iso_currency_code!=='USD'||!Number.isInteger(a.bucket)||a.bucket<0||a.bucket>=money.accounts.length||a.bucket===draft.account||!own(a.bucket)||a.bucketName!==money.accounts[a.bucket])continue;
   // A duplicate or ambiguous mapping cannot be used as evidence.
   if((items||[]).flatMap(i=>(i.accounts||[]).filter(x=>x.bucket===a.bucket)).length!==1)continue;
   transfers.push({account:a.bucket,day:t.date});
   if(transfers.length>=10)break;
  }
  if(transfers.length>=10)break;
 }
 const categories={FOOD_AND_DRINK:'Comida y restaurantes',TRANSPORTATION:'Transporte',GENERAL_MERCHANDISE:'Compras',RENT_AND_UTILITIES:'Vivienda y servicios',MEDICAL:'Salud',ENTERTAINMENT:'Entretenimiento',TRANSFER_IN:'Posible transferencia entrante',TRANSFER_OUT:'Posible transferencia saliente',LOAN_PAYMENTS:'Pago de préstamo o tarjeta'};
 return {bills:bills.slice(0,10),paid:paid.slice(0,10),transfers,category:categories[tx.personal_finance_category?.primary]||null};
}

// A payment processor name describes the source of an inflow, not the
// purpose of the account receiving it. Never infer business income from
// generic ATH Móvil, ATM/POS, a debit, or a fuzzy merchant match.
const businessProcessorNames=['ath movil business','glossgenius'];
export function bankBusinessSource(tx){
 if(!tx||typeof tx.amount!=='number'||!Number.isFinite(tx.amount)||tx.amount>=0)return null;
 const normalize=v=>typeof v==='string'?v.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase():'';
 return [normalize(tx.merchant_name),normalize(tx.name)].find(name=>businessProcessorNames.includes(name))||null;
}

// ATM/POS credits can be cash sales or transfers. Never infer their purpose,
// learn a merchant rule, or prepare them in a batch based on this description.
export function bankAmbiguousDeposit(tx){
 return Boolean(tx&&typeof tx.amount==='number'&&Number.isFinite(tx.amount)&&tx.amount<0&&[tx.name,tx.merchant_name].some(v=>typeof v==='string'&&v.normalize('NFKC').trim().replace(/\s*\/\s*/g,'/').toUpperCase()==='ATM/POS'));
}

// Atomic, user-approved quick review. Input is a list of explicit bank IDs;
// the server reconstructs every financial record from its own documents.
// Known same-value payments may coexist only when earlier records retain
// a valid receipt for a DIFFERENT bank transaction.
export function bankQuickPlan(doc,money,selections,today,makeId,adaptiveEntry=null){
 if(![2,3].includes(money.smartSchema)||!money.smartFinance||!Array.isArray(selections)||selections.length<1||selections.length>25)throw Error('Configura tu perfil y selecciona entre 1 y 25 movimientos.');
 const clone=v=>JSON.parse(JSON.stringify(v)),next=clone(money),bank=clone(doc),seen=new Set(),rows=[];
 const eligibleRoles=['income','responsibilities','personal','other'];
 const validReceipt=(t,record,kind)=>t.decision==='linked'&&!t.removed&&!t.pending&&t.reconciliation?.kind===kind&&t.reconciliation.movementId===record.bankMovementId&&bankLinkCurrent(t.reconciliation,next);
 for(const request of selections){
  if(!request||!['sale','income','expense'].includes(request.kind)||typeof request.item_id!=='string'||typeof request.transaction_id!=='string')throw Error('Clasificación inválida.');
  const key=JSON.stringify([request.item_id,request.transaction_id]);if(seen.has(key))throw Error('Movimiento repetido en la selección.');seen.add(key);
  const item=bank.items.find(i=>i.id===request.item_id),tx=item?.transactions?.find(t=>t.transaction_id===request.transaction_id);
  const draft=bankDraft(item,request.transaction_id,next),a=item.accounts.find(a=>a.account_id===tx.account_id);
  if(a.type!=='depository'||a.balances?.iso_currency_code!=='USD'||bank.items.flatMap(i=>(i.accounts||[]).filter(x=>x.bucket===draft.account)).length!==1||draft.day>today)throw Error('Vínculo o fecha bancaria requiere revisión.');
  const role=next.smartFinance.rules.find(r=>r.account===draft.account)?.role;
  const ambiguousDeposit=bankAmbiguousDeposit(tx),manualDeposit=request.manualDeposit==='client_payment';
  // The opt-in is single-transaction, inbound ATM/POS, business bucket only.
  // No automatic rule, bulk selection or arbitrary transfer-category override.
  if(request.manualDeposit!==undefined&&!manualDeposit||manualDeposit&&(!ambiguousDeposit||request.kind!=='sale'||selections.length!==1||role!=='income')||ambiguousDeposit&&!manualDeposit)throw Error('Este depósito requiere confirmar individualmente si es un cobro de clientas o una transferencia propia.');
  if(!eligibleRoles.includes(role)||request.kind==='sale'&&role!=='income'&&!bankBusinessSource(tx)||(request.kind==='expense')!==(draft.direction==='outflow'))throw Error('El propósito de esta cuenta requiere un formulario especializado.');
  const kind=request.kind==='expense'?'expense':'income',collection=kind==='expense'?'expenses':'entries';
  if(request.mode!==undefined&&!['split','adaptive'].includes(request.mode)||kind==='expense'&&request.mode!==undefined)throw Error('Reparto inválido.');
  const adaptive=request.mode==='adaptive';
  if(adaptive&&(draft.day!==today||typeof adaptiveEntry!=='function'))throw Error('El reparto inteligente está disponible para ingresos de hoy.');
  if(next[collection].length>=100000)throw Error('Límite de movimientos alcanzado.');
  // Exclude only amounts of already verified same-direction records; keep
  // all split-transfer legs, unrelated expenses and manual transfers intact.
  const receipts=bank.items.flatMap(i=>i.transactions||[]);
  const comparison={...next,[collection]:next[collection].map(r=>r.bankMovementId&&receipts.some(t=>t.transaction_id!==tx.transaction_id&&validReceipt(t,r,kind))?{...r,amount:0}:r)};
  const evidence=bankDraft(item,request.transaction_id,comparison);
  const hints=bankPlanningHints(item,request.transaction_id,comparison,bank.items,today);
  const possibleBusinessDuplicate=Boolean((manualDeposit||bankBusinessSource(tx))&&comparison.entries.some(r=>!r.archived&&r.businessSale&&r.amount===draft.amount&&Math.abs(Date.parse(r.day)-Date.parse(draft.day))<=3*86400000));
  const primary=tx.personal_finance_category?.primary;
  const protectedCategory=['TRANSFER_IN','TRANSFER_OUT','LOAN_PAYMENTS'].includes(primary)&&!(manualDeposit&&primary==='TRANSFER_IN');
  if(evidence.possibleDuplicate||possibleBusinessDuplicate||hints.transfers.length||hints.bills.length||hints.paid.length||protectedCategory)throw Error('Posible duplicado, transferencia o pago de responsabilidad. Revisa individualmente.');
  // Refuse an orphaned/changed receipt for the same financial facts. Valid
  // receipts for separate, explicitly selected bank IDs are not duplicates.
  if(receipts.some(t=>t.reconciliation&&t.reconciliation.account===draft.account&&t.reconciliation.day===draft.day&&t.reconciliation.amount===draft.amount&&t.reconciliation.direction===draft.direction&&!next[collection].some(r=>r.bankMovementId===t.reconciliation.movementId&&validReceipt(t,r,kind))))throw Error('Existe un vínculo anterior que requiere revisión.');
  let record,parts=null;
  if(kind==='income'){
   const rates=draft.day>='2026-11-28'&&next.nextRates?next.nextRates:next.rates;
   if(!Array.isArray(rates)||rates.length!==next.accounts.length||rates.some((v,i)=>!Number.isInteger(v)||v<0||v>10000||v>0&&(next.removedAccounts?.includes(i)||next.smartFinance.rules.some(r=>r.account===i&&['managed','ivu'].includes(r.role))))||rates.reduce((a,b)=>a+b,0)!==10000)throw Error('Revisa tus porcentajes antes de repartir.');
   if(adaptive){record=adaptiveEntry(next,draft);parts=record.parts;if(record.source!==draft.account||record.amount!==draft.amount||record.day!==draft.day||!record.adaptive)throw Error('Reparto inteligente inválido.');if(request.kind==='sale')record.businessSale=true;}else{
   const scaled=rates.map(r=>r*draft.amount);parts=scaled.map(v=>Math.floor(v/10000));
   const order=parts.map((_,i)=>i).sort((a,b)=>scaled[b]%10000-scaled[a]%10000||a-b);
   for(const i of order.slice(0,draft.amount-parts.reduce((a,b)=>a+b,0)))parts[i]++;
   record={day:draft.day,amount:draft.amount,source:draft.account,rates:[...rates],parts,done:rates.map(()=>false),...(request.kind==='sale'?{businessSale:true}:{})};
   }
  }else{
   const categories=['Comida y supermercado','Transporte','Vivienda y servicios','Salud','Compras personales','Suscripciones y entretenimiento','Negocio y materiales','Viajes','Deudas y quiebra','Contribuciones','Otros'];
   if(!categories.includes(request.category))throw Error('Selecciona una categoría de gasto.');
   record={day:draft.day,amount:draft.amount,account:draft.account,note:String(tx.merchant_name||tx.name||'Movimiento bancario').slice(0,120),category:request.category};
  }
  const preview={account:draft.account,day:draft.day,amount:draft.amount,kind:request.kind,category:request.category??null,parts,...(adaptive?{mode:'adaptive'}:{}),...(manualDeposit?{manualDeposit:'client_payment'}:{})};
  if(request.expected&&JSON.stringify(request.expected)!==JSON.stringify(preview))throw Error('Los datos del movimiento o reparto cambiaron.');
  const id=makeId();if(typeof id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||[...next.entries,...next.expenses,...next.manualTransfers].some(r=>r.bankMovementId===id))throw Error('Identificador de movimiento inválido.');
  record.bankMovementId=id;next[collection].push(record);next.smartSchema=3;
  tx.reconciliation={movementId:id,kind,account:draft.account,bucketName:next.accounts[draft.account],day:draft.day,amount:draft.amount,direction:draft.direction};tx.decision='linked';
  rows.push(preview);
 }
 return {money:next,doc:bank,rows};
}

// Learn suggestions only from still-valid, user-confirmed records on the same
// mapped bank account. Never infer a payer from generic deposit descriptions.
export function bankLearnedSuggestion(doc,itemId,transactionId,money,today){
 const item=doc.items.find(i=>i.id===itemId),tx=item?.transactions?.find(t=>t.transaction_id===transactionId);
 if(!tx||bankAmbiguousDeposit(tx)||bankReviewHint(item,transactionId,money,today).kind!=='none')return null;
 const draft=bankDraft(item,transactionId,money);
 const merchant=t=>bankBusinessSource(t)||(typeof t.merchant_name==='string'?t.merchant_name.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'');
 const name=merchant(tx);
 if(name.length<3||name.length>100||!bankBusinessSource(tx)&&/^(transfer|transferencia|deposit|depósito|deposito|payment|pago|cash|efectivo|ach|mobile deposit|atm|unknown|desconocido|p2p|zelle|ath móvil|ath movil|venmo|paypal|cash app)(\s|$)/i.test(name))return null;
 const hints=bankPlanningHints(item,transactionId,money,doc.items,today);
 if(hints.bills.length||hints.paid.length||hints.transfers.length||['TRANSFER_IN','TRANSFER_OUT','LOAN_PAYMENTS'].includes(tx.personal_finance_category?.primary))return null;
 const candidates=item.transactions.filter(t=>t.transaction_id!==transactionId&&t.account_id===tx.account_id&&merchant(t)===name&&Math.sign(t.amount)===Math.sign(tx.amount)&&t.iso_currency_code==='USD'&&!t.pending&&!t.removed&&typeof t.date==='string'&&t.date<draft.day&&Date.parse(draft.day)-Date.parse(t.date)<=90*86400000);
 const choices=[],ids=new Set(),days=new Set();
 for(const t of candidates){
  if(t.decision==='ignore'||t.decision==='changed'||t.reconciliationHistory?.length)return null;
  if(t.decision!=='linked')continue;
  const receipt=t.reconciliation;
  if(!receipt||receipt.account!==draft.account||receipt.direction!==draft.direction||receipt.day!==t.date||receipt.amount!==Math.round(Math.abs(t.amount)*100)||!bankLinkCurrent(receipt,money))return null;
  if(ids.has(receipt.movementId))return null;
  ids.add(receipt.movementId);
  let choice;
  if(receipt.kind==='income'){
   const record=money.entries.find(r=>r.bankMovementId===receipt.movementId);
   if(record.external||record.ivu||record.invoiceId)return null;
   choice={kind:record.businessSale?'sale':'income'};
  }else if(receipt.kind==='expense'){
   const record=money.expenses.find(r=>r.bankMovementId===receipt.movementId);
   if(record.shared||record.ivuPayment||record.stock||record.businessExpense||!record.category||['Deudas y quiebra','Contribuciones'].includes(record.category))return null;
   choice={kind:'expense',category:record.category};
  }else return null;
  days.add(t.date);choices.push(choice);
 }
 if(days.size<2||choices.some(c=>JSON.stringify(c)!==JSON.stringify(choices[0])))return null;
 return {...choices[0],count:choices.length};
}


// Explicit user rules are suggestions, not bank instructions. Scope a rule
// to the exact institution item, account, bucket, direction and merchant.
export function bankMerchantRuleKey(item,transactionId,money,items,today){
 const tx=item?.transactions?.find(t=>t.transaction_id===transactionId);
 if(!tx||bankAmbiguousDeposit(tx)||bankReviewHint(item,transactionId,money,today).kind!=='none')return null;
 const draft=bankDraft(item,transactionId,money);
 const merchant=bankBusinessSource(tx)||(typeof tx.merchant_name==='string'?tx.merchant_name.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'');
 if(merchant.length<3||merchant.length>100||!bankBusinessSource(tx)&&/^(transfer|transferencia|deposit|depósito|deposito|payment|pago|cash|efectivo|ach|mobile deposit|atm|unknown|desconocido|p2p|zelle|ath móvil|ath movil|venmo|paypal|cash app)(\s|$)/i.test(merchant))return null;
 if(['TRANSFER_IN','TRANSFER_OUT','LOAN_PAYMENTS'].includes(tx.personal_finance_category?.primary))return null;
 const hints=bankPlanningHints(item,transactionId,money,items,today);
 if(hints.bills.length||hints.paid.length||hints.transfers.length)return null;
 if(!['income','responsibilities','personal','other'].includes(money.smartFinance?.rules?.find(r=>r.account===draft.account)?.role))return null;
 if(items.flatMap(i=>(i.accounts||[]).filter(a=>a.bucket===draft.account)).length!==1)return null;
 if(typeof item.id!=='string'||typeof tx.account_id!=='string')return null;
 return JSON.stringify([item.id,tx.account_id,draft.account,money.accounts[draft.account],draft.direction,merchant]);
}


// Cloud rule edits affect only the caller's banking metadata. Compare the
// previous value so that another device cannot silently overwrite a rule.
export function updateBankMerchantRule(doc,money,request,today){
 const existing=doc.merchant_rules??[];
 if(!Array.isArray(existing)||existing.length>100||!request||typeof request.key!=='string'||request.key.length>1000)throw Error('Regla inválida.');
 let p;try{p=JSON.parse(request.key);}catch{throw Error('Regla inválida.');}
 if(!Array.isArray(p)||p.length!==6||typeof p[0]!=='string'||typeof p[1]!=='string'||!Number.isInteger(p[2])||p[2]<0||typeof p[3]!=='string'||!['inflow','outflow'].includes(p[4])||typeof p[5]!=='string'||p[5].length<3||p[5].length>100||JSON.stringify(p)!==request.key)throw Error('Regla inválida.');
 const previous=existing.find(r=>r.key===request.key)||null;
 const same=(a,b)=>a===null&&b===null||!!a&&!!b&&a.kind===b.kind&&(a.category??null)===(b.category??null);
 if(request.expected===undefined||!same(previous,request.expected))throw Error('La regla cambió en otro dispositivo. Actualiza antes de editar.');
 if(request.choice===null){
  if(!previous)throw Error('La regla ya no existe.');
  return existing.filter(r=>r.key!==request.key);
 }
 const c=request.choice;
 const categories=['Comida y supermercado','Transporte','Vivienda y servicios','Salud','Compras personales','Suscripciones y entretenimiento','Negocio y materiales','Viajes','Deudas y quiebra','Contribuciones','Otros'];
 if(!c||!['sale','income','expense'].includes(c.kind)||(p[4]==='outflow')!==(c.kind==='expense')||c.kind==='expense'&&!categories.includes(c.category)||c.kind!=='expense'&&c.category!==undefined)throw Error('Clasificación inválida.');
 const item=doc.items.find(i=>i.id===p[0]),account=item?.accounts?.find(a=>a.account_id===p[1]);
 const role=money.smartFinance?.rules?.find(r=>r.account===p[2])?.role;
 if(item?.status!=='connected'||account?.bucket!==p[2]||account.bucketName!==p[3]||money.accounts[p[2]]!==p[3]||money.removedAccounts?.includes(p[2])||!['income','responsibilities','personal','other'].includes(role)||c.kind==='sale'&&role!=='income'&&!businessProcessorNames.includes(p[5]))throw Error('La cuenta requiere revisión.');
 if(!previous){
  if(existing.length>=100)throw Error('Límite de reglas alcanzado.');
  if(typeof request.transaction_id!=='string'||bankMerchantRuleKey(item,request.transaction_id,money,doc.items,today)!==request.key)throw Error('El movimiento no admite esta regla.');
 }
 return [...existing.filter(r=>r.key!==request.key),{key:request.key,kind:c.kind,...(c.kind==='expense'?{category:c.category}:{})}];
}


// Build the exact same calendar preview on client and server. Only commit
// the returned financial document and bank receipt together via the RPC.
export function bankCalendarPlan(doc,money,request,today,makeId,calendarProposal){
 if(![2,3].includes(money.smartSchema)||typeof calendarProposal!=='function'||!request||typeof request.item_id!=='string'||typeof request.transaction_id!=='string')throw Error('Revisión de calendario inválida.');
 const bank=JSON.parse(JSON.stringify(doc)),financial=JSON.parse(JSON.stringify(money));
 const item=bank.items.find(i=>i.id===request.item_id);
 const draft=bankDraft(item,request.transaction_id,financial);
 const tx=item.transactions.find(t=>t.transaction_id===request.transaction_id),a=item.accounts.find(a=>a.account_id===tx.account_id);
 if(a.type!=='depository'||a.balances?.iso_currency_code!=='USD'||bank.items.flatMap(i=>(i.accounts||[]).filter(x=>x.bucket===draft.account)).length!==1||draft.day>today||['TRANSFER_IN','TRANSFER_OUT','LOAN_PAYMENTS'].includes(tx.personal_finance_category?.primary))throw Error('Vínculo, fecha o tipo de pago requiere revisión especializada.');
 const hints=bankPlanningHints(item,draft.transactionId,financial,bank.items,today);
 const matches=bankMatches(draft,financial);
 const proposal=calendarProposal(financial,draft,hints,matches,today);
 const special=['Negocio y materiales','Deudas y quiebra','Contribuciones'];
 const expense=proposal.created?proposal.next.expenses.at(-1):proposal.next.expenses[matches[0].index];
 if(!expense||expense.businessExpense||expense.stock||expense.shared||expense.ivuPayment||special.includes(expense.category)||special.includes(proposal.bill.category)||proposal.bill.id.startsWith('payroll-'))throw Error('Este pago requiere un formulario especializado.');
 const preview={billId:proposal.bill.id,billName:proposal.bill.name,due:proposal.bill.due,day:draft.day,amount:draft.amount,account:draft.account,created:proposal.created,nextDue:proposal.next.bills.find(b=>b.id===proposal.bill.id).due,category:expense.category??''};
 if(request.expected!==undefined&&JSON.stringify(request.expected)!==JSON.stringify(preview))throw Error('La responsabilidad o el gasto cambió. Revisa nuevamente.');
 const index=proposal.created?proposal.next.expenses.length-1:matches[0].index;
 const receipt=linkBankExisting(bank,item,{transaction_id:draft.transactionId,match:{kind:'expense',index}},proposal.next,makeId);
 return {doc:bank,money:proposal.next,preview,receipt};
}


// A transfer is a two-sided movement of existing money. Only exact,
// reciprocal, recently synchronized pairs with explicit transfer evidence
// qualify; no provider payment or transfer API is called.
export function bankTransferPlan(doc,money,request,today,makeId,now=Date.now()){
 if(![2,3].includes(money.smartSchema)||!request||typeof request.item_id!=='string'||typeof request.transaction_id!=='string')throw Error('Revisión de transferencia inválida.');
 const clone=v=>JSON.parse(JSON.stringify(v)),bank=clone(doc),financial=clone(money);
 const roles=['income','responsibilities','personal','savings','other'];
 const candidate=(item,t)=>{
  if(item.status!=='connected'||!t||t.reconciliationHistory?.some(r=>r.kind==='allocation-group'))return null;
  const stamp=Date.parse(Object.hasOwn(item,'transactions_synced_at')?item.transactions_synced_at:item.synced_at);
  if(!Number.isFinite(stamp)||stamp>now||now-stamp>86400000||t.date>today)return null;
  const primary=t.personal_finance_category?.primary;
  if(primary==='LOAN_PAYMENTS'||primary==='TRANSFER_IN'&&t.amount>0||primary==='TRANSFER_OUT'&&t.amount<0)return null;
  if(!['TRANSFER_IN','TRANSFER_OUT'].includes(primary)&&!/\b(transfer|transferencia|traspaso|xfer)\b/i.test(String(t.name||'').normalize('NFKC')))return null;
  let d;try{d=bankDraft(item,t.transaction_id,financial);}catch{return null;}
  const a=item.accounts.find(a=>a.account_id===t.account_id);
  if(a?.type!=='depository'||a.balances?.iso_currency_code!=='USD'||!roles.includes(financial.smartFinance?.rules?.find(r=>r.account===d.account)?.role))return null;
  if(bank.items.flatMap(i=>(i.accounts||[]).filter(x=>x.bucket===d.account)).length!==1)return null;
  const near=(day,n)=>day&&Math.abs(Date.parse(day)-Date.parse(d.day))<=n*86400000;
  if(financial.bills?.some(b=>b.account===d.account&&b.amount-(b.paidTowardDue||0)===d.amount&&near(b.due,7))||financial.billHistory?.some(b=>b.account===d.account&&b.amount===d.amount&&near(b.day,3)))return null;
  return {item,t,d};
 };
 const item=bank.items.find(i=>i.id===request.item_id),tx=item?.transactions?.find(t=>t.transaction_id===request.transaction_id);
 const selected=item&&candidate(item,tx);
 if(!selected)throw Error('Movimiento no elegible para conciliar una transferencia.');
 const pool=bank.items.flatMap(i=>(i.transactions||[]).map(t=>candidate(i,t)).filter(Boolean));
 const opposite=x=>pool.filter(y=>y.d.account!==x.d.account&&y.d.direction!==x.d.direction&&y.d.day===x.d.day&&y.d.amount===x.d.amount);
 const choices=opposite(selected),other=choices[0];
 if(choices.length!==1||opposite(other).length!==1)throw Error('La transferencia no tiene una contraparte única.');
 const out=selected.d.direction==='outflow'?selected:other,inc=selected.d.direction==='inflow'?selected:other;
 const source=out.d.account,destination=inc.d.account,day=out.d.day,amount=out.d.amount;
 const om=bankMatches(out.d,financial),im=bankMatches(inc.d,financial);
 const relevant=financial.entries.flatMap((r,index)=>!r.archived&&!r.external&&!r.ivu&&!r.cancelled?.includes(destination)&&r.source===source&&Number.isSafeInteger(r.parts?.[destination])&&r.parts[destination]>0&&r.parts[destination]<=amount&&r.day<=day&&Date.parse(day)-Date.parse(r.day)<=3*86400000?[index]:[]);
 const pending=relevant.filter(i=>!financial.entries[i].done?.[destination]&&financial.entries[i].parts[destination]===amount);
 const byDay=new Map();
 for(const i of relevant){
  const r=financial.entries[i];
  if(!byDay.has(r.day))byDay.set(r.day,[]);
  byDay.get(r.day).push(i);
 }
 const completedGroups=[...byDay.values()].filter(indices=>indices.length>=2&&indices.every(i=>financial.entries[i].done?.[destination]&&financial.entries[i].completedOn?.[destination]===day)&&indices.reduce((n,i)=>n+financial.entries[i].parts[destination],0)===amount);
 if(completedGroups.length)throw Error('Ya hay repartos completados relacionados. Revisa manualmente.');
 const groups=[...byDay.values()].filter(indices=>indices.length>=2&&indices.length<=25&&indices.every(i=>!financial.entries[i].done?.[destination])&&indices.reduce((n,i)=>n+financial.entries[i].parts[destination],0)===amount);
 // A group must include every eligible pending allocation from its income day.
 // Never try combinations, mix days, or guess after a previously reviewed leg.
 const allReceipts=bankReceipts(bank);
 let kind,index,match,comparison,group;
 const withoutParts=indices=>({...financial,entries:financial.entries.map((r,i)=>indices.includes(i)?{...r,parts:r.parts.map((p,j)=>j===destination?0:p)}:r)});
 if(groups.length){
  if(groups.length!==1||pending.length||om.length||im.length)throw Error('Hay varios repartos o registros compatibles. Revisa manualmente.');
  group=groups[0];
  if(financial.entries.some((r,i)=>!group.includes(i)&&!r.archived&&!r.external&&!r.ivu&&!r.cancelled?.includes(destination)&&!r.done?.[destination]&&r.day===financial.entries[group[0]].day&&r.source===source&&r.parts?.[destination]>0))throw Error('El total no cubre todos los repartos del día.');
  if(group.some(i=>{const id=financial.entries[i].bankMovementId;return id&&allReceipts.some(r=>groupContains(r,id,destination)||r.kind==='allocation-transfer'&&r.movementId===id&&r.destination===destination);})||allReceipts.some(r=>['allocation-transfer','allocation-group','transfer'].includes(r.kind)&&r.day===day&&r.amount===amount&&[source,destination].includes(r.account)))throw Error('Hay una conciliación previa relacionada. Revisa manualmente.');
  kind='allocation-group-pending';comparison=withoutParts(group);
 }else if(om.length||im.length){
  if(om.length!==1||im.length!==1||om[0].kind!==im[0].kind||om[0].index!==im[0].index||pending.length)throw Error('Coincidencia de historial ambigua.');
  match=om[0];index=match.index;
  if(match.kind==='transfer'){
   const r=financial.manualTransfers[index];if(r.archived||r.sharedId||r.bankMovementId)throw Error('Transferencia existente requiere revisión.');
   kind='existing';comparison={...financial,manualTransfers:financial.manualTransfers.filter((_,i)=>i!==index)};
  }else if(match.kind==='allocation-transfer'&&match.destination===destination&&im[0].destination===destination){
   const r=financial.entries[index];if(r.archived||r.external||r.ivu)throw Error('Reparto existente requiere revisión.');
   kind='allocation-existing';comparison=withoutParts([index]);
  }else throw Error('Coincidencia de historial ambigua.');
 }else if(pending.length===1){
  kind='allocation-pending';index=pending[0];match={kind:'allocation-transfer',index,destination};
  comparison=withoutParts([index]);
 }else if(pending.length)throw Error('Hay varios repartos pendientes compatibles.');
 else{
  if(relevant.length||allReceipts.some(r=>r.kind==='allocation-group'&&r.source===source&&r.destination===destination&&r.day===day&&r.amount===amount))throw Error('Hay repartos relacionados sin coincidencia exacta. Revisa manualmente.');
  kind='new';index=financial.manualTransfers.length;match={kind:'transfer',index};comparison=financial;
 }
 if(bankDraft(out.item,out.t.transaction_id,comparison).possibleDuplicate||bankDraft(inc.item,inc.t.transaction_id,comparison).possibleDuplicate)throw Error('Posible duplicado o movimiento relacionado; revisa manualmente.');
 const preview={kind,source,destination,day,amount,outItem:out.item.id,outTx:out.t.transaction_id,inItem:inc.item.id,inTx:inc.t.transaction_id,...(group?{incomeDay:financial.entries[group[0]].day,members:group.map(index=>({index,amount:financial.entries[index].parts[destination]}))}:{})};
 if(request.expected!==undefined&&JSON.stringify(request.expected)!==JSON.stringify(preview))throw Error('La transferencia cambió. Revisa nuevamente.');
 if(kind==='new'){
  if(index>=100000)throw Error('Límite de transferencias alcanzado.');
  financial.manualTransfers.push({source,destination,day,amount,note:'Transferencia bancaria confirmada'});
 }
 const complete=i=>{const r=financial.entries[i];r.done=[...r.done];r.done[destination]=true;r.completedOn=r.completedOn?[...r.completedOn]:r.done.map(()=>null);r.completedOn[destination]=day;};
 if(kind==='allocation-pending')complete(index);
 if(group){
  const members=group.map(i=>{
   const r=financial.entries[i],id=(r.bankMovementId||makeId()).toLowerCase();
   if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||[...financial.entries,...financial.expenses,...financial.manualTransfers].some(x=>x!==r&&x.bankMovementId?.toLowerCase()===id))throw Error('Identificador de movimiento inválido o duplicado.');
   r.bankMovementId=id;complete(i);return {movementId:id,amount:r.parts[destination]};
  });
  financial.smartSchema=3;
  for(const x of [out,inc]){
   const receipt={kind:'allocation-group',movementId:members[0].movementId,members,source,destination,incomeDay:preview.incomeDay,day,amount,account:x.d.account,bucketName:financial.accounts[x.d.account],direction:x.d.direction};
   if(!bankGroupReceiptCurrent(receipt,financial))throw Error('El vínculo agrupado no se pudo verificar.');
   x.t.reconciliation=receipt;x.t.decision='linked';
  }
 }else for(const x of [out,inc])linkBankExisting(bank,x.item,{transaction_id:x.t.transaction_id,match},financial,makeId);
 return {doc:bank,money:financial,preview};
}
