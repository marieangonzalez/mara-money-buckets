// Generated from index.html and smart-finance.js. Do not edit; run node local-tests/generate-quick-model.cjs.
const SmartFinance=(function(root){
function apportion(total,weights){
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!sum)return weights.map(()=>0);
  const raw=weights.map(w=>BigInt(total)*BigInt(w));
  const out=raw.map(x=>Number(x/BigInt(sum)));
  const order=weights.map((_,i)=>i).sort((a,b)=>{const d=raw[b]%BigInt(sum)-raw[a]%BigInt(sum);return d>0n?1:d<0n?-1:a-b;});
  const remaining=total-out.reduce((a,b)=>a+b,0);
  for(const i of order.slice(0,remaining))out[i]++;
  return out;
}

function proposeAllocation({income,accounts,overflowId=null}){
  const valid=(x,min=0)=>Number.isSafeInteger(x)&&x>=min&&x<=1000000000;
  if(!valid(income)||!Array.isArray(accounts)||accounts.length<1||accounts.length>100)throw Error("Importe o cuentas inválidos.");
  const ids=new Set();
  for(const a of accounts){
    if(!a||typeof a.id!=="string"||!a.id||ids.has(a.id)||!valid(a.rate)||a.rate>10000||!valid(a.balance,-1000000000)||!(a.target===null||valid(a.target))||!valid(a.required)||!valid(a.priority)||typeof a.managed!=="boolean"||(a.managed&&(a.rate!==0||a.required!==0)))throw Error("Revisa las reglas de las cuentas.");
    if(a.urgentSchedule!==undefined&&(!Array.isArray(a.urgentSchedule)||a.urgentSchedule.length<1||a.urgentSchedule.length>8||a.urgentSchedule.some((n,i,list)=>!valid(n)||n>a.required||(i>0&&n<list[i-1]))))throw Error("Revisa los vencimientos próximos.");
    ids.add(a.id);
  }
  if(accounts.reduce((s,a)=>s+a.rate,0)!==10000)throw Error("Los porcentajes elegibles deben sumar 100%.");
  if(overflowId!==null&&!accounts.some(a=>a.id===overflowId&&!a.managed))throw Error("Destino de excedente inválido.");
  const base=apportion(income,accounts.map(a=>a.rate));
  const allocated=accounts.map(()=>0);
  let remaining=income;
  const limit=accounts.map(a=>a.managed?0:a.target===null?income:Math.max(0,Math.max(a.target,a.required)-a.balance));
  const schedules=accounts.map(a=>a.urgentSchedule??[a.required]);
  const urgent=accounts.map((a,i)=>a.managed?0:Math.max(0,schedules[i].at(-1)-a.balance));
  const assign=(i,n)=>{const amount=Math.min(n,remaining,Math.max(0,limit[i]-allocated[i]));allocated[i]+=amount;remaining-=amount;};
  const order=accounts.map((_,i)=>i).sort((a,b)=>accounts[b].priority-accounts[a].priority||a-b);
  // Cumulative obligations: the earliest day wins, then account priority.
  // No future income is assumed; the full reserve still determines the target cap.
  for(let day=0;day<Math.max(...schedules.map(s=>s.length))&&remaining;day++){
    for(const i of order)if(!accounts[i].managed){
      const due=schedules[i][Math.min(day,schedules[i].length-1)];
      assign(i,Math.max(0,due-accounts[i].balance-allocated[i]));
    }
  }
  const demands=base.map((n,i)=>Math.max(0,Math.min(n-allocated[i],limit[i]-allocated[i])));
  const desired=demands.reduce((s,n)=>s+n,0);
  const parts=apportion(Math.min(remaining,desired),demands);
  parts.forEach((n,i)=>assign(i,n));
  const overflowBefore=remaining;
  if(overflowId!==null)assign(accounts.findIndex(a=>a.id===overflowId),remaining);
  return {income,retained:remaining,overflowBefore,rows:accounts.map((a,i)=>({id:a.id,base:base[i],allocated:allocated[i],projected:a.balance+allocated[i],target:a.target,effectiveTarget:a.target===null?null:Math.max(a.target,a.required),urgentShortfall:Math.max(0,urgent[i]-allocated[i]),managed:a.managed}))};
}

function reserveEstimate({annual,paid,reserved,periods}){
  if(![annual,paid,reserved].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000000)||!Number.isInteger(periods)||periods<1||periods>366)throw Error("Revisa la estimación y los periodos.");
  const outstanding=Math.max(0,annual-paid),needed=Math.max(0,outstanding-reserved);
  return {outstanding,needed,perPeriod:Math.ceil(needed/periods)};
}
function forecastCash({start,days,accounts,events}){
  const validDay=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
  const shift=(s,n)=>new Date(Date.parse(s+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
  const integer=n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000000000;
  if(!validDay(start)||!Number.isInteger(days)||days<1||days>90||!Array.isArray(accounts)||accounts.length<1||accounts.length>1000||!Array.isArray(events)||events.length>50000)throw Error("Revisa las fechas, cuentas y movimientos de la proyección.");
  const end=shift(start,days),map=new Map();
  for(const a of accounts){
    if(!a||typeof a.id!=="string"||!a.id||map.has(a.id)||!integer(a.balance)||!integer(a.protected)||a.protected<0||typeof a.managed!=="boolean")throw Error("Cuenta inválida en la proyección.");
    map.set(a.id,{...a,current:a.balance,min:a.balance-a.protected,firstGap:a.balance<a.protected&&!a.managed?start:null});
  }
  const dates=new Map(),unassigned=[],external=[];
  for(const e of events){
    if(!e||!validDay(e.day)||!integer(e.amount)||!e.amount||!["income","bill"].includes(e.kind)||(e.kind==="bill"?e.amount>0:e.amount<0)||typeof e.label!=="string")throw Error("Movimiento inválido en la proyección.");
    if(e.day>end)continue;
    if(e.kind==="income"&&e.day<start)throw Error("Un ingreso proyectado no puede estar en el pasado.");
    if(e.account===null||!map.has(e.account)){if(e.kind==="income")throw Error("Ingreso sin cuenta propia.");unassigned.push({...e});continue;}
    if(map.get(e.account).managed){if(e.kind==="income")throw Error("No se proyectan ingresos propios en cuentas de terceros.");external.push({...e});continue;}
    const day=e.day<start?start:e.day;
    if(!dates.has(day))dates.set(day,[]);
    dates.get(day).push(e);
  }
  const own=[...map.values()].filter(a=>!a.managed);
  const points=[],alerts=[];
  let income=0,expenses=0,largestGap=0,firstGap=null;
  const gap=()=>own.reduce((s,a)=>s+Math.max(0,a.protected-a.current),0);
  const record=(day,a,label)=>{
    const deficit=Math.max(0,a.protected-a.current);
    a.min=Math.min(a.min,a.current-a.protected);
    if(deficit&&a.firstGap===null)a.firstGap=day;
    if(deficit&&alerts.length<1000)alerts.push({day,account:a.id,label,shortfall:deficit});
    const g=gap();if(g&&firstGap===null)firstGap=day;largestGap=Math.max(largestGap,g);
  };
  for(const a of own)record(start,a,"Saldo inicial");
  for(let i=0;i<=days;i++){
    const day=shift(start,i),list=dates.get(day)||[];
    // Bills before deposits on the same day: timing is not guaranteed.
    for(const e of list.sort((a,b)=>a.amount-b.amount)){
      const a=map.get(e.account);a.current+=e.amount;
      if(!integer(a.current))throw Error("Importe proyectado fuera del límite.");
      if(e.kind==="income")income+=e.amount;else expenses-=e.amount;
      record(day,a,e.label);
    }
    points.push({day,balance:own.reduce((s,a)=>s+a.current,0),free:own.reduce((s,a)=>s+Math.max(0,a.current-a.protected),0),shortfall:gap()});
  }
  return {start,end,initial:own.reduce((s,a)=>s+a.balance,0),income,expenses,largestGap,firstGap,points,alerts,unassigned,external,accounts:own.map(a=>({id:a.id,balance:a.balance,projected:a.current,protected:a.protected,minimumFree:a.min,firstGap:a.firstGap}))};
}
function estimateFederalTax({year,netProfit,ssWages,medicareWages,filing,spouseMedicare=0}){
  const caps={2026:18450000,2027:19230000};
  const thresholds={single:20000000,separate:12500000,joint:25000000};
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
  if(!Object.hasOwn(caps,year)||!Object.hasOwn(thresholds,filing)||![netProfit,ssWages,medicareWages,spouseMedicare].every(valid)||filing!=="joint"&&spouseMedicare!==0)throw Error("Año, situación o importes no admitidos.");
  const round=(n,p,d)=>Number((BigInt(n)*BigInt(p)+BigInt(d)/2n)/BigInt(d));
  const raw=round(netProfit,9235,10000);
  const seBase=raw>=40000?raw:0;
  const social=round(Math.min(seBase,Math.max(0,caps[year]-ssWages)),124,1000);
  const medicare=round(seBase,29,1000);
  const additionalReview=seBase+medicareWages+spouseMedicare>thresholds[filing];
  return {year,cap:caps[year],seBase,social,medicare,total:social+medicare,employeeSocial:round(Math.min(ssWages,caps[year]),62,1000),employeeMedicare:round(medicareWages,145,10000),additionalReview};
}
function prTaxPreview({year,age,resident,eligibleIncome,standardSales,specialSales,exemptSales,marketplaceSales,certificate}){
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
  if(![2026,2027].includes(year)||!(age===null||Number.isInteger(age)&&age>=0&&age<=120)||typeof resident!=="boolean"||!["retainer","nonretainer","unknown","none"].includes(certificate)||![eligibleIncome,standardSales,specialSales,exemptSales,marketplaceSales].every(valid))throw Error("Revisa los datos de Puerto Rico.");
  const round=(n,p)=>Number((BigInt(n)*BigInt(p)+500n)/1000n);
  const standardTax=round(standardSales,115),specialTax=round(specialSales,40);
  const youthPotential=year===2026&&resident&&age!==null&&age>=16&&age<=26?Math.min(4000000,eligibleIncome):null;
  return {standardTax,specialTax,ivuEstimate:standardTax+specialTax,salesTotal:standardSales+specialSales+exemptSales+marketplaceSales,youthPotential,reviewCertificate:certificate==="unknown"||certificate==="none"||certificate==="nonretainer"&&(standardSales+specialSales>0)};
}
function taxPaymentPlan({annual,paid,reserved,periods,mode,installments}){
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
 if(![annual,paid,reserved].every(valid)||!Number.isInteger(periods)||periods<1||periods>366||!["review","quarterly","annual"].includes(mode)||!Number.isInteger(installments)||installments<1||installments>4)throw Error("Revisa el plan de pagos.");
 const outstanding=Math.max(0,annual-paid),needed=Math.max(0,outstanding-reserved);
 return {outstanding,needed,perPeriod:Math.ceil(needed/periods),illustrativePayment:Math.ceil(outstanding/(mode==="quarterly"?installments:1)),reviewRequired:mode!=="quarterly",mode};
}
function allocateTaxedSale({gross,ivu,rates,taxIndex,sourceIndex}){
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
 if(!valid(gross)||gross<2||!valid(ivu)||ivu<1||ivu>=gross||!Array.isArray(rates)||rates.length<2||rates.length>100||!rates.every(n=>valid(n)&&n<=10000)||rates.reduce((a,b)=>a+b,0)!==10000||!Number.isInteger(taxIndex)||taxIndex<0||taxIndex>=rates.length||!Number.isInteger(sourceIndex)||sourceIndex<0||sourceIndex>=rates.length||taxIndex===sourceIndex||rates[taxIndex]!==0)throw Error("Revisa el depósito, IVU y cuenta dedicada con 0% de reparto.");
 const parts=apportion(gross-ivu,rates);parts[taxIndex]=ivu;
 return {gross,net:gross-ivu,ivu,parts};
}
function ivuPosition({collected,paid,confirmed,pending}){
 if(![collected,paid,pending].every(n=>Number.isSafeInteger(n)&&n>=0)||!Number.isSafeInteger(confirmed)||paid>collected)throw Error("Revisa los movimientos del IVU.");
 const outstanding=collected-paid;
 return {outstanding,pending,confirmed,shortfall:Math.max(0,outstanding-Math.max(0,confirmed)),available:Math.max(0,confirmed-outstanding)};
}
function payrollEstimate({kind,fixed,minutes,rate,premiumMinutes,premiumRate,commission,withheld,employer}){
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
 if(!["employee","contractor"].includes(kind)||![fixed,minutes,rate,premiumMinutes,premiumRate,commission,withheld,employer].every(valid)||minutes>60000||premiumMinutes>60000||kind==="contractor"&&employer!==0)throw Error("Revisa los importes y las horas del periodo.");
 const hourly=(m,r)=>Number((BigInt(m)*BigInt(r)+30n)/60n);
 const gross=fixed+hourly(minutes,rate)+hourly(premiumMinutes,premiumRate)+commission;
 if(gross<1||gross>100000000||withheld>gross||gross+employer>100000000)throw Error("Revisa el salario bruto, las retenciones y el costo total.");
 return {gross,net:gross-withheld,withheld,employer,total:gross+employer};
}
function debtAmortization({principal,apr,payment,extra=0,maxMonths=600}){
 const valid=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 if(!valid(principal,100000000)||!valid(apr,100000)||!valid(payment,100000000)||!valid(extra,100000000)||payment+extra>100000000||!Number.isInteger(maxMonths)||maxMonths<1||maxMonths>600)throw Error("Revisa saldo, tasa anual y pago mensual.");
 let balance=principal,totalInterest=0,totalPaid=0;const rows=[];
 for(let month=1;balance&&month<=maxMonths;month++){
  const interest=Number((BigInt(balance)*BigInt(apr)+60000n)/120000n);
  const paid=Math.min(balance+interest,payment+extra);
  if(paid<=interest)return {status:"insufficient",months:null,totalInterest:null,totalPaid:null,remaining:balance,rows,firstInterest:interest};
  const principalPaid=paid-interest;balance-=principalPaid;totalInterest+=interest;totalPaid+=paid;
  rows.push({month,interest,paid,principalPaid,balance});
 }
 return {status:balance?"horizon":"paid",months:balance?null:rows.length,totalInterest,totalPaid,remaining:balance,rows,firstInterest:rows[0]?.interest||0};
}
function recoveryBudget({income,essential,required,buffer,discretionary,stress=20,restricted=false}){
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000000;
 if(![income,essential,required,buffer,discretionary].every(valid)||!Number.isInteger(stress)||stress<0||stress>100||typeof restricted!=="boolean")throw Error("Revisa los importes del plan de recuperación.");
 function scenario(available){
  let left=available;
  const fund=amount=>{const funded=Math.min(left,amount);left-=funded;return {amount,funded,missing:amount-funded};};
  const essentials=fund(essential),obligations=fund(required),reserve=fund(buffer),optional=fund(discretionary);
  return {income:available,essentials,obligations,reserve,optional,requiredGap:essentials.missing+obligations.missing,margin:available-essential-required-buffer-discretionary,remaining:left,extraReview:restricted?null:left};
 }
 return {normal:scenario(income),stressed:scenario(Number(BigInt(income)*BigInt(100-stress)/100n)),restricted,stress};
}
function prRegularTax({year,taxable,grossForFactor}){
 if(![2025,2026].includes(year)||![taxable,grossForFactor].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=50000000)||taxable>grossForFactor)throw Error("Solo cálculo ordinario 2025–2026 hasta $500,000; revisa los ingresos y ajustes.");
 const round=(n,p)=>Number((BigInt(n)*BigInt(p)+50n)/100n);
 const tax=taxable<=900000?0:taxable<=2500000?round(taxable-900000,7):taxable<=4150000?112000+round(taxable-2500000,14):taxable<=6150000?343000+round(taxable-4150000,25):843000+round(taxable-6150000,33);
 const factor=grossForFactor<=10000000?92:95;
 return {tableTax:tax,factor,regularTax:round(tax,factor),provisional:year===2026,reviewRequired:true};
}
const api={proposeAllocation,reserveEstimate,forecastCash,estimateFederalTax,prTaxPreview,taxPaymentPlan,allocateTaxedSale,ivuPosition,payrollEstimate,debtAmortization,recoveryBudget,prRegularTax};
return api;
})();


'use strict';
const baseAccounts = ['CUENTA NEGOCIO','PERSONAL UNO','COOPERATIVA','PERSONAL BPP','CUENTA TODO FB','AHORROS FB'];
const expenseCategories = [
  'Comida y supermercado','Transporte','Vivienda y servicios','Salud',
  'Compras personales','Suscripciones y entretenimiento','Negocio y materiales',
  'Viajes','Deudas y quiebra','Contribuciones','Otros'
];
const validExpenseCategory = value => value === '' || expenseCategories.includes(value);
const nextPlanStart = '2026-11-28';
const travelPlanRates = [1400,3730,0,4445,425,0];
const legacyBucketCount = 8; // Preserve compatibility with previous backups.
const maxIncome = 100000000;
const maxEntries = 100000;
const initial = () => ({version:1, accounts:[], provisional:false, nextRates:null, rates:[], purposes:[], buckets:Array(legacyBucketCount).fill(-1), entries:[], expenses:[], opening:[], manualTransfers:[], creditCards:[], coupleFinances:[], coupleSavings:null,goalPlan:null,bills:[],billHistory:[],smartFinance:null,business:{items:[],usage:[],invoices:[]},debts:[],subBuckets:[],smartSchema:2});
const sum = values => values.reduce((total,value) => total + value,0);
const boundedInt = (value,min,max) => Number.isInteger(value) && value >= min && value <= max;
const vector = (values,length,check) => Array.isArray(values) && values.length === length && values.every(check);
const validRates = (rates,count,activeCount=count) => vector(rates,count,x => boundedInt(x,0,10000)) && sum(rates) === (activeCount ? 10000 : 0);
const validDay = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
};
function units(value) {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1])*100 + Number((match[2] || '').padEnd(2,'0')) : NaN;
}
function allocate(amount,rates) {
  const exact = rates.map(rate => amount * rate);
  const parts = exact.map(value => Math.floor(value / 10000));
  const byRemainder = parts.map((_,index) => index).sort((a,b) => exact[b]%10000 - exact[a]%10000 || a-b);
  const remaining = amount - sum(parts);
  for (const index of byRemainder.slice(0,remaining)) parts[index]++;
  return parts;
}
function balancesFor(entries,expenses=[],opening=baseAccounts.map(() => 0),manualTransfers=[]) {
  const posted = [...opening];
  const expected = [...opening];
  for (const entry of entries) {
    if (entry.archived) continue;
    posted[entry.source] += entry.amount;
    entry.parts.forEach((part,index) => {
      expected[entry.cancelled?.includes(index) ? entry.source : index] += part;
      if (index !== entry.source && entry.done[index]) {
        posted[entry.source] -= part;
        posted[index] += part;
      }
    });
  }
  for (const expense of expenses) {
    if (expense.archived) continue;
    posted[expense.account] -= expense.amount;
    expected[expense.account] -= expense.amount;
  }
  for (const move of manualTransfers) {
    if (move.archived) continue;
    posted[move.source] -= move.amount;
    posted[move.destination] += move.amount;
    expected[move.source] -= move.amount;
    expected[move.destination] += move.amount;
  }
  return {posted,expected};
}
const cardKinds = new Map([
  ['purchase','Compra'], ['payment','Pago'], ['interest','Interés'],
  ['fee','Cargo'], ['refund','Devolución']
]);
function validCardProviderId(v){return typeof v==='string'&&v.length>0&&v.length<=200&&!/[\u0000-\u001f]/.test(v);}
function validateCards(cards) {
  if (!Array.isArray(cards) || cards.length > maxEntries) throw Error('La lista de tarjetas no es válida.');
  return cards.map(card => {
    if (!card || typeof card.label !== 'string' || !card.label.trim() || card.label.length > 60
        || typeof card.bank !== 'string' || card.bank.length > 60
        || typeof card.lastFour !== 'string' || !/^(?:[0-9]{4})?$/.test(card.lastFour)
        || !boundedInt(card.opening,0,maxIncome) || !boundedInt(card.limit,1,maxIncome)
        || !(card.apr === null || boundedInt(card.apr,0,100000))
        || !(card.minimum === null || boundedInt(card.minimum,0,maxIncome))
        || !(card.due === '' || validDay(card.due))
        || !Array.isArray(card.movements) || card.movements.length > maxEntries) {
      throw Error('Revisa los datos de la tarjeta. El límite debe ser mayor que cero.');
    }
    const movements = card.movements.map(move => {
      if (!move || !cardKinds.has(move.kind) || !validDay(move.day)
          || !boundedInt(move.amount,1,maxIncome) || typeof move.note !== 'string' || move.note.length > 120) {
        throw Error('Revisa la fecha, el tipo y el importe del movimiento de tarjeta.');
      }
      const out={kind:move.kind,day:move.day,amount:move.amount,note:move.note};
      if(move.billPayment!==undefined){const b=move.billPayment;if(move.kind!=='purchase'||!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(b.id)||!billDay(b.due)||!['created','linked'].includes(b.origin)||!Number.isInteger(b.fundingAccount))throw Error('Referencia de compra de responsabilidad inválida.');out.billPayment={id:b.id,due:b.due,origin:b.origin,fundingAccount:b.fundingAccount};}
      if(move.settlement!==undefined){const t=move.settlement;if(move.kind!=='payment'||!t||!installmentValid(t.id)||!Number.isInteger(t.account))throw Error('Referencia de pago de tarjeta inválida.');out.settlement={id:t.id,account:t.account};}
      if(move.cardTransaction!==undefined){const t=move.cardTransaction;if(!t||!validCardProviderId(t.itemId)||!validCardProviderId(t.accountId)||!validCardProviderId(t.transactionId))throw Error('Movimiento bancario de tarjeta inválido.');out.cardTransaction={itemId:t.itemId,accountId:t.accountId,transactionId:t.transactionId};}
      return out;
    });
    const linked=card.bankLink;
    if(linked!==undefined&&(!linked||!validCardProviderId(linked.itemId)||!validCardProviderId(linked.accountId)))throw Error('Vínculo de tarjeta inválido.');
    return {label:card.label,bank:card.bank,lastFour:card.lastFour,opening:card.opening,limit:card.limit,
      apr:card.apr,minimum:card.minimum,due:card.due,movements,...(linked?{bankLink:{itemId:linked.itemId,accountId:linked.accountId}}:{})};
  });
}
const coupleKinds = new Map([
  ['contribution','Transferencia recibida'], ['personal','Gasto personal'], ['shared','Gasto compartido'],
  ['clubInitial','Premium Travel Club · inicial'], ['clubMonthly','Premium Travel Club · mensualidad'],
  ['deposit','Depósito al fondo'], ['withdrawal','Retiro del fondo']
]);
const coupleShared = kind => ['shared','clubInitial','clubMonthly'].includes(kind);
const coupleExpense = kind => kind === 'personal' || coupleShared(kind);
const coupleShare = entry => coupleShared(entry.kind) ? Math.ceil(entry.amount / 2) : entry.amount;

function coupleEffect(entry) {
  const amount = coupleShare(entry);
  switch (entry.kind) {
    case 'contribution': return [amount,0];
    case 'deposit': return [-amount,amount];
    case 'withdrawal': return [0,-amount];
    default: return [-amount,0];
  }
}

const coupleFundMovement = kind => kind === 'deposit' || kind === 'withdrawal';
function validateCoupleSavings(value,count) {
  if (value === null) return null;
  if (!value || !boundedInt(value.account,0,count-1) || typeof value.label !== 'string'
      || !value.label.trim() || value.label.length > 60) throw Error('Escoge una cuenta y escribe el nombre del apartado.');
  return {account:value.account,label:value.label.trim()};
}

function coupleLedger(entries) {
  let available = 0;
  let fund = 0;
  const reversed = new Set();
  const locations = new Map();
  const history = entries.map((entry,index) => {
    const original = entry.reverses === null ? entry : entries[entry.reverses];
    const direction = original === entry ? 1 : -1;
    const [cashChange,fundChange] = coupleEffect(original);
    if (direction < 0) {
      if (original.reverses !== null || reversed.has(entry.reverses)) throw Error('Esta anulación ya se registró o no es válida.');
      reversed.add(entry.reverses);
    }
    if (fundChange) {
      const key = original.savings?.account ?? null;
      const balance = (locations.get(key)?.balance ?? 0) + direction * fundChange;
      if (balance < 0) throw Error('El movimiento supera el saldo del fondo de emergencia en esa cuenta.');
      const label = direction < 0 ? locations.get(key)?.label : original.savings?.label;
      locations.set(key,{balance,label});
    }
    if (entry.kind === 'deposit' && direction > 0 && entry.amount > available) throw Error('El depósito supera el sobrante disponible.');
    available += direction * cashChange;
    fund += direction * fundChange;
    return {entry,original,index,direction,available,fund};
  });
  return {available,fund,history,reversed,locations};
}

function validateCouple(entries,count) {
  if (!Array.isArray(entries) || entries.length > maxEntries) throw Error('El historial de pareja no es válido.');
  const checked = entries.map((entry,index) => {
    if (!entry || !coupleKinds.has(entry.kind) || !validDay(entry.day)
        || !boundedInt(entry.amount,1,maxIncome) || typeof entry.note !== 'string'
        || !entry.note.trim() || entry.note.length > 120 || typeof entry.account !== 'string'
        || entry.account.length > 120 || typeof entry.reference !== 'string' || entry.reference.length > 300
        || !(entry.reverses === null || boundedInt(entry.reverses,0,index-1))) {
      throw Error('Revisa la fecha, el importe y los datos del movimiento de pareja.');
    }
    const {kind,day,amount,note,account,reference,reverses} = entry;
    if (reverses !== null && (kind !== entries[reverses].kind || amount !== entries[reverses].amount || day < entries[reverses].day)) {
      throw Error('La anulación debe corresponder al movimiento original y tener una fecha igual o posterior.');
    }
    const savings = validateCoupleSavings(Object.hasOwn(entry,'savings') ? entry.savings : null,count);
    if ((savings && !coupleFundMovement(kind)) || (reverses !== null &&
        (savings?.account !== entries[reverses].savings?.account || savings?.label !== entries[reverses].savings?.label))) {
      throw Error('El apartado del movimiento no es válido.');
    }
    return {kind,day,amount,note,account,reference,reverses,...(savings ? {savings} : {})};
  });
  coupleLedger(checked);
  return checked;
}

function coupleBudget(entries,month,reversed) {
  const recurring = month >= '2027-01';
  const active = entries.filter((entry,index) => entry.reverses === null &&
    entry.day.startsWith(month) && !reversed.has(index));
  const actual = kind => sum(active.filter(kind).map(coupleShare));
  return {
    recurring,
    received: actual(entry => entry.kind === 'contribution'),
    expenses: actual(entry => coupleExpense(entry.kind)),
    regular: actual(entry => coupleExpense(entry.kind) && entry.kind !== 'clubInitial'),
    clubInitial: actual(entry => entry.kind === 'clubInitial'),
    clubMonthly: actual(entry => entry.kind === 'clubMonthly')
  };
}

const accountKey = name => name.trim().normalize('NFKC').toLowerCase();
const fundingPeriods={weekly:52,biweekly:26,monthly:12,quarterly:4,yearly:1};
const goalPeriodLabels={weekly:'Cada semana',biweekly:'Cada dos semanas',monthly:'Cada mes',quarterly:'Cada tres meses',yearly:'Cada año'};
function validateGoalPlan(value,count) {
  if(value===null || value===undefined)return null;
  if(!value || !boundedInt(value.income,1,maxIncome) || !Object.hasOwn(fundingPeriods,value.cadence)
    || !boundedInt(value.remainderAccount,0,count-1) || !Array.isArray(value.items) || value.items.length>count)
    throw Error('Revisa el ingreso y el destino del dinero restante de tu plan.');
  const items=value.items.map(item=>{
    if(!item || !boundedInt(item.account,0,count-1) || typeof item.purpose!=='string' || item.purpose.length>120
      || !['recurring','goal'].includes(item.kind) || !boundedInt(item.amount,item.kind==='goal'?1:0,maxIncome)
      || !Object.hasOwn(fundingPeriods,item.cadence) || !boundedInt(item.funded,0,maxIncome) || !boundedInt(item.months,1,600))
      throw Error('Revisa los importes y plazos de cada bucket.');
    const externalAmount=item.externalAmount ?? 0,externalCadence=item.externalCadence ?? item.cadence;
    const budgetAmount=item.budgetAmount ?? null,budgetCadence=item.budgetCadence ?? item.cadence;
    if(!boundedInt(externalAmount,0,maxIncome) || !Object.hasOwn(fundingPeriods,externalCadence)
      || !(budgetAmount===null || boundedInt(budgetAmount,0,maxIncome)) || !Object.hasOwn(fundingPeriods,budgetCadence))
      throw Error('Revisa los aportes externos y el presupuesto compartido.');
    return {account:item.account,purpose:item.purpose.trim(),kind:item.kind,amount:item.amount,cadence:item.cadence,funded:item.funded,months:item.months,externalAmount,externalCadence,budgetAmount,budgetCadence};
  });
  if(new Set(items.map(item=>item.account)).size!==items.length)throw Error('Hay un bucket repetido en el plan.');
  return {income:value.income,cadence:value.cadence,remainderAccount:value.remainderAccount,items};
}
function proposeGoalRates(data,value) {
  const plan=validateGoalPlan(value,data.accounts.length);
  if(!plan)throw Error('Completa tu plan para calcular el reparto.');
  const active=data.accounts.map((_,i)=>i).filter(i=>!data.removedAccounts?.includes(i));
  if(!active.includes(plan.remainderAccount))throw Error('Elige un bucket activo para el dinero restante.');
  const protectedRole=i=>data.smartFinance?.rules.some(r=>r.account===i&&['managed','ivu'].includes(r.role));
  if(protectedRole(plan.remainderAccount)||plan.items.some(i=>protectedRole(i.account)&&i.amount>0))throw Error('Los fondos de terceros y el impuesto recaudado deben conservar 0% en el reparto propio.');
  const annualIncome=plan.income*fundingPeriods[plan.cadence];
  const needs=data.accounts.map(()=>0);
  for(const item of plan.items){
    if(!active.includes(item.account))continue;
    needs[item.account]=item.kind==='goal'?Math.ceil(Math.max(0,item.amount-item.funded)/item.months)*12:item.amount*fundingPeriods[item.cadence];
  }
  const remaining=annualIncome-sum(needs);
  if(remaining<0)return {feasible:false,annualIncome,needs,shortfall:Math.ceil(-remaining/12),rates:null,plan};
  const assigned=[...needs];assigned[plan.remainderAccount]+=remaining;
  const exact=assigned.map(value=>value*10000);
  const rates=exact.map(value=>Math.floor(value/annualIncome));
  const order=active.filter(i=>assigned[i]>0).sort((a,b)=>exact[b]%annualIncome-exact[a]%annualIncome || a-b);
  for(const index of order.slice(0,10000-sum(rates)))rates[index]++;
  if(!validRates(rates,data.accounts.length,active.length))throw Error('No se pudo completar el reparto.');
  return {feasible:true,annualIncome,needs,assigned,remaining,rates,plan};
}
function sharedGoalBudgets(data,plan) {
  if(!plan)return [];
  return plan.items.filter(item=>item.kind==='recurring' && !data.removedAccounts?.includes(item.account)
    && (item.externalAmount>0 || item.budgetAmount!==null)).map(item=>{
      const factor=fundingPeriods[item.budgetCadence];
      const ownAnnual=item.amount*fundingPeriods[item.cadence],otherAnnual=item.externalAmount*fundingPeriods[item.externalCadence];
      const total=Math.round((ownAnnual+otherAnnual)/factor);
      return {account:item.account,cadence:item.budgetCadence,own:Math.round(ownAnnual/factor),other:Math.round(otherAnnual/factor),total,
        expenses:item.budgetAmount,margin:item.budgetAmount===null?null:total-item.budgetAmount};
    });
}
const billPeriods={weekly:52,biweekly:26,monthly:12,quarterly:4,yearly:1,once:0};
const billDaySteps={weekly:7,biweekly:14};
const billMonthSteps={monthly:1,quarterly:3,yearly:12};
const billLabels={weekly:'Semanal',biweekly:'Cada 14 días',monthly:'Mensual',quarterly:'Cada 3 meses',yearly:'Anual',once:'Una sola vez'};
const billSoonDays = 7;
const billTextOrder = new Intl.Collator('es',{sensitivity:'base'});
const billKey=p=>p.id+'|'+p.due+'|'+(p.installment||'');
const installmentValid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
const billPaidPart=b=>b.paidTowardDue||0;
const billRemaining=b=>b.amount-billPaidPart(b);
const billRequired=(b,count)=>count?count*b.amount-billPaidPart(b):0;
const billDay=value=>validDay(value) && value>='2000-01-01' && value<='2199-12-31';
function validateBillHistory(value,count){
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>20000)throw Error('El historial admite hasta 20,000 pagos.');
  const keys=new Set();
  return value.map(p=>{
    const key=p?billKey(p):'';
    const schedule=p?.schedule;
    if(!p||typeof p.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(p.id)||keys.has(key)||
       typeof p.name!=='string'||!p.name.trim()||p.name.length>100||
       typeof p.category!=='string'||p.category.length>60||!boundedInt(p.amount,1,maxIncome)||
       (p.installment!==undefined&&!installmentValid(p.installment))||(p.card!==undefined&&(p.card!==true||p.installment!==undefined||p.account===null))||
       !(p.account===null||boundedInt(p.account,0,count-1))||!billDay(p.due)||!billDay(p.day)||
       (schedule!==undefined&&(!schedule||!Object.hasOwn(billPeriods,schedule.frequency)||!boundedInt(schedule.anchor,1,31))))
       throw Error('Revisa el historial de responsabilidades.');
    keys.add(key);
    return {id:p.id,name:p.name.trim(),category:p.category.trim(),account:p.account,amount:p.amount,due:p.due,day:p.day,
      ...(p.installment===undefined?{}:{installment:p.installment}),...(p.card===true?{card:true}:{}),...(schedule===undefined?{}:{schedule:{frequency:schedule.frequency,anchor:schedule.anchor}})};
  });
}
function billPaymentRecord(b,day){
  return {id:b.id,name:b.name,category:b.category??'',account:b.account,amount:b.amount,due:b.due,day,
    schedule:{frequency:b.frequency,anchor:b.anchor}};
}
function validateBills(value,count) {
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>250)throw Error('El calendario admite hasta 250 pagos.');
  const ids=new Set();
  return value.map(b=>{
    if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(b.id)||ids.has(b.id)||
       typeof b.name!=='string'||!b.name.trim()||b.name.length>100||!boundedInt(b.amount,1,maxIncome)||
       !(b.account===null||boundedInt(b.account,0,count-1))||!Object.hasOwn(billPeriods,b.frequency)||
       (b.category!==undefined&&(typeof b.category!=='string'||b.category.length>60))||
       !(billDay(b.due)||(b.due===null&&b.frequency==='once'))||!boundedInt(b.anchor,1,31)||
       (b.scheduleChangedAfter!==undefined&&!billDay(b.scheduleChangedAfter))||
       (b.paidTowardDue!==undefined&&(!b.due||!boundedInt(b.paidTowardDue,1,b.amount-1)))||
       !(b.lastPaid===null||(b.lastPaid&&billDay(b.lastPaid.due)&&billDay(b.lastPaid.day))))throw Error('Revisa los datos del calendario de pagos.');
    ids.add(b.id);
    return {id:b.id,name:b.name.trim(),amount:b.amount,account:b.account,frequency:b.frequency,due:b.due,anchor:b.anchor,lastPaid:b.lastPaid===null?null:{due:b.lastPaid.due,day:b.lastPaid.day},
      ...(b.paidTowardDue?{paidTowardDue:b.paidTowardDue}:{}),...(b.category!==undefined?{category:b.category.trim()}: {}),
      ...(b.scheduleChangedAfter===undefined?{}:{scheduleChangedAfter:b.scheduleChangedAfter})};
  });
}
function shiftBillDay(day,days){
  const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
function shiftBillMonth(day,months,anchor) {
  const d=new Date(day+'T00:00:00Z');
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()+months);
  const daysInMonth=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(anchor,daysInMonth));
  return d.toISOString().slice(0,10);
}
function nextBillDue(b,day=b.due) {
  if (!day || b.frequency==='once') return null;
  const days=billDaySteps[b.frequency];
  return days ? shiftBillDay(day,days) : shiftBillMonth(day,billMonthSteps[b.frequency],b.anchor);
}
function payBill(b,day){
  if(!billDay(b.due)||!billDay(day))throw Error('Verifica el vencimiento y la fecha de pago.');
  const due=nextBillDue(b);
  if(due!==null&&!billDay(due))throw Error('El próximo vencimiento está fuera del calendario permitido.');
  const {paidTowardDue,...rest}=b;return {...rest,due,lastPaid:{due:b.due,day}};
}
// Payment receipts and ledger entries share this stable occurrence key.
function billExpenseLink(expense,id,due,installment){return expense?.billPayment?.id===id&&expense.billPayment.due===due&&expense.billPayment.installment===installment;}
function billExpenseCandidates(data,bill,day,amount){
 return (data.expenses||[]).flatMap((e,index)=>!e.archived&&e.account===bill.account&&e.amount===amount&&Math.abs(Date.parse(e.day)-Date.parse(day))<=7*86400000?[{index,expense:e,eligible:!e.billPayment&&!e.budgetId&&!e.shared&&!e.stock&&!e.ivuPayment}]:[]);
}
function responsibilityExpenseCategory(value){
 if(value&&validExpenseCategory(value))return value;
 const key=billSearchKey(value||'');
 if(/celular|internet|renta|luz|agua|vivienda/.test(key))return 'Vivienda y servicios';
 if(/peaje|gasolina|transporte/.test(key))return 'Transporte';
 if(/medic|salud|seguro/.test(key))return 'Salud';
 if(/quiebra|prestamo|deuda/.test(key))return 'Deudas y quiebra';
 if(/viaje|travel/.test(key))return 'Viajes';
 if(/suscrip/.test(key))return 'Suscripciones y entretenimiento';
 return 'Otros';
}
function confirmManualBillPayment(data,id,due,day,amount,selection,today,options={}){
 const bill=data.bills.find(b=>b.id===id);
 if(!bill||!bill.due||bill.due!==due)throw Error('El vencimiento cambió. Abre el pago nuevamente.');
 checkBillSchedule(bill,data.billHistory);
 if(!billDay(day)||day>today||!boundedInt(amount,1,maxIncome))throw Error('Verifica la fecha real y el importe.');
 if(bill.account===null||data.removedAccounts?.includes(bill.account)||isManaged(data,bill.account)||isIvu(data,bill.account))throw Error('Asigna una cuenta propia activa que no sea de IVU antes de confirmar.');
 if(bill.id.startsWith('payroll-'))throw Error('Registra este pago mediante el flujo especializado de nómina.');
 if(data.billHistory.some(p=>p.id===id&&p.due===due&&!p.installment))throw Error('Este vencimiento ya está pagado.');
 const partial=amount<billRemaining(bill)&&options.settleAdjusted!==true;
 if(partial&&!installmentValid(options.installmentId))throw Error('Identifica el abono parcial antes de confirmar.');
 if(options.settleAdjusted!==true&&amount>billRemaining(bill))throw Error('Confirma que el importe superior liquida este vencimiento.');
 const installment=partial?options.installmentId:undefined;
 if(installment&&data.billHistory.some(p=>p.id===id&&p.due===due&&p.installment===installment))throw Error('Este abono ya está registrado.');
 const link=origin=>({id,due,origin,...(installment?{installment}:{})});
 const candidates=billExpenseCandidates(data,bill,day,amount);
 let expenses,receiptDay=day;
 if(selection==='new'||selection==='new-distinct'){
  if(candidates.length&&selection!=='new-distinct')throw Error('Hay gastos similares ya registrados. Selecciona el correspondiente o confirma explícitamente que es otro pago.');
  if(data.expenses.length>=maxEntries)throw Error('Se alcanzó el límite de gastos.');
  const category=responsibilityExpenseCategory(bill.category);
  expenses=[...data.expenses,{day,account:bill.account,amount,note:bill.name.slice(0,120),category,billPayment:link('created')}];
 }else{
  const candidate=candidates.find(c=>String(c.index)===selection&&c.eligible);
  if(!candidate)throw Error('Selecciona un gasto existente válido.');
  receiptDay=candidate.expense.day;
  if(receiptDay>today)throw Error('El gasto tiene fecha futura.');
  expenses=data.expenses.map((e,i)=>i===candidate.index?{...e,billPayment:link('linked')}:e);
 }
 return {...data,paymentLedger:partial||data.paymentLedger===2?2:1,expenses,bills:data.bills.map(b=>b.id===id?(partial?{...b,paidTowardDue:billPaidPart(b)+amount}:payBill(b,receiptDay)):b),billHistory:[...data.billHistory,{...billPaymentRecord({...bill,amount},receiptDay),...(installment?{installment}:{})}]};
}
// A full bill charged to a credit card is paid, with no bank debit. The
// original account remains the source of the money reserved for repayment.
function confirmCardBillPayment(data,id,due,day,amount,cardIndex,fundingAccount,selection,today,options={}){
 const bill=data.bills.find(b=>b.id===id),card=data.creditCards[cardIndex];
 if(!bill||bill.due!==due||!bill.due||!card||bill.id.startsWith('payroll-')||bill.account===null||!activeCardFundingAccount(data,fundingAccount)||!billDay(day)||day>today||!boundedInt(amount,1,maxIncome))throw Error('Verifica la factura, tarjeta, fecha y cuenta para pagarla.');
 if(billPaidPart(bill))throw Error('Termina o corrige los abonos antes de usar este flujo.');
 if(amount!==billRemaining(bill)&&options.settleAdjusted!==true)throw Error('Confirma que el importe liquida la factura completa.');
 checkBillSchedule(bill,data.billHistory);
 if(data.billHistory.some(p=>p.id===id&&p.due===due))throw Error('Esta factura ya tiene un pago registrado.');
 const candidates=cardBillCandidates(card,day,amount),ref={id,due,fundingAccount,origin:'created'},txn=options.cardTransaction;
 if(txn&&(!card.bankLink||txn.itemId!==card.bankLink.itemId||txn.accountId!==card.bankLink.accountId))throw Error('La cuenta de crédito cambió.');
 let moves,receiptDay=day;
 if(selection==='new'||selection==='new-distinct'){
  if(candidates.length&&selection!=='new-distinct')throw Error('Ya existe una compra similar. Elige esa compra si corresponde.');
  moves=[...card.movements,{kind:'purchase',day,amount,note:bill.name.slice(0,120),billPayment:ref,...(txn?{cardTransaction:txn}:{})}];
 }else{
  const c=candidates.find(c=>String(c.index)===selection&&!c.move.billPayment);if(!c||c.move.day>today)throw Error('Elige una compra existente válida.');
  receiptDay=c.move.day;if(txn&&receiptDay!==day)throw Error('El movimiento anotado tiene otra fecha. Revisa antes de vincular.');if(txn&&c.move.cardTransaction&&JSON.stringify(txn)!==JSON.stringify(c.move.cardTransaction))throw Error('La compra ya tiene otro vínculo.');moves=card.movements.map((m,i)=>i===c.index?{...m,billPayment:{...ref,origin:'linked'},...(txn?{cardTransaction:txn}:{})}:m);
 }
 return validate({...data,cardLedger:1,creditCards:data.creditCards.map((c,i)=>i===cardIndex?{...c,movements:moves}:c),bills:data.bills.map(b=>b.id===id?payBill(b,receiptDay):b),billHistory:[...data.billHistory,{...billPaymentRecord({...bill,amount,account:fundingAccount},receiptDay),card:true}]});
}
function activeCardFundingAccount(data,i){return boundedInt(i,0,data.accounts.length-1)&&!data.removedAccounts?.includes(i)&&!isManaged(data,i)&&!isIvu(data,i);}
function cardBillCandidates(card,day,amount){return card.movements.flatMap((move,index)=>move.kind==='purchase'&&move.amount===amount&&Math.abs(Date.parse(move.day)-Date.parse(day))<=7*86400000?[{move,index}]:[]);}
function cardSettlementCandidates(data,account,day,amount){return data.expenses.flatMap((expense,index)=>!expense.archived&&expense.account===account&&expense.day===day&&expense.amount===amount?[{expense,index,eligible:!expense.cardSettlement&&!expense.billPayment&&!expense.stock&&!expense.shared&&!expense.ivuPayment&&!expense.businessExpense&&!expense.budgetId}]:[]);}
function recordCardSettlement(data,cardIndex,account,day,amount,expenseChoice,moveChoice,id,today){
 const card=data.creditCards[cardIndex];if(!card||!activeCardFundingAccount(data,account)||!billDay(day)||day>today||!boundedInt(amount,1,maxIncome)||!installmentValid(id))throw Error('Verifica la tarjeta, cuenta, fecha e importe.');
 const candidates=cardSettlementCandidates(data,account,day,amount),similar=card.movements.flatMap((m,i)=>m.kind==='payment'&&m.day===day&&m.amount===amount?[{m,i}]:[]);
 let expenses,movements;
 if(expenseChoice==='new'||expenseChoice==='new-distinct'){
  if(candidates.length&&expenseChoice!=='new-distinct')throw Error('Hay una salida igual anotada. Selecciona la que corresponde.');
  expenses=[...data.expenses,{day,account,amount,note:'Pago '+card.label,category:'Deudas y quiebra',cardSettlement:id}];
 }else{const c=candidates.find(x=>String(x.index)===expenseChoice&&x.eligible);if(!c)throw Error('Elige una salida existente válida.');expenses=data.expenses.map((e,i)=>i===c.index?{...e,cardSettlement:id}:e);}
 if(moveChoice==='new'||moveChoice==='new-distinct'){
  if(similar.length&&moveChoice!=='new-distinct')throw Error('Ya anotaste un pago de tarjeta similar.');
  movements=[...card.movements,{kind:'payment',day,amount,note:'Pago desde '+data.accounts[account],settlement:{id,account}}];
 }else{const c=similar.find(x=>String(x.i)===moveChoice&&!x.m.settlement);if(!c)throw Error('Elige el pago de tarjeta existente.');movements=card.movements.map((m,i)=>i===c.i?{...m,settlement:{id,account}}:m);}
 return validate({...data,cardLedger:1,expenses,creditCards:data.creditCards.map((c,i)=>i===cardIndex?{...c,movements}:c)});
}
function confirmBillFromAccount(data,id,due,day,amount,selection,today,account,options={}){
 const bill=data.bills.find(b=>b.id===id);
 if(!bill||!activeCardFundingAccount(data,account))throw Error('Elige la cuenta real de donde salió el pago.');
 if(account!==bill.account&&amount<billRemaining(bill)&&options.settleAdjusted!==true)throw Error('Para abonos parciales conserva la cuenta programada.');
 const temp={...data,bills:data.bills.map(b=>b.id===id?{...b,account}:b)};
 const next=confirmManualBillPayment(temp,id,due,day,amount,selection,today,options);
 return validate({...next,bills:next.bills.map(b=>b.id===id?{...b,account:bill.account}:b)});
}
function reconcileHistoricalBillPayment(data,id,due,selection,today){
 const receipt=data.billHistory.find(p=>p.id===id&&p.due===due&&!p.installment);
 if(!receipt||receipt.card||receipt.day>today||receipt.account===null||data.removedAccounts?.includes(receipt.account)||isManaged(data,receipt.account)||isIvu(data,receipt.account)||id.startsWith('payroll-'))throw Error('Este pago necesita revisión especializada.');
 if(data.expenses.some(e=>billExpenseLink(e,id,due)))throw Error('Este pago ya tiene un gasto vinculado.');
 const candidates=billExpenseCandidates(data,receipt,receipt.day,receipt.amount);
 let expenses;
 if(selection==='new'||selection==='new-distinct'){
  if(candidates.length&&selection!=='new-distinct')throw Error('Revisa los gastos similares antes de crear otra salida.');
  if(data.expenses.length>=maxEntries)throw Error('Se alcanzó el límite de gastos.');
  expenses=[...data.expenses,{day:receipt.day,account:receipt.account,amount:receipt.amount,note:receipt.name.slice(0,120),category:responsibilityExpenseCategory(receipt.category),billPayment:{id,due,origin:'created'}}];
 }else{
  const candidate=candidates.find(c=>String(c.index)===selection&&c.eligible&&c.expense.day===receipt.day);
  if(!candidate)throw Error('El gasto debe tener la fecha, cuenta e importe de este pago.');
  expenses=data.expenses.map((e,i)=>i===candidate.index?{...e,billPayment:{id,due,origin:'linked'}}:e);
 }
 return {...data,paymentLedger:data.paymentLedger===2?2:1,expenses};
}
// Build one local financial change for an explicitly confirmed calendar payment.
function bankCalendarProposal(data,draft,hints,matches,today){
 if(draft.direction!=='outflow'||!billDay(draft.day)||draft.day>today||!boundedInt(draft.amount,1,maxIncome))throw Error('Solo se admiten pagos bancarios propios ya realizados.');
 const account=draft.account,role=data.smartFinance?.rules.find(r=>r.account===account)?.role;
 if(!boundedInt(account,0,data.accounts.length-1)||data.removedAccounts?.includes(account)||!['responsibilities','personal','income'].includes(role))throw Error('Esta cuenta requiere revisión o un formulario especializado.');
 if(hints.bills.length!==1||hints.paid.length||hints.transfers.length)throw Error('El pago no tiene una coincidencia única y segura con el calendario.');
 const h=hints.bills[0],bill=data.bills.find(b=>b.id===h.id);
 if(!bill||!bill.due||bill.due!==h.day||bill.account!==account||billRemaining(bill)!==draft.amount||Math.abs(Date.parse(bill.due)-Date.parse(draft.day))>7*86400000)throw Error('La responsabilidad cambió. Revisa el calendario.');
 checkBillSchedule(bill,data.billHistory);
 if(data.billHistory.some(p=>p.account===account&&p.amount===draft.amount&&Math.abs(Date.parse(p.day)-Date.parse(draft.day))<=3*86400000))throw Error('Posible pago ya anotado en el calendario.');
 let expense=null;
 if(matches.length===1&&matches[0].kind==='expense'){
  expense=data.expenses[matches[0].index];
  if(!expense||expense.archived||expense.day!==draft.day||expense.account!==account||expense.amount!==draft.amount||expense.bankMovementId||expense.billPayment||expense.budgetId||expense.shared||expense.ivuPayment)throw Error('El gasto existente requiere revisión manual.');
 }else if(matches.length||draft.possibleDuplicate)throw Error('Posible duplicado o transferencia. Revisa tus movimientos.');
 if(!expense&&data.expenses.length>=maxEntries)throw Error('Se alcanzó el límite de gastos.');
 const created=!expense;
 // Category is copied only if supported by the ordinary expense form.
 const billPayment={id:bill.id,due:bill.due,origin:created?'created':'linked'};
 const expenses=created?[...data.expenses,{day:draft.day,amount:draft.amount,account,note:bill.name.slice(0,120),category:responsibilityExpenseCategory(bill.category),billPayment}]:data.expenses.map(e=>e===expense?{...e,billPayment}:e);
 const next={...data,paymentLedger:data.paymentLedger===2?2:1,expenses,bills:data.bills.map(b=>b.id===bill.id?payBill(b,draft.day):b),billHistory:[...data.billHistory,billPaymentRecord({...bill,amount:draft.amount},draft.day)]};
 return {created,bill,next};
}
function preserveBillScheduleCutoff(next,previous) {
  let cutoff=previous?.scheduleChangedAfter;
  if (previous?.lastPaid && (next.frequency!==previous.frequency||next.anchor!==previous.anchor||next.due!==previous.due)) {
    const paidDue=previous.lastPaid.due;
    if (!cutoff||paidDue>cutoff) cutoff=paidDue;
  }
  return cutoff?{...next,scheduleChangedAfter:cutoff}:next;
}
// A payment is identified by the responsibility and its original due date.
function correctBillPayment(data,id,due,changes=null,installment) {
  const history=data.billHistory??[],bills=data.bills??[];
  const original=history.find(p=>p.id===id&&p.due===due&&p.installment===installment);
  if(!original)throw Error('Este pago ya no existe. Actualiza el historial.');
  if(original.card){
   const linkedCards=data.creditCards.flatMap((c,ci)=>c.movements.flatMap((m,mi)=>m.billPayment?.id===id&&m.billPayment.due===due?[{c,m,ci,mi}]:[]));
   if(linkedCards.length!==1)throw Error('No encontramos una sola compra vinculada.');const {c,m,ci,mi}=linkedCards[0];
   if(c.movements.some((x,i)=>['payment','refund'].includes(x.kind)&&(x.day>m.day||x.day===m.day&&i>mi)))throw Error('Ya hay un pago o crédito posterior en esta tarjeta. Revisa primero el historial de la tarjeta.');
   if(changes!==null&&m.cardTransaction)throw Error('Compra detectada en el banco. Reabre la factura sin borrar la compra y vuelve a vincularla si corresponde.');
   const stripped={...data,billHistory:history.map(p=>{if(p!==original)return p;const {card,...rest}=p;return rest;})};
   const result=correctBillPayment(stripped,id,due,changes,installment);
   const next=changes===null?result.next:result;
   const moves=changes===null?(m.billPayment.origin==='created'&&!m.cardTransaction?c.movements.filter((_,i)=>i!==mi):c.movements.map((x,i)=>{if(i!==mi)return x;const {billPayment,...rest}=x;return rest;})):c.movements.map((x,i)=>i===mi?{...x,...changes}:x);
   const final=validate({...next,creditCards:data.creditCards.map((x,i)=>i===ci?{...x,movements:moves}:x),billHistory:next.billHistory.map(p=>p.id===id&&p.due===due?{...p,card:true}:p)});
   return changes===null?{next:final,restored:result.restored}:final;
  }
  const bill=bills.find(b=>b.id===id);
  const remaining=history.filter(p=>p!==original);
  const latest=remaining.filter(p=>p.id===id&&!p.installment).sort((a,b)=>b.due.localeCompare(a.due))[0];
  let nextBill=bill,restored=false;
  const linked=(data.expenses||[]).find(e=>billExpenseLink(e,id,due,installment));
  const editable=linked&&linked.billPayment.origin==='created'&&!linked.bankMovementId&&!linked.archived;
  let expenses=data.expenses;
  if(linked){
    if(changes!==null){
      if(!editable)throw Error('Este pago está vinculado a un gasto existente, conciliado o histórico. Revisa ese movimiento antes de corregirlo.');
      expenses=data.expenses.map(e=>e===linked?{...e,day:changes.day,amount:changes.amount}:e);
    }else{
      expenses=editable?data.expenses.filter(e=>e!==linked):data.expenses.map(e=>{if(e!==linked)return e;const {billPayment,...rest}=e;return rest;});
    }
  }
  if(installment){
    if(!bill||bill.due!==due||history.some(p=>p.id===id&&p.due===due&&!p.installment))throw Error('Primero deshaz el pago que liquidó este vencimiento.');
    const adjusted=billPaidPart(bill)-original.amount+(changes?.amount||0);
    if(changes!==null&&(!billDay(changes.day)||!boundedInt(changes.amount,1,maxIncome)||adjusted>=bill.amount))throw Error('El abono debe dejar una cantidad pendiente; registra la liquidación por separado.');
    const {paidTowardDue,...rest}=bill;
    const next={...data,expenses,bills:bills.map(b=>b.id===id?{...rest,...(adjusted?{paidTowardDue:adjusted}:{})}:b),billHistory:changes===null?remaining:history.map(p=>p===original?{...p,...changes}:p)};
    return changes===null?{next,restored:false}:next;
  }
  if(changes!==null){
    if(!billDay(changes.day)||!boundedInt(changes.amount,1,maxIncome))throw Error('Verifica la fecha y la cantidad pagada.');
    const corrected={...original,day:changes.day,amount:changes.amount};
    if(bill?.lastPaid?.due===due) nextBill={...bill,lastPaid:{due,day:corrected.day}};
    return {...data,...(linked?{expenses}:{}),bills:bills.map(b=>b.id===id?nextBill:b),billHistory:history.map(p=>p===original?corrected:p)};
  }
  if(bill){
    const isLast=bill.lastPaid?.due===due&&(!latest||latest.due<due);
    // Older receipts did not store a schedule. In that case, check the inferred occurrence.
    const scheduleMatches=original.schedule
      ? original.schedule.frequency===bill.frequency&&original.schedule.anchor===bill.anchor
      : (!bill.scheduleChangedAfter||due>bill.scheduleChangedAfter)
        && (!billMonthSteps[bill.frequency]||shiftBillMonth(due,0,bill.anchor)===due);
    if(isLast&&scheduleMatches&&bill.due===nextBillDue(bill,due)){
      if(billPaidPart(bill))throw Error('Deshaz primero los abonos del vencimiento actual.');
      const paidTowardDue=sum(remaining.filter(p=>p.id===id&&p.due===due&&p.installment).map(p=>p.amount));
      if(paidTowardDue>=bill.amount)throw Error('Revisa el importe programado antes de restaurar los abonos.');
      nextBill={...bill,due,lastPaid:latest?{due:latest.due,day:latest.day}:null,...(paidTowardDue?{paidTowardDue}:{})};
      checkBillSchedule(nextBill,remaining);
      restored=true;
    }else if(bill.lastPaid?.due===due){
      nextBill={...bill,lastPaid:latest?{due:latest.due,day:latest.day}:null};
      checkBillSchedule(nextBill,remaining);
    }
  }
  if(!restored&&remaining.some(p=>p.id===id&&p.due===due&&p.installment))throw Error('No se puede reabrir este vencimiento sin revisar los abonos posteriores y la programación.');
  return {next:{...data,...(linked?{expenses}:{}),bills:bills.map(b=>b.id===id?nextBill:b),billHistory:remaining},restored};
}
function checkBillSchedule(bill,history) {
  if (bill.due===null) return;
  if (!billDay(bill.due)) throw Error('Indica una fecha válida para el próximo vencimiento.');
  if (bill.lastPaid?.due>=bill.due || history.some(p=>p.id===bill.id && !p.installment && p.due>=bill.due)) {
    throw Error('El próximo vencimiento debe ser posterior al último vencimiento pagado.');
  }
}
function billOccurrencesThrough(bill,through) {
  const due=bill.due;
  if (!due || due>through) return 0;
  if (bill.frequency==='once') return 1;
  const days=billDaySteps[bill.frequency];
  if (days) return Math.floor((Date.parse(through)-Date.parse(due))/(days*86400000))+1;
  const monthNumber=day=>Number(day.slice(0,4))*12+Number(day.slice(5,7));
  const months=billMonthSteps[bill.frequency];
  const steps=Math.floor((monthNumber(through)-monthNumber(due))/months);
  if (!steps) return 1;
  const latest=shiftBillMonth(due,steps*months,bill.anchor);
  return steps+Number(latest<=through);
}
function billForecastThrough(bills,posted,removed,today,until) {
  const yesterday=shiftBillDay(today,-1);
  const groups=new Map();
  const rows=bills.map(b=>{
    const count=billOccurrencesThrough(b,until);
    const overdue=billOccurrencesThrough(b,yesterday);
    const required=billRequired(b,count);
    if(required){
      const g=groups.get(b.account)||{account:b.account,required:0,overdue:0};
      g.required+=required;g.overdue+=overdue;groups.set(b.account,g);
    }
    return {bill:b,count,overdue,required};
  });
  const accounts=[...groups.values()].map(g=>{
    const inactive=g.account===null||removed.includes(g.account);
    const balance=inactive?0:Math.max(0,posted[g.account]||0);
    return {...g,balance,inactive,shortfall:Math.max(0,g.required-balance)};
  });
  return {rows,accounts,until,total:sum(accounts.map(g=>g.required)),shortfall:sum(accounts.map(g=>g.shortfall)),monthly:Math.round(sum(bills.map(b=>b.amount*billPeriods[b.frequency]))/12)};
}
function billForecast(bills,posted,removed,today,days) {
  return billForecastThrough(bills,posted,removed,today,shiftBillDay(today,days));
}
function billSummary(bills,history,posted,removed,today) {
  const month=today.slice(0,7);
  const monthEnd=shiftBillMonth(today,0,31);
  const soonEnd=shiftBillDay(today,billSoonDays);
  const forecast=billForecastThrough(bills,posted,removed,today,monthEnd);
  const paid=history.reduce((total,payment)=>total+(payment.day.startsWith(month)?payment.amount:0),0);
  // Include today and each of the next seven days. Overdue amounts remain in the monthly pending total.
  const upcoming=sum(forecast.rows.map(({bill,overdue})=>billRequired(bill,billOccurrencesThrough(bill,soonEnd))-billRequired(bill,overdue)));
  return {pending:forecast.total,paid,upcoming,shortfall:forecast.shortfall};
}
function billStatus(bill,today) {
  if (!bill.due) return 'paid';
  if (bill.due<today) return 'overdue';
  return bill.due<=shiftBillDay(today,billSoonDays)?'soon':'later';
}
const billSearchKey = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim();
function billRows(bills,today,filters={},sort={}) {
  const {query='',status='all',category='',account=''}=filters;
  const {field='due',direction='asc'}=sort;
  const search=billSearchKey(query);
  const matches=bills.filter(bill=>{
    const billState=billStatus(bill,today);
    return (status==='all'||status===billState||(status==='pending'&&billState!=='paid'))
      && (!category||(category==='none'?!bill.category:category==='category:'+bill.category))
      && (!account||(account==='none'?bill.account===null:account===String(bill.account)))
      && (!search||[bill.name,bill.category??''].some(value=>billSearchKey(value).includes(search)));
  });
  const sign=direction==='desc'?-1:1;
  return matches.sort((a,b)=>{
    if (field==='amount') return sign*(a.amount-b.amount);
    if (field==='category') return sign*billTextOrder.compare(a.category??'',b.category??'');
    if (!!a.due!==!!b.due) return a.due?-1:1;
    const dates=(a.due??'').localeCompare(b.due??'');
    return sign*dates||billTextOrder.compare(a.name,b.name);
  });
}
function billHistoryRows(history,month='',year='') {
  const monthNumber=month.padStart(2,'0');
  return history.filter(payment=>(!month||payment.day.slice(5,7)===monthNumber)&&(!year||payment.day.slice(0,4)===year))
    .sort((a,b)=>b.day.localeCompare(a.day)||b.due.localeCompare(a.due));
}
function validateAccounts(names,removed=[]) {
  if (!Array.isArray(names) || names.length > 1000
      || names.some(name => typeof name !== 'string' || !name.trim() || name.length > 60)
      || new Set(names.filter((_,i) => !removed.includes(i)).map(accountKey)).size !== names.length-removed.length) {
    throw Error('Los nombres de las cuentas deben ser válidos y únicos.');
  }
  return names.map(name => name.trim());
}

function extendAccounts(data,added) {
  if (!added.length) return data;
  const zeros = added.map(() => 0);
  return {
    ...data,accounts:[...data.accounts,...added],
    rates:[...data.rates,...zeros],nextRates:data.nextRates ? [...data.nextRates,...zeros] : null,purposes:[...data.purposes,...added.map(() => '')],
    opening:[...data.opening,...zeros],
    entries:data.entries.map(entry => ({
      ...entry,rates:[...entry.rates,...zeros],parts:[...entry.parts,...zeros],
      done:[...entry.done,...added.map(() => false)],
      ...(entry.completedOn ? {completedOn:[...entry.completedOn,...added.map(() => null)]} : {})
    }))
  };
}

function validateSmartConfig(value,accounts,removed=[]) {
  if(value==null)return null;
  const profiles=['employee','independent','business','company','mixed','family'];
  const roles=['income','responsibilities','personal','savings','tax','ivu','managed','other'];
  const bad=()=>{throw Error('La configuración financiera inteligente no es válida.');};
  if(!value || value.version!==1 || !Array.isArray(value.profiles) || !value.profiles.length || value.profiles.length>profiles.length || new Set(value.profiles).size!==value.profiles.length || value.profiles.some(p=>!profiles.includes(p)) || typeof value.jurisdiction!=='string' || value.jurisdiction.length>80 || !boundedInt(value.horizon,1,90) || !Array.isArray(value.rules) || value.rules.length>accounts.length)bad();
  if(value.allocationMode!==undefined&&!['split','adaptive'].includes(value.allocationMode))bad();
  const seen=new Set(),rules=[];
  for(const r of value.rules){
    if(!r || !boundedInt(r.account,0,accounts.length-1) || seen.has(r.account) || !roles.includes(r.role) || !(r.target===null || boundedInt(r.target,0,maxIncome)) || !boundedInt(r.protected,0,maxIncome) || !boundedInt(r.priority,0,100))bad();
    seen.add(r.account);
    if(!removed.includes(r.account))rules.push({account:r.account,role:r.role,target:r.target,protected:r.role==='managed'?0:r.protected,priority:r.priority});
  }
  const t=value.tax;
  if(!t || !boundedInt(t.year,2000,2199) || !['income','social','medicare','paid','reserved'].every(k=>boundedInt(t[k],0,maxIncome)) || !boundedInt(t.periods,1,366))bad();
  if(['federalMode','prMode'].some(k=>t[k]!==undefined&&!['review','quarterly','annual'].includes(t[k])))bad();
  let overflow=value.overflow;
  if(overflow!==null && !boundedInt(overflow,0,accounts.length-1))bad();
  if(overflow!==null && (removed.includes(overflow) || rules.some(r=>r.account===overflow&&['managed','ivu'].includes(r.role))))overflow=null;
  const details=value.details===undefined?undefined:validateProfileDetails(value.details);
  return {version:1,...(details===undefined?{}:{details}),profiles:[...value.profiles],jurisdiction:value.jurisdiction.trim(),horizon:value.horizon,rules,overflow,...(value.allocationMode===undefined?{}:{allocationMode:value.allocationMode}),tax:{year:t.year,income:t.income,social:t.social,medicare:t.medicare,paid:t.paid,reserved:t.reserved,periods:t.periods,...(t.federalMode===undefined?{}:{federalMode:t.federalMode}),...(t.prMode===undefined?{}:{prMode:t.prMode})}};
}
const profileDetailKeys=['services','products','salesTax','employees','estimated','selfEmployment','payroll','family'];
function validateProfileDetails(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!profileDetailKeys.includes(k))||Object.values(value).some(v=>!['yes','no','unknown'].includes(v)))throw Error('Revisa las respuestas del perfil.');
  return Object.fromEntries(profileDetailKeys.map(k=>[k,value[k]||'unknown']));
}
function smartStarterBuckets(profiles,details={}){
  const business=profiles.some(p=>['independent','business','company','mixed'].includes(p));
  const family=profiles.includes('family');
  return [{name:business?'Ingresos del negocio':'Ingresos',role:'income'},{name:'Responsabilidades',role:'responsibilities'},{name:'Gastos personales',role:'personal'},{name:'Ahorros',role:'savings'},...(business||details.estimated==='yes'||details.selfEmployment==='yes'?[{name:'Contribuciones',role:'tax'}]:[]),...(business?[{name:'Gastos del negocio',role:'responsibilities'}]:[]),...(business&&details.products==='yes'?[{name:'Inventario y materiales',role:'responsibilities'}]:[]),...(business&&(details.employees==='yes'||(profiles.includes('company')&&details.employees!=='no'))?[{name:'Nómina',role:'responsibilities'}]:[]),...(business&&details.salesTax==='yes'?[{name:'Impuesto sobre ventas',role:'ivu'}]:[]),...(family?[{name:'Hogar',role:'responsibilities'}]:[]),...(family&&details.family==='yes'?[{name:'Fondos de terceros',role:'managed'}]:[])];
}
function suggestedAccountRole(name,config){
  const n=String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const business=config.profiles.some(p=>['independent','business','company','mixed'].includes(p));
  if(/^(ivu|impuesto sobre ventas)$/.test(n)&&config.details?.salesTax==='yes')return 'ivu';
  if(/^(fondos de terceros|aportaciones de terceros)$/.test(n)&&config.profiles.includes('family'))return 'managed';
  if(/^(ingresos|ingresos del negocio|business|cuenta negocio|negocio)$/.test(n))return 'income';
  if(/^(responsabilidades|hogar|gastos del hogar|pagos)$/.test(n))return 'responsibilities';
  if(business&&/^(gastos del negocio|materiales|inventario y materiales|nomina)$/.test(n))return 'responsibilities';
  if(/^(gastos personales|sueldo personal)$/.test(n))return 'personal';
  if(/^(ahorros|fondo de emergencia|ahorros personales)$/.test(n))return 'savings';
  if(/^(contribuciones|reserva contributiva)$/.test(n))return 'tax';
  return 'other';
}
// Fetch the saved connection list, then refresh each eligible institution independently.
// Never retries a failed provider call or creates/reconnects an Item.
// Never display raw provider payloads, credentials, or request headers.
const bankRecoveryCodes=['ITEM_LOGIN_REQUIRED','ITEM_LOCKED','RATE_LIMIT'];
function bankLinkRecoveryCode(error){
 const code=error?.error_code;
 if(error?.error_type==='RATE_LIMIT_EXCEEDED'||code==='RATE_LIMIT_EXCEEDED'||typeof code==='string'&&/^[A-Z0-9_]+_RATE_LIMIT_EXCEEDED$/.test(code))return 'RATE_LIMIT';
 return bankRecoveryCodes.includes(code)?code:null;
}
function bankRecoveryCode(reason){const code=typeof reason==='string'?reason.match(/^(?:Plaid(?: Production)?: )([A-Z][A-Z0-9_]{1,79})$/)?.[1]:null;return bankLinkRecoveryCode({error_code:code});}
function bankCooldown(item,now=Date.now()){return Number(item?.connection_health?.retry_after)>now;}
function bankNeedsLogin(item){return item?.connection_health?.needs_reconnect===true;}
function bankSyncPaused(item,now=Date.now()){return bankCooldown(item,now)||bankNeedsLogin(item);}
function bankConnectionStale(item){return !!item?.connection_health;}
function bankRecoveryText(code){
 return code==='RATE_LIMIT'?'Demasiados intentos o solicitudes. La conexión está en pausa; espera antes de volver a intentar.':code==='ITEM_LOCKED'?'El banco ha bloqueado el acceso (ITEM_LOCKED). Verifica o desbloquea el acceso en la app oficial del banco antes de volver a conectar.':code==='ITEM_LOGIN_REQUIRED'?'Necesitas volver a conectar este banco antes de actualizarlo.':null;
}
function bankStampFresh(stamp,now=Date.now()){
 const time=Date.parse(stamp);
 return Number.isFinite(time)&&Number.isFinite(now)&&time<=now&&now-time<=86400000;
}
function bankConnectionLabel(item,now=Date.now()){
 if(bankCooldown(item,now))return 'En pausa por seguridad';
 if(bankNeedsLogin(item))return 'Requiere reconexión';
 if(bankConnectionStale(item))return 'Pendiente de actualización';
 if([bankBalanceStamp(item),bankTransactionStamp(item)].some(v=>!bankStampFresh(v,now)))return 'Datos desactualizados';
 return 'Conectado';
}
function bankSyncErrorLabel(message,status){
 const code=typeof message==='string'?message.match(/^Plaid Production: ([A-Z][A-Z0-9_]{1,79})$/)?.[1]:null;
 if(code)return 'Plaid: '+code;
 if(message==='Database operation failed or revision conflict')return 'Conflicto de guardado; vuelve a consultar.';
 if(message==='Incomplete bank balance response')return 'Respuesta de balances incompleta.';
 if(Number.isInteger(status)&&status>=400&&status<=599)return 'Solicitud rechazada (HTTP '+status+').';
 return 'No se pudo confirmar la actualización.';
}
async function readBankSyncError(error,data){
 let detail=data?.error;
 if(!detail&&typeof error?.context?.clone==='function'){
  try{detail=(await error.context.clone().json())?.error;}catch{}
 }
 return bankSyncErrorLabel(detail,error?.context?.status);
}
async function refreshConnectedBanks({request,canSync,isCurrent,onData,itemId=null,onFailure=()=>{}}){
 const check=()=>{if(!isCurrent())throw Error('La sesión cambió.');};
 check();let data=await request({action:'list'});check();
 if(!Array.isArray(data?.items))throw Error('No se pudo leer la lista de bancos.');
 onData(data);
 const ids=[...new Set(data.items.filter(i=>i.status==='connected'&&typeof i.id==='string'&&(itemId===null||i.id===itemId)).map(i=>i.id))];
 if(!canSync())return {mode:'readOnly',updated:0,failed:0,total:ids.length};
 const split=data.pilot_split_sync===true;
 let updated=0,failed=0,balances=0,transactions=0,partial=0;
 const report=mode=>({mode,updated,failed,total:ids.length,...(split?{balances,transactions,partial}:{})});
 for(const id of ids){
  check();
  if(!canSync())return report('blocked');
  const existing=data.items.find(i=>i.id===id);
  if(data.reconnect_pending?.item_id===id&&Number(data.reconnect_pending.expires)>Date.now()){failed++;onFailure({itemId:id,institution:existing?.institution_name||'Institución bancaria',action:'sync',reason:'Reconexión pendiente; termina o cancela la sesión.'});continue;}
  if(bankSyncPaused(existing)){failed++;onFailure({itemId:id,institution:existing?.institution_name||'Institución bancaria',action:'sync',reason:bankRecoveryText(bankCooldown(existing)?'RATE_LIMIT':existing?.connection_health?.code)||'Necesita reconexión.'});continue;}
  let successes=0,needsRefresh=false;
  for(const action of split?['sync_balance','sync_transactions']:['sync']){
   check();
   if(!canSync())return report('blocked');
   try{
    const result=await request({action,item_id:id});check();
    if(!Array.isArray(result?.items)||!result.items.some(i=>i.id===id&&i.status==='connected'))throw Error('Respuesta de sincronización incompleta.');
    data=result;onData(data);successes++;
    if(action==='sync_balance')balances++;
    if(action==='sync_transactions')transactions++;
   }catch(e){
    check();const code=bankRecoveryCode(e?.bankSyncReason);
    onFailure({itemId:id,institution:data.items.find(i=>i.id===id)?.institution_name||'Institución bancaria',action,reason:bankRecoveryText(code)||(typeof e?.bankSyncReason==='string'?e.bankSyncReason:'No se pudo confirmar la actualización.')});
    if(code){needsRefresh=true;break;} // Do not make a second provider call for the same bank.
   }
  }
  if(needsRefresh){check();try{const latest=await request({action:'list'});check();if(Array.isArray(latest?.items)){data=latest;onData(data);}}catch{check();}}
  if(successes===(split?2:1))updated++;
  else {failed++;if(successes)partial++;}
 }
 return report('complete');
}
function bankBalanceStamp(item){return Object.hasOwn(item,'balance_synced_at')?item.balance_synced_at:item.synced_at;}
function bankTransactionStamp(item){return Object.hasOwn(item,'transactions_synced_at')?item.transactions_synced_at:item.synced_at;}
// The same provider account cannot establish independent balances for multiple buckets.
function duplicateBankAccountLink(account,items){
 const id=account?.account_id;
 return typeof id==='string'&&id.length>0&&items.flatMap(item=>item.accounts||[]).filter(a=>a.account_id===id).length!==1;
}
// View-only comparison. A bank balance never becomes a ledger balance or increases spendable funds.
function linkedBucketEvidence(data,bucket,items,now){
 if(!Number.isInteger(bucket)||data.removedAccounts?.includes(bucket)||!data.accounts[bucket])return null;
 const links=items.flatMap(item=>(item.accounts||[]).filter(a=>a.bucket===bucket).map(a=>({item,a})));
 if(!links.length)return null;
 if(links.length!==1)return {status:'review'};
 const {item,a}=links[0],stamp=Date.parse(bankBalanceStamp(item));
 if(item.status!=='connected'||a.bucketName!==data.accounts[bucket]||a.type!=='depository'||a.balances?.iso_currency_code!=='USD'||duplicateBankAccountLink(a,items))return {status:'review'};
 const cents=value=>Number.isFinite(value)&&Number.isSafeInteger(Math.round(value*100))?Math.round(value*100):null;
 const current=cents(a.balances.current),available=cents(a.balances.available);
 if(bankConnectionStale(item)||!Number.isFinite(stamp)||!Number.isFinite(now)||stamp>now||now-stamp>86400000)return {status:'stale',current,available,stamp:bankBalanceStamp(item)};
 return {status:current===null?'missing':'fresh',current,available,stamp:bankBalanceStamp(item)};
}
function recordedCardDebt(data,day){
 return sum((data.creditCards||[]).map(c=>Math.max(0,c.opening+sum(c.movements.filter(m=>m.day<=day).map(m=>['payment','refund'].includes(m.kind)?-m.amount:m.amount)))));
}
// Separate debts already earmarked in their original funding accounts from
// older/unassigned card debt. Apply payments to that paying account first,
// then oldest balances; do not release more than the recorded debt decreases.
function cardBankEvidence(card,bank){
 if(!card.bankLink)return null;
 if(!bank)return {status:'review'};
 const {itemId,accountId}=card.bankLink,links=bank.items.flatMap(item=>(item.accounts||[]).filter(a=>a.account_id===accountId).map(a=>({item,a})));
 if(links.length!==1)return {status:'review'};
 const {item,a}=links[0],stamp=bankBalanceStamp(item);
 if(item.id!==itemId||item.status!=='connected'||a.type!=='credit'||a.balances?.iso_currency_code!=='USD'||!Number.isFinite(a.balances.current)||!bankStampFresh(stamp,bank.now)||bankConnectionStale(item))return {status:'review'};
 return {status:'fresh',reported:Math.max(0,Math.round(a.balances.current*100)),item,a};
}
function linkedCardNeedsReview(data,day,bank){return (data.creditCards||[]).some(c=>{if(!c.bankLink)return false;const e=cardBankEvidence(c,bank),debt=Math.max(0,c.opening+sum(c.movements.filter(m=>m.day<=day).map(m=>['payment','refund'].includes(m.kind)?-m.amount:m.amount)));return e?.status!=='fresh'||e.reported!==debt;});}
function cardFundingBreakdown(data,day){
 const assigned=new Map();let unassigned=0;
 for(const c of data.creditCards||[]){
  const lots=[];let credit=0;
  if(c.opening>0)lots.push({account:null,amount:c.opening});
  const moves=c.movements.map((m,i)=>({m,i})).filter(x=>x.m.day<=day).sort((a,b)=>a.m.day.localeCompare(b.m.day)||a.i-b.i);
  for(const {m} of moves){
   if(['payment','refund'].includes(m.kind)){
    let left=m.amount;
    const ordered=m.settlement?[...lots.filter(l=>l.account===m.settlement.account),...lots.filter(l=>l.account!==m.settlement.account)]:[...lots.filter(l=>l.account===null),...lots.filter(l=>l.account!==null)];
    for(const l of ordered){const paid=Math.min(l.amount,left);l.amount-=paid;left-=paid;if(!left)break;}
    credit+=left;
   }else{const offset=Math.min(credit,m.amount);credit-=offset;const amount=m.amount-offset;if(amount)lots.push({account:m.billPayment?.fundingAccount??null,amount});}
  }
  for(const l of lots){if(l.account===null)unassigned+=l.amount;else assigned.set(l.account,(assigned.get(l.account)||0)+l.amount);}
 }
 return {assigned,unassigned,total:unassigned+sum([...assigned.values()])};
}
function assignedCardReserve(data,account,day){return cardFundingBreakdown(data,day).assigned.get(account)||0;}
function unassignedCardDebt(data,day){return cardFundingBreakdown(data,day).unassigned;}
function cardReserveOverlap(data,rows,day){
 if(!recordedCardDebt(data,day))return false;
 const names=(data.creditCards||[]).map(c=>String(c.label).toLowerCase().trim()).filter(n=>n.length>=4);
 const related=name=>/tarjeta|mastercard|credit card|visa|paypal/.test(String(name).toLowerCase())||names.some(n=>String(name).toLowerCase().includes(n));
 return rows.some(r=>r.required>0&&related(r.bill.name))||(data.subBuckets||[]).some(s=>s.reserved>0&&related(s.name));
}
// Use only explicit reconciliation IDs. Same amount/date is not proof of a bank match.
function bankOutflowUnconfirmed(data,account,day,bank,evidence){
 if(!bank||!evidence?.stamp)return false;
 const when=new Date(evidence.stamp);
 const date=when.getFullYear()+'-'+String(when.getMonth()+1).padStart(2,'0')+'-'+String(when.getDate()).padStart(2,'0');
 const linked=e=>!!e.bankMovementId&&bank.items.some(item=>(item.accounts||[]).some(x=>x.bucket===account&&(item.transactions||[]).some(t=>t.account_id===x.account_id&&!t.pending&&!t.removed&&t.reconciliation?.movementId===e.bankMovementId)));
 const recent=e=>!e.archived&&e.day>=date&&e.day<=day&&!linked(e);
 return (data.expenses||[]).some(e=>e.account===account&&recent(e))||(data.manualTransfers||[]).some(e=>e.source===account&&recent(e));
}
// Draft only: use scheduled commitments, not bank balances, to determine a funding target.
function redistributionBankLimit(data,account,items,now){
 const links=items.flatMap(item=>(item.accounts||[]).filter(a=>a.bucket===account).map(a=>({item,a})));
 if(!links.length)return {kind:'manual',limit:null};
 if(links.length!==1)return {kind:'review',limit:0};
 const {item,a}=links[0],stamp=Date.parse(bankBalanceStamp(item));
 if(item.status!=='connected'||a.bucketName!==data.accounts[account]||a.type!=='depository'||a.balances?.iso_currency_code!=='USD'||duplicateBankAccountLink(a,items))return {kind:'review',limit:0};
 if(bankConnectionStale(item)||!Number.isFinite(now)||!Number.isFinite(stamp)||stamp>now||now-stamp>86400000)return {kind:'stale',limit:0};
 const current=a.balances.current,available=a.balances.available;
 if(!Number.isFinite(current)||!Number.isFinite(available))return {kind:'missing',limit:0};
 const scaled=Math.min(current,available)*100,nearest=Math.round(scaled);
 // Normalize floating-point noise at exact USD cents, but round actual fractional cents down.
 const cents=Math.abs(scaled-nearest)<1e-7?nearest:Math.floor(scaled);
 if(!Number.isSafeInteger(cents))return {kind:'missing',limit:0};
 return {kind:'bank',limit:cents}; // A negative balance is a deficit, not zero.
}
// Compare bank and ledger without treating unrecorded balances as spendable.
function bankLiquidityReviewStatus(evidenceKind,hasFutureMovement){
 if(evidenceKind!=='bank')return evidenceKind;
 return hasFutureMovement?'future':null;
}
function bucketLiquidityGuidance(data,day,bank,d=smartDashboard(data,day)){
 if(!bank||!data.smartFinance)return [];
 const rows=billForecast(data.bills,[],data.removedAccounts||[],day,d.horizon).rows;
 const coupled=coupleLedger(data.coupleFinances||[]).locations;
 const futureAccounts=new Set();
 for(const e of data.entries||[])if(!e.archived&&e.day>day){
  futureAccounts.add(e.source);
  for(let i=0;i<(e.parts||[]).length;i++)if(i!==e.source&&e.parts[i]>0&&e.done?.[i])futureAccounts.add(i);
 }
 for(const e of data.expenses||[])if(!e.archived&&e.day>day)futureAccounts.add(e.account);
 for(const e of data.manualTransfers||[])if(!e.archived&&e.day>day){futureAccounts.add(e.source);futureAccounts.add(e.destination);}
 const goalAccounts=new Set((data.goalPlan?.items||[]).filter(g=>g.amount>0||g.funded>0).map(g=>g.account));
 return data.accounts.flatMap((name,i)=>{
  if(data.removedAccounts?.includes(i))return [];
  const evidence=redistributionBankLimit(data,i,bank.items,bank.now);
  if(evidence.kind==='manual')return [];
  const a=d.accounts.find(a=>a.account===i),rule=data.smartFinance.rules.find(r=>r.account===i);
  if(!a||isManaged(data,i)||isIvu(data,i))return [{account:i,status:'protected'}];
  const extra=Math.max(0,(coupled.get(i)?.balance||0)-subBucketCoupleReserve(data,i))+Math.max(0,subBucketExtra(data,i,rows,true)-subBucketExtra(data,i,rows));
  const required=Math.max(a.required+extra,rule?.target||0);
  const reviewStatus=bankLiquidityReviewStatus(evidence.kind,futureAccounts.has(i));
  if(reviewStatus)return [{account:i,status:reviewStatus,required}];
  const bankAdjusted=evidence.limit-a.pendingOut,confirmed=Math.min(a.adjusted,bankAdjusted);
  const gap=Math.max(0,required-confirmed),bankGap=Math.max(0,required-bankAdjusted);
  const eligible=['income','personal','responsibilities'].includes(rule?.role)&&!goalAccounts.has(i);
  const restricted=d.unassigned>0||d.taxNeeded>0||d.ivuOutstanding>0||(coupled.get(null)?.balance||0)>0;
  return [{account:i,status:'confirmed',required,obligations:a.required,additionalReserves:extra,manualTarget:rule?.target||0,covered:Math.min(required,Math.max(0,confirmed)),gap,bankGap,bankAdjusted,registeredAdjusted:a.adjusted,unreconciled:bankAdjusted-a.adjusted,confirmedSurplus:eligible&&!restricted?Math.max(0,confirmed-required):0}];
 });
}
function profileReserveGuidance(data,config,day){
 const cfg=validateSmartConfig(config,data.accounts,data.removedAccounts||[]);
 if(!cfg||!billDay(day))throw Error('Revisa tu perfil y la fecha.');
 const active=data.accounts.map((_,i)=>i).filter(i=>!data.removedAccounts?.includes(i));
 const forecast=billForecast(data.bills||[],data.accounts.map(()=>0),data.removedAccounts||[],day,cfg.horizon);
 const soon=shiftBillDay(day,7);
 return active.map(i=>{
  const old=cfg.rules.find(r=>r.account===i)||{account:i,role:'other',target:null,protected:0,priority:0};
  const suggested=suggestedAccountRole(data.accounts[i],cfg);
  const role=old.role==='other'&&!['managed','ivu'].includes(suggested)?suggested:old.role;
  const excluded=['managed','ivu'].includes(role)||['managed','ivu'].includes(suggested);
  const rows=forecast.rows.filter(r=>r.bill.account===i&&r.count>0);
  const calendar=sum(rows.map(r=>r.required));
  const recurring=sum((data.bills||[]).filter(b=>b.account===i&&b.due&&b.frequency!=='once').map(b=>b.amount*(fundingPeriods[b.frequency]||0)));
  const monthly=Math.ceil(recurring/12);
  const extra=subBucketExtra(data,i,forecast.rows,true)+subBucketCoupleReserve(data,i);
  const required=calendar+old.protected+extra;
  const priority=excluded?old.priority:Math.max(old.priority,rows.some(r=>r.overdue)?90:rows.some(r=>r.bill.due<=soon)?80:calendar?60:monthly?40:role==='tax'?30:role==='personal'?30:role==='savings'?20:role==='income'?10:0);
  // Preserve existing user limits. For recurring commitments, this is only a
  // suggested buffer for the selected horizon, not a lifetime savings target.
  const savedGoal=data.goalPlan?.items.find(g=>g.account===i&&g.kind==='goal');
  const target=excluded||old.target!==null?old.target:required>0&&required<=maxIncome&&role!=='other'&&role!=='income'&&role!=='personal'&&role!=='savings'?required:!required&&role==='savings'&&savedGoal?savedGoal.amount:null;
  const rule=excluded?old:{...old,role,target,priority};
  return {account:i,rule,calendar,monthly,extra,required,overdue:rows.some(r=>r.overdue),soon:rows.some(r=>r.bill.due<=soon),excluded,review:excluded||role==='other'||old.target!==null&&old.target<required||required>maxIncome,changed:JSON.stringify(rule)!==JSON.stringify(old)};
 });
}
// Explicit user-selected cadence and number of contributions. Do not silently
// annualize remaining payments or add a tax estimate on top of the calendar.
function taxGoalContribution(data,account,cadence,periods,items){
 const cfg=data.smartFinance,t=cfg?.tax;
 if(!t||!Object.hasOwn(fundingPeriods,cadence)||!boundedInt(periods,1,366))throw Error('Selecciona la frecuencia y los aportes restantes.');
 const taxAccounts=cfg.rules.filter(r=>r.role==='tax'&&!data.removedAccounts?.includes(r.account)).map(r=>r.account);
 if(!taxAccounts.includes(account))throw Error('Elige una cuenta dedicada a contribuciones.');
 const need=Math.max(0,t.income+t.social+t.medicare-t.paid-t.reserved);
 if(!need)throw Error('No hay una reserva adicional calculada. Verifica los importes en Contribuciones.');
 if((data.bills||[]).some(b=>b.due&&taxAccounts.includes(b.account)))throw Error('Ya tienes pagos en cuentas contributivas. Revisa el calendario y define el aporte manualmente para no duplicarlo.');
 if(items.some(i=>taxAccounts.includes(i.account)&&i.account!==account&&i.amount>0))throw Error('Ya tienes otra meta contributiva. Revisa los importes para no reservar dos veces.');
 const current=items.find(i=>i.account===account);
 if(current?.kind==='goal')throw Error('Esta cuenta ya tiene una meta con plazo. Revisa el aporte de esa meta antes de sustituirla.');
 if(current&&!Object.hasOwn(fundingPeriods,current.cadence))throw Error('Revisa la frecuencia del aporte actual.');
 const perPeriod=Math.ceil(need/periods);
 const existing=current?Math.ceil(current.amount*fundingPeriods[current.cadence]/fundingPeriods[cadence]):0;
 const amount=Math.max(existing,perPeriod);
 if(!boundedInt(amount,1,maxIncome))throw Error('La reserva excede el límite permitido.');
 return {account,need,perPeriod,amount,cadence,periods,existing,year:t.year};
}
function profileGoalDraft(data){
  const cfg=data.smartFinance;
  if(!cfg)throw Error('Guarda primero tu perfil financiero.');
  const active=data.accounts.map((_,i)=>i).filter(i=>!data.removedAccounts?.includes(i));
  const role=i=>cfg.rules.find(r=>r.account===i)?.role||'other';
  const protectedRole=i=>['managed','ivu'].includes(role(i));
  const totals=data.accounts.map(()=>0);
  let unassigned=0,oneTime=0,conflicts=0,raised=0;
  for(const b of data.bills||[]){
    if(!b.due)continue;
    if(b.account===null||!active.includes(b.account)||protectedRole(b.account)){unassigned++;continue;}
    if(b.frequency==='once'){oneTime++;continue;}
    totals[b.account]+=b.amount*(fundingPeriods[b.frequency]||0);
  }
  const purpose={income:'Recibir ingresos antes de distribuirlos',responsibilities:'Cubrir responsabilidades registradas',personal:'Sueldo y gastos personales',savings:'Ahorrar para metas y emergencias',tax:'Reservar contribuciones propias verificadas',ivu:'Separar impuesto sobre ventas recaudado',managed:'Administrar fondos ajenos sin repartirlos',other:'Definir propósito'};
  const items=active.map(i=>{
    const old=data.goalPlan?.items.find(x=>x.account===i);
    const base={account:i,purpose:old?.purpose||data.purposes[i]||purpose[role(i)],kind:'recurring',amount:0,cadence:'monthly',funded:0,months:12};
    if(protectedRole(i))return {...base,externalAmount:old?.externalAmount||0,externalCadence:old?.externalCadence||'monthly',budgetAmount:old?.budgetAmount??null,budgetCadence:old?.budgetCadence||'monthly'};
    if(old?.kind==='goal'){
      if(totals[i]>0)conflicts++;
      return {...old,purpose:base.purpose};
    }
    if(old&&old.amount>0){
      const minimum=Math.ceil(totals[i]/fundingPeriods[old.cadence]);
      if(minimum>old.amount)raised++;
      return {...old,purpose:base.purpose,amount:Math.max(old.amount,minimum)};
    }
    return {...base,amount:Math.ceil(totals[i]/12)};
  });
  const eligible=active.filter(i=>!protectedRole(i));
  const remainder=eligible.includes(data.goalPlan?.remainderAccount)?data.goalPlan.remainderAccount:eligible.includes(cfg.overflow)?cfg.overflow:eligible.find(i=>role(i)==='personal')??eligible.find(i=>role(i)==='savings')??-1;
  return {items,remainderAccount:remainder,income:data.goalPlan?.income||0,cadence:data.goalPlan?.cadence||'monthly',unassigned,oneTime,conflicts,raised};
}
// Read-only review; never changes approved rates or financial records.
function profilePlanReview(data,day){
  if(!data.smartFinance||!data.accounts.length)return null;
  const draft=profileGoalDraft(data),plan=data.goalPlan;
  if(!plan)return {kind:'missing',draft};
  if(draft.remainderAccount<0||draft.conflicts||draft.unassigned)return {kind:'review',draft};
  let proposal;
  try{proposal=proposeGoalRates(data,draft);}catch{return {kind:'review',draft};}
  if(!proposal.feasible)return {kind:'deficit',draft,shortfall:proposal.shortfall};
  const rates=day>=nextPlanStart&&data.nextRates?data.nextRates:data.rates;
  const changed=proposal.rates.some((r,i)=>r!==rates[i]);
  const newAccount=draft.items.some(i=>!plan.items.some(p=>p.account===i.account));
  return {kind:changed||newAccount||draft.raised||data.provisional?'changed':'current',draft,proposal};
}
function profilePlanMessage(review){
  if(!review)return '';
  if(review.kind==='missing')return 'Prepara una propuesta con tus ingresos y responsabilidades. Recibir dinero en una cuenta no significa que deba quedarse allí.';
  if(review.kind==='deficit')return 'Tus compromisos y metas superan el ingreso indicado por '+money(review.shortfall)+' al mes. Revisa el plan antes de gastar.';
  if(review.kind==='review')return 'Revisa pagos sin cuenta asignada, cuentas protegidas y metas de ahorro que también cubren pagos. No se aplicó ningún cambio.';
  if(review.kind==='changed')return 'Tus cuentas, compromisos o porcentajes requieren revisión. Calcula una nueva propuesta y apruébala antes de aplicarla.';
  return 'Tu reparto coincide con la propuesta basada en los datos registrados. Verifica si faltan gastos o metas.';
}
function smartProposalInput(data,amount,day,config) {
  const plan=validateSmartConfig(config,data.accounts,data.removedAccounts||[]);
  if(!plan)throw Error('Guarda tu configuración inteligente primero.');
  const active=data.accounts.map((_,i)=>i).filter(i=>!data.removedAccounts?.includes(i));
  const rates=day>=nextPlanStart&&data.nextRates?data.nextRates:data.rates;
  const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
  const bills=billForecast(data.bills,posted,data.removedAccounts||[],day,plan.horizon);
  // Keep the full planning horizon for limits and protected cash. Only already
  // reserved funds and payments due within the next week displace base rates.
  const upcoming=Array.from({length:Math.min(billSoonDays,plan.horizon)+1},(_,offset)=>billForecast(data.bills,posted,data.removedAccounts||[],day,offset));
  return {income:amount,overflowId:plan.overflow===null?null:String(plan.overflow),accounts:active.map(i=>{
    const r=plan.rules.find(r=>r.account===i);
    const managed=['managed','ivu'].includes(r?.role);
    const pendingOut=data.entries.reduce((n,e)=>e.archived||e.source!==i? n : n+e.parts.reduce((s,p,j)=>s+(j!==i&&!e.done[j]&&!e.cancelled?.includes(j)?p:0),0),0);
    const protectedCash=(r?.protected||0)+subBucketCoupleReserve(data,i)+assignedCardReserve(data,i,day);
    const requiredFor=(forecast,goals)=>protectedCash+(forecast.accounts.find(g=>g.account===i)?.required||0)+subBucketExtra(data,i,forecast.rows,goals);
    const required=managed?0:requiredFor(bills,true);
    const urgentSchedule=upcoming.map(forecast=>managed?0:requiredFor(forecast,false));
    return {id:String(i),rate:rates[i],balance:posted[i]-pendingOut,target:r?.target??null,required,urgentSchedule,priority:r?.priority??0,managed};
  })};
}

// Forecast only; never writes balances, expenses, or projected income.
function smartForecastInput(data,day,days,planIncome,newBill,stress=0){
  const config=validateSmartConfig(data.smartFinance,data.accounts,data.removedAccounts||[]);
  if(!config)throw Error('Configura primero Smart Setup.');
  if(!billDay(day)||!boundedInt(days,1,90)||!billDay(shiftBillDay(day,days))||!boundedInt(stress,0,100))throw Error('Horizonte inválido.');
  const end=shiftBillDay(day,days),removed=data.removedAccounts||[],active=data.accounts.map((_,i)=>i).filter(i=>!removed.includes(i));
  const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
  const outgoing=Array(data.accounts.length).fill(0);
  for(const e of data.entries)if(!e.archived)for(let i=0;i<e.parts.length;i++)if(i!==e.source&&!e.done[i]&&!e.cancelled?.includes(i))outgoing[e.source]+=e.parts[i];
  const subRows=billForecast(data.bills,posted,removed,day,days).rows;
  const accounts=active.map(i=>{const rule=config.rules.find(r=>r.account===i);return {id:String(i),balance:posted[i]-outgoing[i],protected:(rule?.protected||0)+subBucketExtra(data,i,subRows)+subBucketCoupleReserve(data,i)+assignedCardReserve(data,i,day),managed:['managed','ivu'].includes(rule?.role)};});
  if(!accounts.some(a=>!a.managed))throw Error('Necesitas al menos una cuenta propia.');
  const events=[];
  function addBill(b){
    if(!b.due||b.due>end)return;
    const account=b.account===null?null:String(b.account);
    const overdue=billOccurrencesThrough(b,shiftBillDay(day,-1));
    if(overdue)events.push({day,account,amount:-billRequired(b,overdue),kind:'bill',label:b.name+' (vencido)'});
    let due=b.due;
    if(overdue){
      if(b.frequency==='once')return;
      due=billDaySteps[b.frequency]?shiftBillDay(due,overdue*billDaySteps[b.frequency]):shiftBillMonth(due,overdue*billMonthSteps[b.frequency],b.anchor);
    }
    while(due&&due<=end){events.push({day:due,account,amount:-(due===b.due?billRemaining(b):b.amount),kind:'bill',label:b.name});if(events.length>50000)throw Error('Demasiados movimientos para el horizonte.');due=nextBillDue(b,due);}
  }
  for(const b of data.bills)addBill(b);
  if(newBill){
    if(!boundedInt(newBill.amount,1,maxIncome)||!billDay(newBill.due)||newBill.due<day||!['weekly','biweekly','monthly','once'].includes(newBill.frequency)||!accounts.some(a=>a.id===String(newBill.account)&&!a.managed))throw Error('Revisa el nuevo compromiso simulado.');
    addBill({...newBill,name:'Nuevo compromiso (simulado)',anchor:Number(newBill.due.slice(8))});
  }
  if(planIncome&&planIncome.amount){
    if(!boundedInt(planIncome.amount,1,maxIncome)||!billDay(planIncome.due)||planIncome.due<day||!['weekly','biweekly','monthly','once'].includes(planIncome.frequency))throw Error('Revisa los ingresos proyectados.');
    const amount=Math.floor(planIncome.amount*(100-stress)/100),schedule={...planIncome,anchor:Number(planIncome.due.slice(8))};
    for(let due=schedule.due;due&&due<=end;due=nextBillDue(schedule,due)){
      if(!amount)continue;
      if(planIncome.account==='rates'){
        const rates=due>=nextPlanStart&&data.nextRates?data.nextRates:data.rates;
        if(accounts.some(a=>a.managed&&rates[Number(a.id)]!==0))throw Error('El reparto incluye fondos de terceros. Corrige los porcentajes o selecciona una cuenta propia.');
        const parts=allocate(amount,rates);
        for(const a of accounts)if(parts[Number(a.id)])events.push({day:due,account:a.id,amount:parts[Number(a.id)],kind:'income',label:'Ingreso proyectado (reparto habitual)'});
      }else{
        if(!accounts.some(a=>a.id===String(planIncome.account)&&!a.managed))throw Error('Selecciona una cuenta propia para el ingreso.');
        events.push({day:due,account:String(planIncome.account),amount,kind:'income',label:'Ingreso proyectado'});
      }
    }
  }
  return {start:day,days,accounts,events};
}

function isManaged(data,i){return data.smartFinance?.rules.some(r=>r.account===i&&r.role==='managed')===true;}
function sharedLedger(data){
  const byId=new Map(),reimbursed=new Map();
  for(const e of data.expenses)if(e.shared){
    if(byId.has(e.shared.id))throw Error('El identificador del gasto compartido está repetido.');
    byId.set(e.shared.id,e);
  }
  for(const m of data.manualTransfers)if(m.sharedId){
    const e=byId.get(m.sharedId);
    if(!e||m.source!==e.shared.account||m.destination!==e.account||m.day<e.day||Boolean(m.archived)!==Boolean(e.archived))throw Error('El reembolso debe corresponder al gasto compartido. Elimina primero sus reembolsos si deseas modificar o eliminar ese gasto.');
    const amount=(reimbursed.get(m.sharedId)||0)+m.amount;
    if(amount>e.shared.amount)throw Error('Los reembolsos superan la parte de la otra persona.');
    reimbursed.set(m.sharedId,amount);
  }
  return [...byId.values()].map(e=>({expense:e,reimbursed:reimbursed.get(e.shared.id)||0,pending:e.shared.amount-(reimbursed.get(e.shared.id)||0)}));
}
function recordManagedContribution(data,{day,account,amount}){
  if(!validDay(day)||!boundedInt(account,0,data.accounts.length-1)||data.removedAccounts?.includes(account)||!isManaged(data,account)||!boundedInt(amount,1,maxIncome))throw Error('Selecciona una cuenta activa de terceros y un importe válido.');
  const rates=data.accounts.map((_,i)=>i===account?10000:0);
  return validate({...data,entries:[...data.entries,{day,amount,source:account,rates,parts:allocate(amount,rates),done:data.accounts.map(()=>false),external:true}]});
}
function recordSharedExpense(data,{day,account,other,amount,share,note,category,id}){
  const active=i=>boundedInt(i,0,data.accounts.length-1)&&!data.removedAccounts?.includes(i);
  if(!active(account)||!active(other)||isManaged(data,account)||isIvu(data,account)||!isManaged(data,other)||!boundedInt(share,1,amount)||!boundedInt(amount,1,maxIncome))throw Error('Selecciona una cuenta propia, una cuenta de terceros y una parte válida.');
  return validate({...data,expenses:[...data.expenses,{day,account,amount,note,category,shared:{id,account:other,amount:share}}]});
}
function recordSharedReimbursement(data,{id,day,amount}){
  const row=sharedLedger(data).find(r=>r.expense.shared.id===id&&!r.expense.archived);
  if(!row||!boundedInt(amount,1,row.pending)||!validDay(day)||day<row.expense.day)throw Error('El reembolso no corresponde a un importe pendiente.');
  const source=row.expense.shared.account,destination=row.expense.account;
  if(data.removedAccounts?.includes(source)||data.removedAccounts?.includes(destination)||!isManaged(data,source)||isManaged(data,destination))throw Error('Revisa las cuentas asociadas al gasto compartido.');
  const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
  const pendingOut=data.entries.reduce((n,e)=>e.archived||e.source!==source?n:n+e.parts.reduce((s,p,j)=>s+(j!==source&&!e.done[j]&&!e.cancelled?.includes(j)?p:0),0),0);
  if(posted[source]-pendingOut<amount)throw Error('El saldo registrado de terceros, descontando transferencias pendientes, no cubre este reembolso.');
  return validate({...data,manualTransfers:[...data.manualTransfers,{day,source,destination,amount,note:'Reembolso: '+row.expense.note.slice(0,108),sharedId:id}]});
}
function smartPersonalSummary(data,start,end){
  const managed=i=>isManaged(data,i);
  const active=i=>!data.removedAccounts?.includes(i);
  const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
  let income=0,external=0,ownExpense=0,thirdExpense=0,reimbursements=0;
  for(const e of data.entries)if(!e.archived&&active(e.source)&&e.day>=start&&e.day<=end){if(e.external||managed(e.source))external+=e.amount;else income+=e.amount-(e.ivu?.amount||0);}
  for(const e of data.expenses)if(!e.archived&&active(e.account)&&e.day>=start&&e.day<=end){if(e.ivuPayment)continue;if(managed(e.account))thirdExpense+=e.amount;else{ownExpense+=e.amount-(e.shared?.amount||0);thirdExpense+=e.shared?.amount||0;}}
  for(const m of data.manualTransfers)if(!m.archived&&m.sharedId&&m.day>=start&&m.day<=end)reimbursements+=m.amount;
  const pending=sharedLedger(data).filter(r=>!r.expense.archived).reduce((s,r)=>s+r.pending,0);
  return {income,external,ownExpense,thirdExpense,reimbursements,pending,ownBalance:sum(posted.filter((_,i)=>active(i)&&!managed(i))),managedBalance:sum(posted.filter((_,i)=>active(i)&&managed(i)))};
}

function exactPartRates(parts,amount){
  if(!boundedInt(amount,1,maxIncome)||!Array.isArray(parts)||!parts.every(p=>boundedInt(p,0,amount))||sum(parts)!==amount)throw Error('El reparto exacto no suma el ingreso.');
  const scaled=parts.map(p=>p*10000),rates=scaled.map(p=>Math.floor(p/amount));
  const order=parts.map((_,i)=>i).sort((a,b)=>scaled[b]%amount-scaled[a]%amount||a-b);
  for(const i of order.slice(0,10000-sum(rates)))rates[i]++;
  return rates;
}
/* Optional recovery allocation uses only unassigned income retained in an eligible source.
   Existing allocations (including personal, savings and tax) are never reduced. */
function incomeRecoveryAllocation(data,{day,source,amount,parts,retained,confirmed,incoming,bank}){
 const unchanged={parts:[...parts],used:0,rows:[]};
 if(!retained||data.entries.concat(data.expenses,data.manualTransfers).some(e=>!e.archived&&e.day>day))return unchanged;
 const cfg=data.smartFinance,rule=cfg.rules.find(r=>r.account===source),d=smartDashboard(data,day);
 const coupled=coupleLedger(data.coupleFinances||[]).locations;
 if(!['income','responsibilities'].includes(rule?.role)||d.unassigned||d.taxNeeded>0||d.ivuOutstanding>0||(coupled.get(null)?.balance||0)>0||(data.goalPlan?.items||[]).some(r=>r.account===source&&(r.amount>0||r.funded>0)))return unchanged;
 const own=confirmed.find(a=>Number(a.id)===source),sourceAccount=d.accounts.find(a=>a.account===source);
 if(!own||!sourceAccount)return unchanged;
 const extra=i=>Math.max(0,(coupled.get(i)?.balance||0)-subBucketCoupleReserve(data,i));
 const floor=Math.max(own.required+extra(source),rule.target||0);
 const sourceEvidence=bank?redistributionBankLimit(data,source,bank.items,bank.now):{kind:'manual'};
 if(!['manual','bank'].includes(sourceEvidence.kind))return unchanged;
 let balance=own.balance+parts[source];
 // The provider may already include the new deposit: never add it again to bank evidence.
 if(sourceEvidence.kind==='bank')balance=Math.min(balance,sourceEvidence.limit-sourceAccount.pendingOut-(amount-parts[source]));
 let available=Math.min(retained,Math.max(0,balance-floor));
 if(!available)return unchanged;
 const billRows=billForecast(data.bills,[],data.removedAccounts||[],day,cfg.horizon).rows.filter(r=>r.count&&r.bill.account!==source&&cfg.rules.some(x=>x.account===r.bill.account&&x.role==='responsibilities')&&!isManaged(data,r.bill.account)&&!isIvu(data,r.bill.account));
 const totals=new Map(),events=[];
 for(const r of billRows){
  const b=r.bill,id=b.account;
  totals.set(id,(totals.get(id)||0)+r.required);
  if(r.overdue)events.push({account:id,day:b.due,amount:billRequired(b,r.overdue)});
  let due=b.due;
  if(r.overdue)due=b.frequency==='once'?null:billDaySteps[b.frequency]?shiftBillDay(due,r.overdue*billDaySteps[b.frequency]):shiftBillMonth(due,r.overdue*billMonthSteps[b.frequency],b.anchor);
  for(let n=r.overdue;n<r.count&&due;n++,due=nextBillDue(b,due))events.push({account:id,day:due,amount:due===b.due?billRemaining(b):b.amount});
 }
 events.sort((a,b)=>a.day.localeCompare(b.day)||a.account-b.account);
 const next=[...parts],cumulative=new Map(),rows=[];
 for(const event of events){
  if(!available)break;
  const id=event.account,a=confirmed.find(x=>Number(x.id)===id),account=d.accounts.find(x=>x.account===id);
  if(!a||!account)continue;
  const evidence=bank?redistributionBankLimit(data,id,bank.items,bank.now):{kind:'manual'};
  if(!['manual','bank'].includes(evidence.kind))continue;
  const adjusted=evidence.kind==='bank'?Math.min(a.balance,evidence.limit-account.pendingOut):a.balance;
  const cost=(cumulative.get(id)||0)+event.amount;cumulative.set(id,cost);
  const need=Math.max(0,Math.max(0,a.required-totals.get(id))+extra(id)+cost-adjusted-incoming[id]-next[id]);
  const used=Math.min(available,need);
  if(!used)continue;
  next[source]-=used;next[id]+=used;available-=used;
  rows.push({account:id,day:event.day,amount:used});
 }
 return {parts:next,used:sum(rows.map(r=>r.amount)),rows};
}
function adaptiveIncomeProposal(data,{amount,source,day,overflow,engine,recovery=false,bank=null}){
  if(!boundedInt(amount,1,maxIncome)||!validDay(day)||!boundedInt(source,0,data.accounts.length-1)||data.removedAccounts?.includes(source)||isManaged(data,source)||isIvu(data,source))throw Error('Selecciona un ingreso propio y una cuenta activa.');
  if(typeof engine!=='function')throw Error('No se pudo cargar el motor inteligente.');
  const input=smartProposalInput(data,amount,day,data.smartFinance);
  if(overflow!==undefined)input.overflowId=overflow===null?null:String(overflow);
  const incoming=data.accounts.map(()=>0);
  for(const e of data.entries)if(!e.archived&&!e.external&&!isManaged(data,e.source))for(let i=0;i<e.parts.length;i++)if(i!==e.source&&!e.done[i]&&!e.cancelled?.includes(i))incoming[i]+=e.parts[i];
  const confirmed=input.accounts.map(a=>({id:a.id,balance:a.balance,required:a.required,urgentRequired:a.urgentSchedule.at(-1)}));
  for(const a of input.accounts)if(!a.managed)a.balance+=incoming[Number(a.id)];
  const proposal=engine(input);let parts=data.accounts.map(()=>0);
  for(const r of proposal.rows)parts[Number(r.id)]=r.allocated;
  parts[source]+=proposal.retained;
  const recoveryResult=recovery?incomeRecoveryAllocation(data,{day,source,amount,parts,retained:proposal.retained,confirmed,incoming,bank}):{parts,used:0,rows:[]};
  parts=recoveryResult.parts;
  if(parts.some((p,i)=>p&&(isManaged(data,i)||isIvu(data,i)||data.removedAccounts?.includes(i))))throw Error('El reparto incluye una cuenta no elegible.');
  const rates=exactPartRates(parts,amount);
  const gaps=confirmed.filter(a=>!isManaged(data,Number(a.id))).map(a=>({account:Number(a.id),pending:incoming[Number(a.id)],shortfall:Math.max(0,a.required-a.balance),afterNewTransfer:Math.max(0,a.required-a.balance-parts[Number(a.id)]),urgentAfterNewTransfer:Math.max(0,a.urgentRequired-a.balance-parts[Number(a.id)])}));
  return {entry:{day,amount,source,rates,parts,done:data.accounts.map(()=>false),adaptive:true},proposal,gaps,retained:proposal.retained-recoveryResult.used,recovery:recoveryResult};
}

// Dashboard uses registered cash only. Pending receipts and reimbursements are not cash.
function smartDashboard(data,day){
  const cfg=data.smartFinance,active=data.accounts.map((_,i)=>i).filter(i=>!data.removedAccounts?.includes(i));
  const own=active.filter(i=>!isManaged(data,i)),managed=active.filter(i=>isManaged(data,i));
  const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
  const out=data.accounts.map(()=>0),incoming=data.accounts.map(()=>0);
  for(const e of data.entries)if(!e.archived)for(let i=0;i<e.parts.length;i++)if(i!==e.source&&!e.done[i]&&!e.cancelled?.includes(i)){
    out[e.source]+=e.parts[i];incoming[i]+=e.parts[i];
  }
  const horizon=cfg?.horizon||30;
  const bills=billForecast(data.bills,posted,data.removedAccounts||[],day,horizon);
  const groups=new Map(bills.accounts.map(g=>[g.account,g]));
  const accounts=own.map(i=>{
    const r=cfg?.rules.find(r=>r.account===i),role=r?.role||'other',balance=posted[i],adjusted=balance-out[i];
    const required=(groups.get(i)?.required||0)+(r?.protected||0)+(isIvu(data,i)?(ivuLedger(data).find(x=>x.account===i)?.outstanding||0):0)+subBucketExtra(data,i,bills.rows)+subBucketCoupleReserve(data,i)+assignedCardReserve(data,i,day);
    const target=r?.target??null;
    return {account:i,role,balance,adjusted,required,covered:Math.min(required,Math.max(0,adjusted)),shortfall:Math.max(0,required-adjusted),target,targetGap:target===null?null:Math.max(0,target-adjusted),pendingIn:incoming[i],pendingOut:out[i],remaining:Math.max(0,adjusted-required)};
  });
  const unassigned=sum(bills.accounts.filter(g=>g.inactive).map(g=>g.required));
  const summary=smartPersonalSummary(data,day.slice(0,7)+'-01',day);
  const tax=cfg?.tax;
  const taxNeeded=tax?Math.max(0,tax.income+tax.social+tax.medicare-tax.paid-tax.reserved):null;
  const shortfall=sum(accounts.map(a=>a.shortfall))+unassigned;
  const personal=accounts.filter(a=>a.role==='personal');
  const taxAccounts=accounts.filter(a=>a.role==='tax');
  const personalMargin=cfg&&personal.length?sum(personal.map(a=>a.remaining)):null;
  const ivuOutstanding=sum(ivuLedger(data).map(r=>r.outstanding));
  const next=bills.rows.filter(r=>r.count&&r.bill.account!==null&&own.includes(r.bill.account)).sort((a,b)=>a.bill.due.localeCompare(b.bill.due)).slice(0,5).map(r=>({name:r.bill.name,day:r.bill.due,amount:billRemaining(r.bill),account:r.bill.account,overdue:r.overdue}));
  const notices=[];
  if(!cfg)notices.push({kind:'setup',tone:'info'});
  if(unassigned)notices.push({kind:'unassigned',tone:'warning',amount:unassigned});
  if(shortfall>unassigned)notices.push({kind:'shortfall',tone:'warning',amount:shortfall-unassigned});
  const overdue=sum(bills.rows.filter(r=>r.overdue&&(r.bill.account===null||own.includes(r.bill.account)||data.removedAccounts?.includes(r.bill.account))).map(r=>billRequired(r.bill,r.overdue)));
  if(overdue)notices.push({kind:'overdue',tone:'warning',amount:overdue});
  if(sum(own.map(i=>out[i])))notices.push({kind:'pending',tone:'info',amount:sum(own.map(i=>out[i]))});
  if(ivuOutstanding>0)notices.push({kind:'ivu',tone:'warning',amount:ivuOutstanding});
  if(taxNeeded>0)notices.push({kind:'tax',tone:'info',amount:taxNeeded});
  if(summary.pending>0)notices.push({kind:'shared',tone:'info',amount:summary.pending});
  for(const a of accounts.filter(a=>a.target!==null&&a.target>0&&a.targetGap===0&&!a.shortfall))notices.push({kind:'target',tone:'positive',account:a.account});
  return {summary,ivuOutstanding,horizon,until:bills.until,accounts,managedCount:managed.length,required:sum(accounts.map(a=>a.required))+unassigned,covered:sum(accounts.map(a=>a.covered)),shortfall,unassigned,personalMargin,taxNeeded,taxBalance:sum(taxAccounts.map(a=>a.balance)),savingsBalance:sum(accounts.filter(a=>a.role==='savings').map(a=>a.balance)),next,notices,configured:!!cfg};
}

function isIvu(data,i){return data.smartFinance?.rules.some(r=>r.account===i&&r.role==='ivu')===true;}
function ivuLedger(data){
 const rows=new Map();
 const get=i=>{if(!rows.has(i))rows.set(i,{account:i,collected:0,paid:0,pendingTransfer:0,outstanding:0});return rows.get(i);};
 for(const e of data.entries)if(!e.archived&&e.ivu){const r=get(e.ivu.account);r.collected+=e.ivu.amount;if(!e.done[e.ivu.account])r.pendingTransfer+=e.ivu.amount;}
 for(const e of data.expenses)if(!e.archived&&e.ivuPayment)get(e.account).paid+=e.amount;
 for(const r of rows.values()){r.outstanding=r.collected-r.paid;if(r.outstanding<0)throw Error('Pagos de IVU superiores al IVU registrado.');}
 return [...rows.values()];
}
function ivuSaleProposal(data,{day,amount,source,tax,account,rates,engine}){
 const active=i=>boundedInt(i,0,data.accounts.length-1)&&!data.removedAccounts?.includes(i);
 if(!validDay(day)||!boundedInt(amount,2,maxIncome)||!boundedInt(tax,1,amount-1)||!active(source)||!active(account)||source===account||isManaged(data,source)||isIvu(data,source)||!isIvu(data,account))throw Error('Indica depósito total, IVU recaudado y una cuenta dedicada de IVU distinta del origen.');
 if(!validRates(rates,data.accounts.length,data.accounts.length-(data.removedAccounts?.length||0))||rates.some((r,i)=>r&&(isIvu(data,i)||isManaged(data,i)||!active(i))))throw Error('El reparto debe excluir IVU y fondos de terceros.');
 const result=engine({gross:amount,ivu:tax,rates,taxIndex:account,sourceIndex:source});
 return {day,amount,source,rates:exactPartRates(result.parts,amount),parts:result.parts,done:data.accounts.map(()=>false),adaptive:true,ivu:{account,amount:tax}};
}
function ivuPaymentRecord(data,{day,amount,account,note,category}){
 const row=ivuLedger(data).find(r=>r.account===account);
 if(!validDay(day)||!row||!isIvu(data,account)||data.removedAccounts?.includes(account)||!boundedInt(amount,1,row.outstanding))throw Error('El pago debe corresponder a IVU pendiente registrado.');
 const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
 const outgoing=data.entries.reduce((n,e)=>e.archived||e.source!==account?n:n+e.parts.reduce((s,p,j)=>s+(j!==account&&!e.done[j]&&!e.cancelled?.includes(j)?p:0),0),0);
 if(posted[account]-outgoing<amount)throw Error('Completa las transferencias de IVU antes de registrar el pago.');
 return {day,amount,account,note,category,ivuPayment:true};
}

function validateBusiness(value){
 const b=value??{items:[],usage:[],invoices:[]};
 const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
 if(!b||!Array.isArray(b.items)||b.items.length>1000||!Array.isArray(b.usage)||b.usage.length>maxEntries)throw Error('Inventario inválido.');
 const seen=new Set(),items=b.items.map(i=>{
  if(!i||!id(i.id)||seen.has(i.id)||typeof i.name!=='string'||!i.name.trim()||i.name.length>100||!boundedInt(i.minimum,0,1000000))throw Error('Artículo inválido.');
  const opening=i.opening;if(opening!==undefined&&(!opening||!validDay(opening.day)||!boundedInt(opening.quantity,1,1000000)||!boundedInt(opening.value,0,maxIncome)))throw Error('Inventario inicial inválido.');
  seen.add(i.id);return {id:i.id,name:i.name.trim(),minimum:i.minimum,...(opening?{opening:{day:opening.day,quantity:opening.quantity,value:opening.value}}:{})};
 });
 const used=new Set(),usage=b.usage.map(u=>{
  if(!u||!id(u.id)||used.has(u.id)||!seen.has(u.item)||!validDay(u.day)||!boundedInt(u.quantity,1,1000000))throw Error('Salida de inventario inválida.');
  used.add(u.id);return {id:u.id,item:u.item,day:u.day,quantity:u.quantity};
 });
 const invoiceIds=new Set(),numbers=new Set(),raw=b.invoices??[];
 if(!Array.isArray(raw)||raw.length>5000)throw Error('Registro de cuentas por cobrar inválido.');
 const invoices=raw.map(i=>{if(!i||!id(i.id)||invoiceIds.has(i.id)||typeof i.number!=='string'||!i.number.trim()||i.number.length>40||numbers.has(i.number.trim().toLowerCase())||typeof i.client!=='string'||!i.client.trim()||i.client.length>80||!billDay(i.day)||!billDay(i.due)||i.due<i.day||!boundedInt(i.amount,1,maxIncome))throw Error('Revisa referencia, cliente, fechas e importe de la cuenta por cobrar.');invoiceIds.add(i.id);numbers.add(i.number.trim().toLowerCase());return {id:i.id,number:i.number.trim(),client:i.client.trim(),day:i.day,due:i.due,amount:i.amount};});
 return {items,usage,invoices};
}
function businessInventory(data){
 const business=validateBusiness(data.business),items=new Map(business.items.map(i=>[i.id,{...i,quantity:0,value:0,lots:[]}]));
 const events=[],purchases=new Set(),costs=[];
 for(const i of business.items)if(i.opening)events.push({day:i.opening.day,kind:0,id:'opening-'+i.id,item:i.id,quantity:i.opening.quantity,amount:i.opening.value});
 for(const e of data.expenses)if(e.stock){
  const s=e.stock;if(!items.has(s.item)||purchases.has(s.id))throw Error('Compra de inventario sin artículo válido o repetida.');
  purchases.add(s.id);events.push({day:e.day,kind:0,id:s.id,item:s.item,quantity:s.quantity,amount:e.amount});
 }
 for(const u of business.usage)events.push({...u,kind:1});
 events.sort((a,b)=>a.day.localeCompare(b.day)||a.kind-b.kind||a.id.localeCompare(b.id));
 for(const e of events){
  const i=items.get(e.item);
  if(e.kind===0){i.quantity+=e.quantity;i.value+=e.amount;i.lots.push({quantity:e.quantity,value:e.amount});continue;}
  if(i.quantity<e.quantity)throw Error('Inventario insuficiente para '+i.name+' el '+e.day+'.');
  let left=e.quantity,cost=0;
  while(left){
   const l=i.lots[0],take=Math.min(left,l.quantity);
   const part=take===l.quantity?l.value:Number(BigInt(l.value)*BigInt(take)/BigInt(l.quantity));
   l.quantity-=take;l.value-=part;left-=take;cost+=part;if(!l.quantity)i.lots.shift();
  }
  i.quantity-=e.quantity;i.value-=cost;costs.push({id:e.id,item:e.item,day:e.day,quantity:e.quantity,cost});
 }
 return {items:[...items.values()].map(({lots,...i})=>i),costs};
}
function businessPurchase(data,{id,item,day,quantity,amount,account,supplier}){
 if(!data.business?.items.some(i=>i.id===item)||!validDay(day)||!boundedInt(quantity,1,1000000)||!boundedInt(amount,1,maxIncome)||!boundedInt(account,0,data.accounts.length-1)||data.removedAccounts?.includes(account)||isManaged(data,account)||isIvu(data,account)||typeof supplier!=='string'||supplier.length>100)throw Error('Revisa el artículo, cantidad, proveedor y cuenta propia.');
 const name=data.business.items.find(i=>i.id===item).name;
 return validate({...data,expenses:[...data.expenses,{day,amount,account,note:('Inventario: '+name).slice(0,120),category:'',stock:{id,item,quantity,supplier:supplier.trim()}}]});
}
function businessReceivables(data){
 const rows=(data.business?.invoices||[]).map(i=>({...i,received:0,remaining:i.amount}));
 const byId=new Map(rows.map(r=>[r.id,r]));
 for(const e of data.entries)if(e.invoiceId!==undefined){
  const i=byId.get(e.invoiceId);
  if(!i||!e.businessSale||e.external||e.day<i.day)throw Error('Cobro sin cuenta por cobrar válida.');
  i.received+=e.amount;if(i.received>i.amount)throw Error('El cobro supera el saldo de la cuenta por cobrar.');
  i.remaining=i.amount-i.received;
 }
 return rows;
}
function businessSummary(data,start,end){
 const within=e=>e.day>=start&&e.day<=end;
 const inventory=businessInventory(data);
 const sales=sum(data.entries.filter(e=>e.businessSale&&within(e)).map(e=>e.amount-(e.ivu?.amount||0)));
 const purchases=sum(data.expenses.filter(e=>e.stock&&within(e)).map(e=>e.amount));
 const operating=sum(data.expenses.filter(e=>e.businessExpense&&within(e)).map(e=>e.amount));
 const cost=sum(inventory.costs.filter(within).map(e=>e.cost));
 return {sales,purchases,operating,cost,margin:sales-cost-operating,inventoryValue:sum(inventory.items.map(i=>i.value)),inventory};
}

function payrollCalendarPlan(data,{code,label,kind,day,remitDay,employerDay,account,taxAccount,estimate}){
 if(typeof code!=='string'||!/^[a-zA-Z0-9_-]{1,35}$/.test(code)||typeof label!=='string'||!label.trim()||label.length>65||!['employee','contractor'].includes(kind)||!billDay(day)||!estimate||!['gross','net','withheld','employer','total'].every(k=>boundedInt(estimate[k],0,maxIncome))||!estimate.gross||estimate.net+estimate.withheld!==estimate.gross||estimate.gross+estimate.employer!==estimate.total||kind==='contractor'&&estimate.employer)throw Error('Revisa el periodo de nómina.');
 const own=i=>boundedInt(i,0,data.accounts.length-1)&&!data.removedAccounts?.includes(i)&&!isManaged(data,i)&&!isIvu(data,i);
 if(!own(account)||(estimate.withheld||estimate.employer)&&!own(taxAccount)||estimate.withheld&&!billDay(remitDay)||estimate.employer&&!billDay(employerDay))throw Error('Selecciona cuentas propias y fechas de vencimiento confirmadas.');
 const prefix='payroll-'+day+'-'+code.toLowerCase()+'-';
 if([...data.bills,...data.billHistory].some(b=>b.id.startsWith(prefix)))throw Error('Este código y fecha ya tienen un periodo programado. Revisa el calendario antes de duplicarlo.');
 const rows=[['net',kind==='employee'?'Nómina neta':'Honorarios netos',day,account,estimate.net],['withheld','Retenciones de nómina/servicios',remitDay,taxAccount,estimate.withheld],['employer','Costos patronales',employerDay,taxAccount,estimate.employer]].filter(r=>r[4]);
 const bills=rows.map(([suffix,category,due,account,amount])=>({id:prefix+suffix,name:category+': '+label.trim(),category,amount,account,frequency:'once',due,anchor:Number(due.slice(8)),lastPaid:null}));
 return validate({...data,bills:[...data.bills,...bills]});
}

function validateDebts(value,count){
 const rows=value??[];
 if(!Array.isArray(rows)||rows.length>250)throw Error('Lista de préstamos inválida.');
 const ids=new Set(),names=new Set();
 return rows.map(d=>{
  if(!d||typeof d.id!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(d.id)||ids.has(d.id)||typeof d.name!=='string'||!d.name.trim()||d.name.length>60||names.has(d.name.trim().toLowerCase())||!boundedInt(d.balance,0,maxIncome)||!boundedInt(d.apr,0,100000)||!boundedInt(d.payment,1,maxIncome)||!billDay(d.asOf)||!(d.due===null||billDay(d.due))||d.balance>0&&(!d.due||d.due<d.asOf)||d.balance===0&&d.due!==null||!(d.account===null||boundedInt(d.account,0,count-1)))throw Error('Revisa los datos del préstamo.');
  ids.add(d.id);names.add(d.name.trim().toLowerCase());return {id:d.id,name:d.name.trim(),balance:d.balance,apr:d.apr,payment:d.payment,asOf:d.asOf,due:d.due,account:d.account};
 });
}
function debtCalendarPlan(data,id){
 const debt=data.debts.find(d=>d.id===id);
 if(!debt||!debt.balance||!debt.due||debt.account===null||data.removedAccounts?.includes(debt.account)||isManaged(data,debt.account)||isIvu(data,debt.account))throw Error('Selecciona un préstamo activo con cuenta de pago propia.');
 const prefix='debt-'+id+'-';
 if(data.bills.some(b=>b.id.startsWith(prefix)&&b.due))throw Error('Ya hay una cuota de este préstamo pendiente en el calendario. Revísala primero.');
 const bid=prefix+debt.due;
 if([...data.bills,...data.billHistory].some(b=>b.id===bid))throw Error('Esta fecha ya está registrada en el calendario o su historial.');
 const bill={id:bid,name:'Préstamo: '+debt.name,category:'Deudas',amount:debt.payment,account:debt.account,frequency:'once',due:debt.due,anchor:Number(debt.due.slice(8)),lastPaid:null};
 return validate({...data,bills:[...data.bills,bill]});
}
function debtSummary(data){
 const loans=data.debts??[];
 const cards=data.creditCards.map(c=>({name:c.label,balance:Math.max(0,c.opening+sum(c.movements.map(m=>['payment','refund'].includes(m.kind)?-m.amount:m.amount))),minimum:c.minimum}));
 return {loans:sum(loans.map(d=>d.balance)),cards:sum(cards.map(c=>c.balance)),monthly:sum(loans.filter(d=>d.balance>0).map(d=>d.payment)),cardsMinimum:sum(cards.filter(c=>c.balance>0).map(c=>c.minimum||0)),missingMinimum:cards.filter(c=>c.balance>0&&c.minimum===null).length};
}

function recoveryCalendar(data,day,days,essentialIds=[]){
 if(!billDay(day)||!boundedInt(days,1,90)||!billDay(shiftBillDay(day,days))||!Array.isArray(essentialIds)||essentialIds.some(id=>typeof id!=='string'))throw Error('Revisa el horizonte y los compromisos.');
 const removed=data.removedAccounts||[];
 const forecast=billForecast(data.bills,[],removed,day,days);
 const own=forecast.rows.filter(r=>r.required>0&&(r.bill.account===null||removed.includes(r.bill.account)||!isManaged(data,r.bill.account)));
 const rows=own.map(r=>({id:r.bill.id,name:r.bill.name,account:r.bill.account,due:r.bill.due,amount:r.required,overdue:r.overdue,essential:essentialIds.includes(r.bill.id),unassigned:r.bill.account===null||removed.includes(r.bill.account)}));
 const essential=sum(rows.filter(r=>r.essential).map(r=>r.amount)),required=sum(rows.filter(r=>!r.essential).map(r=>r.amount));
 return {rows,essential,required,until:forecast.until,unassigned:sum(rows.filter(r=>r.unassigned).map(r=>r.amount)),excluded:sum(forecast.rows.filter(r=>r.required>0&&r.bill.account!==null&&!removed.includes(r.bill.account)&&isManaged(data,r.bill.account)).map(r=>r.required))};
}
function recoverySnapshot(data,day,days,essentialIds=[]){
 const calendar=recoveryCalendar(data,day,days,essentialIds);
 const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
 const outgoing=data.accounts.map(()=>0);
 for(const e of data.entries)if(!e.archived)for(let i=0;i<e.parts.length;i++)if(i!==e.source&&!e.done[i]&&!e.cancelled?.includes(i))outgoing[e.source]+=e.parts[i];
 const groups=new Map();
 for(const r of calendar.rows)if(!r.unassigned)groups.set(r.account,(groups.get(r.account)||0)+r.amount);
 const ivu=ivuLedger(data),accounts=data.accounts.map((name,i)=>{
  if(data.removedAccounts?.includes(i)||isManaged(data,i))return null;
  const rule=data.smartFinance?.rules.find(r=>r.account===i),adjusted=posted[i]-outgoing[i];
  const obligations=(groups.get(i)||0)+(rule?.protected||0)+(ivu.find(r=>r.account===i)?.outstanding||0)+subBucketExtra(data,i,calendar.rows.map(r=>({bill:{id:r.id,account:r.account},required:r.amount})))+subBucketCoupleReserve(data,i)+assignedCardReserve(data,i,day);
  return {account:i,name,adjusted,obligations,missing:Math.max(0,obligations-adjusted)};
 }).filter(Boolean);
 return {...calendar,accounts,currentGap:calendar.unassigned+sum(accounts.map(a=>a.missing)),ivuOutstanding:sum(ivu.map(r=>r.outstanding)),debt:debtSummary(data)};
}

// Virtual reservations are labels on existing cash, not bank movements.
function validateSubBuckets(value,count){
 const rows=value??[];
 if(!Array.isArray(rows)||rows.length>500)throw Error('Lista de sub-buckets inválida.');
 const ids=new Set(),names=new Set(),links=new Set();
 return rows.map(s=>{
  const key=s&&s.account+':'+String(s.name).trim().toLowerCase();
  if(!s||typeof s.id!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(s.id)||ids.has(s.id)||!boundedInt(s.account,0,count-1)||typeof s.name!=='string'||!s.name.trim()||s.name.length>65||names.has(key)||!boundedInt(s.target,0,maxIncome)||!boundedInt(s.reserved,0,maxIncome)||!boundedInt(s.priority,0,100)||!(s.bill===null||typeof s.bill==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(s.bill)&&!links.has(s.bill)))throw Error('Revisa nombre, cuenta, meta y vínculo del sub-bucket.');
  ids.add(s.id);names.add(key);if(s.bill!==null)links.add(s.bill);
  return {id:s.id,account:s.account,name:s.name.trim(),target:s.target,reserved:s.reserved,priority:s.priority,bill:s.bill};
 });
}
function subBucketCoupleReserve(data,account){return (data.subBuckets||[]).some(s=>s.account===account)?(coupleLedger(data.coupleFinances).locations.get(account)?.balance||0):0;}
function subBucketExtra(data,account,forecastRows,goals=false){
 return sum((data.subBuckets||[]).filter(s=>s.account===account).map(s=>{
  const linked=forecastRows.find(r=>r.bill.id===s.bill&&r.bill.account===account)?.required||0;
  return Math.max(0,Math.max(s.reserved,goals?s.target:0)-linked);
 }));
}
function subBucketPosition(data,account,day,days=data.smartFinance?.horizon||30,bank=null){
 if(!billDay(day)||!boundedInt(days,1,90)||!billDay(shiftBillDay(day,days)))throw Error('Horizonte inválido.');
 if(!boundedInt(account,0,data.accounts.length-1)||data.removedAccounts?.includes(account)||isManaged(data,account)||isIvu(data,account))throw Error('Escoge una cuenta propia activa, distinta de IVU.');
 const {posted}=balancesFor(data.entries,data.expenses,data.opening,data.manualTransfers);
 const outgoing=data.entries.reduce((n,e)=>e.archived||e.source!==account?n:n+e.parts.reduce((s,p,i)=>s+(i!==account&&!e.done[i]&&!e.cancelled?.includes(i)?p:0),0),0);
 const evidence=bank?linkedBucketEvidence(data,account,bank.items,bank.now):null;
 const verified=evidence?.status==='fresh'&&evidence.available!==null;
 const rows=billForecast(data.bills,posted,data.removedAccounts||[],day,days).rows;
 const personal=bank&&data.smartFinance?.rules.some(r=>r.account===account&&r.role==='personal');
 // Protect card debt when planning virtual reserves; never spend the same cash twice.
 const cardReserve=assignedCardReserve(data,account,day)+(personal?unassignedCardDebt(data,day):0);
 const cardReview=(personal&&cardReserveOverlap(data,rows,day))||linkedCardNeedsReview(data,day,bank);
 const recentCardPayment=personal&&evidence?.stamp&&(data.creditCards||[]).some(c=>c.movements.some(m=>m.kind==='payment'&&m.day<=day&&m.day>=evidence.stamp.slice(0,10)));
 const unknown=!!cardReview||!!recentCardPayment||!!evidence&&(!verified||bankOutflowUnconfirmed(data,account,day,bank,evidence));
 const basis=unknown?null:verified?Math.min(evidence.current,evidence.available):posted[account];
 const adjusted=basis===null?null:basis-outgoing;
 const bills=sum(rows.filter(r=>r.bill.account===account).map(r=>r.required));
 const protectedCash=data.smartFinance?.rules.find(r=>r.account===account)?.protected||0;
 const couple=coupleLedger(data.coupleFinances).locations.get(account)?.balance||0;
 const items=(data.subBuckets||[]).filter(s=>s.account===account);
 const reserved=sum(items.map(s=>s.reserved));
 const required=bills+protectedCash+couple+subBucketExtra(data,account,rows)+cardReserve;
 return {posted:posted[account],outgoing,adjusted,bills,protectedCash,couple,reserved,required,free:adjusted===null?null:Math.max(0,adjusted-required),gap:adjusted===null?null:Math.max(0,required-adjusted),items,rows,basis,cardReserve,bankStatus:unknown?'unknown':verified?'bank':'manual'};
}
function changeSubBucket(data,id,delta,day,bank=null){
 const s=data.subBuckets.find(s=>s.id===id);
 if(!s||!boundedInt(Math.abs(delta),1,maxIncome)||!boundedInt(s.reserved+delta,0,maxIncome))throw Error('Importe de reserva inválido.');
 const next={...data,subBuckets:data.subBuckets.map(x=>x.id===id?{...x,reserved:x.reserved+delta}:x)};
 if(delta>0){
  if(s.reserved+delta>s.target)throw Error('La aportación supera la meta. Ajusta la meta primero.');
  const p=subBucketPosition(next,s.account,day,undefined,bank);
  if(p.gap===null)throw Error('Actualiza el saldo de esta cuenta antes de apartar más dinero.');
  if(p.gap)throw Error('El saldo confirmado no cubre esta reserva y los compromisos existentes.');
 }
 return validate(next);
}
function replenishSubBuckets(data,account,day,bank=null){
 let next=data;
 const p=subBucketPosition(data,account,day,undefined,bank);
 if(p.gap===null||p.gap)return {next,changes:[]};
 const changes=[];
 for(const s of [...p.items].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
  const now=subBucketPosition(next,account,day,undefined,bank);
  const overlap=Math.max(0,(now.rows.find(r=>r.bill.id===s.bill&&r.bill.account===account)?.required||0)-s.reserved);
  const amount=Math.max(0,Math.min(s.target-s.reserved,now.free+overlap));
  if(amount){next=changeSubBucket(next,s.id,amount,day,bank);changes.push({id:s.id,amount});}
 }
 return {next,changes};
}

// Prepare every configured virtual reserve in one review; there are no bank transfers
// and the financial records / linked accounts are unchanged.
function replenishAllSubBuckets(data,day,bank=null){
 let next=data;
 const changes=[],unverified=[];
 const accounts=[...new Set((data.subBuckets||[]).map(s=>s.account))].filter(i=>!data.removedAccounts?.includes(i)&&!isManaged(data,i)&&!isIvu(data,i));
 for(const account of accounts){
  const p=subBucketPosition(next,account,day,undefined,bank);
  if(p.free===null){unverified.push(account);continue;}
  // A manual balance isn't a bank balance. Don't automatically reserve linked accounts
  // with stale information; explicitly manual accounts remain available for manual review.
  if(p.bankStatus!=='bank'){unverified.push(account);continue;}
  const r=replenishSubBuckets(next,account,day,bank);
  next=r.next;
  changes.push(...r.changes.map(c=>({...c,account})));
 }
 return {next,changes,unverified};
}
function smartReportSnapshot(data,start,end,today){
 if(!validDay(start)||!validDay(end)||!billDay(today)||start>end||end>today)throw Error('Selecciona un periodo válido hasta hoy.');
 const personal=smartPersonalSummary(data,start,end),business=businessSummary(data,start,end),debt=debtSummary(data),dashboard=smartDashboard(data,today);
 const during=e=>e.day>=start&&e.day<=end;
 const received=sum(data.entries.filter(e=>e.ivu&&during(e)).map(e=>e.ivu.amount)),remitted=sum(data.expenses.filter(e=>e.ivuPayment&&during(e)).map(e=>e.amount));
 return [
 ['Periodo activo','Ingresos propios',personal.income],['Periodo activo','Gastos propios',personal.ownExpense],['Periodo activo','Aportaciones externas',personal.external],['Periodo activo','Reembolsos recibidos',personal.reimbursements],
 ['Periodo comercial (incluye archivados)','Ventas cobradas antes del IVU',business.sales],['Periodo comercial (incluye archivados)','Compras de inventario',business.purchases],['Periodo comercial (incluye archivados)','Costo consumido',business.cost],['Periodo comercial (incluye archivados)','Gastos operacionales',business.operating],['Periodo comercial (incluye archivados)','Margen de gestión',business.margin],
 ['Periodo IVU (incluye archivados)','IVU recaudado',received],['Periodo IVU (incluye archivados)','IVU remitido',remitted],
 ['Situación registrada al '+today,'Saldo propio registrado',personal.ownBalance],['Situación registrada al '+today,'Fondos de terceros',personal.managedBalance],['Situación registrada al '+today,'Préstamos pendientes',debt.loans],['Situación registrada al '+today,'Tarjetas pendientes',debt.cards],['Situación registrada al '+today,'Inventario a costo',business.inventoryValue],['Situación registrada al '+today,'Cuentas por cobrar (no efectivo)',sum(businessReceivables(data).map(i=>i.remaining))],['Situación registrada al '+today,'Reservas virtuales nominales',sum((data.subBuckets||[]).map(s=>s.reserved))],['Situación registrada al '+today,'IVU pendiente activo',dashboard.ivuOutstanding],['Situación registrada al '+today,'Faltante cobertura del horizonte',dashboard.shortfall]
 ];
}
function smartReportCsv(rows,start,end){
 const cell=v=>'"'+String(v).replace(/"/g,'""')+'"';
 return '\uFEFF'+[['Desde','Hasta','Alcance','Indicador','Importe USD'],...rows.map(([scope,label,amount])=>[start,end,scope,label,(amount/100).toFixed(2)])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}

function budgetPeriod(day,frequency){
 if(!billDay(day)||!['weekly','monthly'].includes(frequency))throw Error('Revisa el período del presupuesto.');
 const start=frequency==='monthly'?day.slice(0,7)+'-01':shiftBillDay(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
 const end=frequency==='monthly'?shiftBillMonth(start,0,31):shiftBillDay(start,6);
 return {start,end};
}
function validateBudgets(raw,accounts,removed,smart){
 if(!Array.isArray(raw)||raw.length>250)throw Error('Lista de presupuestos inválida.');
 const ids=new Set(),names=new Set();
 return raw.map(b=>{
  if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(b.id)||ids.has(b.id)||typeof b.name!=='string'||!b.name.trim()||b.name.length>65||!boundedInt(b.account,0,accounts.length-1)||removed.includes(b.account)||smart?.rules.some(r=>r.account===b.account&&['managed','ivu'].includes(r.role))||!boundedInt(b.amount,1,maxIncome)||!['weekly','monthly'].includes(b.frequency)||!billDay(b.start)||b.start!==budgetPeriod(b.start,b.frequency).start)throw Error('Revisa los datos del presupuesto recurrente.');
  const key=b.account+':'+billSearchKey(b.name);if(names.has(key))throw Error('Ya existe un presupuesto con ese nombre en la cuenta.');
  ids.add(b.id);names.add(key);return {id:b.id,name:b.name.trim(),account:b.account,amount:b.amount,frequency:b.frequency,start:b.start};
 });
}
function budgetSnapshot(data,b,today){
 const period=budgetPeriod(today,b.frequency);
 const start=period.start>b.start?period.start:b.start;
 const used=sum(data.expenses.filter(e=>e.budgetId===b.id&&e.day>=start&&e.day<=today&&e.day<=period.end).map(e=>e.amount));
 return {...period,used,remaining:Math.max(0,b.amount-used),over:Math.max(0,used-b.amount),active:today>=b.start};
}
function classifyBudgetExpense(data,index,id,today){
 if(!boundedInt(index,0,data.expenses.length-1))throw Error('Selecciona un gasto existente.');
 const e=data.expenses[index],b=(data.budgets||[]).find(b=>b.id===id);
 if(id===''&&!e.budgetId)throw Error('El gasto no tiene presupuesto vinculado.');
 if(id!==''&&(!b||e.budgetId&&e.budgetId!==id||e.account!==b.account||e.day<b.start||e.day>today||e.billPayment||e.ivuPayment||e.shared||e.stock))throw Error('Este gasto no corresponde al presupuesto elegido.');
 const expenses=data.expenses.map((x,i)=>{if(i!==index)return x;const {budgetId,...rest}=x;return id?{...rest,budgetId:id}:rest;});
 return validate({...data,budgetSchema:1,expenses});
}
function validate(data) {
  if (!data || ![1,2].includes(data.version)) throw Error('El formato del respaldo no es válido.');
  if(Object.hasOwn(data,'smartSchema')&&![1,2,3].includes(data.smartSchema))throw Error('Este respaldo requiere una versión más reciente de Money Smart Buckets.');
  if(Object.hasOwn(data,'budgetSchema')&&data.budgetSchema!==1)throw Error('Este respaldo requiere una versión compatible con presupuestos.');
  if((Object.hasOwn(data,'budgets')||data.expenses?.some?.(e=>e?.budgetId!==undefined))&&data.budgetSchema!==1)throw Error('Falta el formato de presupuestos.');
  if(Object.hasOwn(data,'cardLedger')&&data.cardLedger!==1)throw Error('Este respaldo requiere una versión compatible con pagos de tarjeta.');
  if(Object.hasOwn(data,'paymentLedger')&&![1,2].includes(data.paymentLedger))throw Error('Este respaldo requiere una versión compatible con pagos vinculados.');
  if (data.version === 2 && (!Array.isArray(data.bills) || !Array.isArray(data.billHistory))) {
    throw Error('El respaldo debe incluir las responsabilidades y el historial del calendario.');
  }
  const accounts = validateAccounts(data && Object.hasOwn(data,'accounts') ? data.accounts : baseAccounts, data?.removedAccounts ?? []);
  const activeCount=accounts.length-(data?.removedAccounts?.length ?? 0);
  if (typeof data.provisional !== 'boolean' || !validRates(data.rates,accounts.length,activeCount)
      || !vector(data.purposes,accounts.length,x => typeof x === 'string' && x.length <= 120)
      || !vector(data.buckets,legacyBucketCount,x => boundedInt(x,-1,accounts.length-1))
      || !Array.isArray(data.entries) || data.entries.length > maxEntries) throw Error('El formato del respaldo no es válido.');
  const nextRates = Object.hasOwn(data,'nextRates') ? data.nextRates : null;
  if (nextRates !== null && !validRates(nextRates,accounts.length,activeCount)) {
    throw Error('El reparto desde el 28 de noviembre debe sumar 100 %.');
  }
  const entries = data.entries.map(entry => {
    if (!entry || !validDay(entry.day) || !boundedInt(entry.amount,1,maxIncome)
        || !boundedInt(entry.source,0,accounts.length-1) || !validRates(entry.rates,accounts.length)
        || !vector(entry.parts,accounts.length,x => boundedInt(x,0,entry.amount))
        || !(entry.adaptive===true ? sum(entry.parts)===entry.amount && exactPartRates(entry.parts,entry.amount).every((r,i)=>r===entry.rates[i]) : allocate(entry.amount,entry.rates).every((part,index) => part === entry.parts[index]))
        || !vector(entry.done,accounts.length,(x,index) => typeof x === 'boolean' && (!x || (index !== entry.source && entry.parts[index] > 0)))) throw Error('El respaldo contiene un ingreso o una transferencia inválida.');
    const result = {day:entry.day,amount:entry.amount,source:entry.source,rates:entry.rates,parts:entry.parts,done:entry.done};
    if(entry.businessSale!==undefined){if(entry.businessSale!==true||entry.external)throw Error('Venta comercial inválida.');result.businessSale=true;}
    if(entry.invoiceId!==undefined){if(!entry.businessSale||entry.external||typeof entry.invoiceId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(entry.invoiceId))throw Error('Referencia de cobro inválida.');result.invoiceId=entry.invoiceId;}
    if (entry.archived === true) result.archived = true;
    if(entry.adaptive!==undefined){if(entry.adaptive!==true||entry.external)throw Error('Reparto adaptativo inválido.');result.adaptive=true;}
    if(entry.external!==undefined){if(entry.external!==true||entry.rates[entry.source]!==10000)throw Error('Aportación externa inválida.');result.external=true;}
    if(entry.ivu!==undefined){const v=entry.ivu;if(!v||entry.adaptive!==true||entry.external||!boundedInt(v.account,0,accounts.length-1)||v.account===entry.source||!boundedInt(v.amount,1,entry.amount-1)||entry.parts[v.account]!==v.amount||entry.cancelled?.includes(v.account))throw Error('Registro de IVU inválido.');result.ivu={account:v.account,amount:v.amount};}
    if (entry.cancelled !== undefined) {
      if (!Array.isArray(entry.cancelled) || entry.cancelled.length > accounts.length
          || !entry.cancelled.every(i => boundedInt(i,0,accounts.length-1) && i !== entry.source && entry.parts[i] > 0 && !entry.done[i])
          || new Set(entry.cancelled).size !== entry.cancelled.length) throw Error('Transferencias eliminadas inválidas.');
      result.cancelled = entry.cancelled;
    }
    if (Object.hasOwn(entry,'completedOn')) {
      if (!vector(entry.completedOn,accounts.length,(date,index) => date === null || (entry.done[index] && validDay(date)))) {
        throw Error('El respaldo contiene una fecha de transferencia inválida.');
      }
      result.completedOn = entry.completedOn;
    }
    return result;
  });
  const removedAccounts = data.removedAccounts ?? [];
  if (!Array.isArray(removedAccounts) || removedAccounts.length > accounts.length
      || new Set(removedAccounts).size !== removedAccounts.length
      || !removedAccounts.every(i => boundedInt(i,0,accounts.length-1) && !data.rates[i] && !nextRates?.[i])) {
    throw Error('Revisa las cuentas eliminadas y sus porcentajes de reparto.');
  }
  const opening = Object.hasOwn(data,'opening') ? data.opening : accounts.map(() => 0);
  const expenses = Object.hasOwn(data,'expenses') ? data.expenses : [];
  if (!vector(opening,accounts.length,x => boundedInt(x,-maxIncome,maxIncome))
      || !Array.isArray(expenses) || expenses.length > maxEntries) throw Error('El respaldo contiene saldos o gastos inválidos.');
  const checkedExpenses = expenses.map(expense => {
    if (!expense || !validDay(expense.day) || !boundedInt(expense.account,0,accounts.length-1)
        || !boundedInt(expense.amount,1,maxIncome) || typeof expense.note !== 'string'
        || !expense.note.trim() || expense.note.length > 120) throw Error('El respaldo contiene un gasto inválido.');
    const result = {day:expense.day,account:expense.account,amount:expense.amount,note:expense.note};
    if (expense.archived === true) result.archived = true;
    if (Object.hasOwn(expense,'category')) {
      if (!validExpenseCategory(expense.category)) throw Error('El respaldo contiene una categoría de gasto inválida.');
      result.category = expense.category;
    }
    if(expense.budgetId!==undefined){if(data.budgetSchema!==1||typeof expense.budgetId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(expense.budgetId)||expense.billPayment||expense.shared||expense.ivuPayment||expense.stock)throw Error('Referencia de presupuesto inválida.');result.budgetId=expense.budgetId;}
    if(expense.billPayment!==undefined){const b=expense.billPayment;if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(b.id)||!billDay(b.due)||!['created','linked'].includes(b.origin)||(b.installment!==undefined&&(data.paymentLedger!==2||!installmentValid(b.installment)))||expense.shared||expense.stock||expense.ivuPayment)throw Error('Referencia de pago de responsabilidad inválida.');result.billPayment={id:b.id,due:b.due,origin:b.origin,...(b.installment?{installment:b.installment}:{})};}
    if(expense.cardSettlement!==undefined){if(data.cardLedger!==1||!installmentValid(expense.cardSettlement)||expense.billPayment||expense.budgetId||expense.shared||expense.stock||expense.ivuPayment||expense.businessExpense||expense.archived)throw Error('Referencia de pago de tarjeta inválida.');result.cardSettlement=expense.cardSettlement;}
    if(expense.ivuPayment!==undefined){if(expense.ivuPayment!==true||expense.shared)throw Error('Pago de IVU inválido.');result.ivuPayment=true;}
    if(expense.businessExpense!==undefined){if(expense.businessExpense!==true||expense.stock||expense.shared||expense.ivuPayment)throw Error('Gasto comercial inválido.');result.businessExpense=true;}
    if(expense.stock!==undefined){const s=expense.stock;if(!s||expense.shared||expense.ivuPayment||typeof s.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(s.id)||typeof s.item!=='string'||!boundedInt(s.quantity,1,1000000)||typeof s.supplier!=='string'||s.supplier.length>100)throw Error('Compra de inventario inválida.');result.stock={id:s.id,item:s.item,quantity:s.quantity,supplier:s.supplier};}
    if(expense.shared!==undefined){
      const s=expense.shared;
      if(!s||typeof s.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(s.id)||!boundedInt(s.account,0,accounts.length-1)||s.account===expense.account||!boundedInt(s.amount,1,expense.amount))throw Error('Gasto compartido inválido.');
      result.shared={id:s.id,account:s.account,amount:s.amount};
    }
    return result;
  });
  const manualTransfers = Object.hasOwn(data,'manualTransfers') ? data.manualTransfers : [];
  if (!Array.isArray(manualTransfers) || manualTransfers.length > maxEntries) throw Error('El respaldo contiene transferencias manuales inválidas.');
  const checkedTransfers = manualTransfers.map(move => {
    if (!move || !validDay(move.day) || !boundedInt(move.source,0,accounts.length-1)
        || !boundedInt(move.destination,0,accounts.length-1) || move.source === move.destination
        || !boundedInt(move.amount,1,maxIncome) || typeof move.note !== 'string' || move.note.length > 120) {
      throw Error('El respaldo contiene una transferencia manual inválida.');
    }
    if(move.sharedId!==undefined&&(typeof move.sharedId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(move.sharedId)))throw Error('Referencia de reembolso inválida.');
    return {...(move.archived === true ? {archived:true} : {}),day:move.day,source:move.source,destination:move.destination,amount:move.amount,note:move.note,...(move.sharedId?{sharedId:move.sharedId}:{})};
  });
  const bankIds=new Set();
  for(const [raw,checked] of [[data.entries,entries],[expenses,checkedExpenses],[manualTransfers,checkedTransfers]]){
    raw.forEach((row,i)=>{
      if(!Object.hasOwn(row,'bankMovementId'))return;
      const id=row.bankMovementId;
      if(data.smartSchema!==3||typeof id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||bankIds.has(id.toLowerCase()))throw Error('Identificador de conciliación inválido o repetido.');
      bankIds.add(id.toLowerCase());checked[i].bankMovementId=id.toLowerCase();
    });
  }
  sharedLedger({expenses:checkedExpenses,manualTransfers:checkedTransfers});
  ivuLedger({entries,expenses:checkedExpenses});
  const business=validateBusiness(data.business);businessInventory({business,expenses:checkedExpenses});businessReceivables({business,entries});
  const bills = validateBills(data.bills,accounts.length);
  const billHistory = validateBillHistory(data.billHistory,accounts.length);
  const receiptMap=new Map(billHistory.map(p=>[billKey(p),p])),linkedPayments=new Set();
  for(const e of checkedExpenses){if(!e.billPayment)continue;const key=billKey(e.billPayment),p=receiptMap.get(key);if(linkedPayments.has(key)||!p||p.card||p.account!==e.account||p.amount!==e.amount||p.day!==e.day)throw Error('Un pago de responsabilidad debe corresponder a un único gasto registrado.');linkedPayments.add(key);}
  for(const p of billHistory.filter(p=>p.installment)){
    if(data.paymentLedger!==2||!linkedPayments.has(billKey(p)))throw Error('Cada abono requiere su gasto vinculado.');
    const final=receiptMap.get(billKey({id:p.id,due:p.due}));
    const bill=bills.find(b=>b.id===p.id&&b.due===p.due);
    if(!final&&(!bill||bill.account!==p.account))throw Error('El abono pendiente necesita su responsabilidad y cuenta originales.');
  }
  for(const b of bills){
    const paid=sum(billHistory.filter(p=>p.installment&&p.id===b.id&&p.due===b.due).map(p=>p.amount));
    if(paid!==billPaidPart(b)||(paid&&(data.paymentLedger!==2||receiptMap.has(billKey({id:b.id,due:b.due}))||b.account===null||removedAccounts.includes(b.account))))throw Error('Los abonos no coinciden con la cantidad pendiente.');
  }
  const subBuckets=validateSubBuckets(data.subBuckets,accounts.length),smartFinance=validateSmartConfig(data.smartFinance,accounts,removedAccounts);
  for(const s of subBuckets){if(removedAccounts.includes(s.account)||smartFinance?.rules.some(r=>r.account===s.account&&['managed','ivu'].includes(r.role)))throw Error('Los sub-buckets requieren cuentas propias activas, distintas de IVU.');if(s.bill!==null&&!bills.some(b=>b.id===s.bill&&b.account===s.account))throw Error('Desvincula el sub-bucket antes de eliminar o reasignar su responsabilidad.');}
  const cards=validateCards(data.creditCards??[]),cardReceipts=new Set(),settlements=new Set(),cardLinks=new Set(),cardTxIds=new Set();
  for(const c of cards)if(c.bankLink){const k=c.bankLink.accountId;if(data.cardLedger!==1||cardLinks.has(k))throw Error('Una cuenta de crédito solo puede vincularse a una tarjeta.');cardLinks.add(k);}
  const ownCardAccount=i=>boundedInt(i,0,accounts.length-1)&&!removedAccounts.includes(i)&&!smartFinance?.rules.some(r=>r.account===i&&['managed','ivu'].includes(r.role));
  for(const c of cards)for(const m of c.movements){
    if(m.cardTransaction){const t=m.cardTransaction,k=t.itemId+':'+t.accountId+':'+t.transactionId;if(data.cardLedger!==1||cardTxIds.has(k)||!c.bankLink||t.accountId!==c.bankLink.accountId||t.itemId!==c.bankLink.itemId)throw Error('La compra bancaria de crédito ya está vinculada o cambió de tarjeta.');cardTxIds.add(k);}
    if(m.billPayment){const b=m.billPayment,key=billKey(b),p=receiptMap.get(key);if(data.cardLedger!==1||cardReceipts.has(key)||!p?.card||p.account!==b.fundingAccount||!ownCardAccount(b.fundingAccount)||p.amount!==m.amount||p.day!==m.day)throw Error('La compra con tarjeta debe corresponder a un único pago del calendario.');cardReceipts.add(key);}
    if(m.settlement){const t=m.settlement,es=checkedExpenses.filter(e=>e.cardSettlement===t.id);if(data.cardLedger!==1||settlements.has(t.id)||!ownCardAccount(t.account)||es.length!==1||es[0].account!==t.account||es[0].day!==m.day||es[0].amount!==m.amount)throw Error('El pago de tarjeta debe corresponder a una única salida de banco.');settlements.add(t.id);}
  }
  if(billHistory.some(p=>p.card&&!cardReceipts.has(billKey(p)))||checkedExpenses.some(e=>e.cardSettlement&&!settlements.has(e.cardSettlement)))throw Error('Falta el vínculo del pago con tarjeta.');
  const budgets=data.budgetSchema===1?validateBudgets(data.budgets,accounts,removedAccounts,smartFinance):[];
  const budgetMap=new Map(budgets.map(b=>[b.id,b]));
  for(const e of checkedExpenses){if(e.budgetId!==undefined){const b=budgetMap.get(e.budgetId);if(!b||e.account!==b.account||e.day<b.start)throw Error('El gasto debe corresponder a su presupuesto y cuenta.');}}
  const version = data.version === 2 || bills.length || billHistory.length ? 2 : 1;
  return {version,...(data.cardLedger===1?{cardLedger:1}:{}),...(data.budgetSchema===1?{budgetSchema:1,budgets}:{}),smartSchema:data.smartSchema===3?3:2,...(data.paymentLedger===2?{paymentLedger:2}:data.paymentLedger===1||linkedPayments.size?{paymentLedger:1}:{}),accounts,...(removedAccounts.length ? {removedAccounts} : {}),provisional:data.provisional,nextRates,rates:data.rates,purposes:data.purposes,buckets:data.buckets,entries,expenses:checkedExpenses,opening,manualTransfers:checkedTransfers,
    creditCards:cards,
    coupleFinances:validateCouple(Object.hasOwn(data,'coupleFinances') ? data.coupleFinances : [],accounts.length),
    coupleSavings:validateCoupleSavings(Object.hasOwn(data,'coupleSavings') ? data.coupleSavings : null,accounts.length),
    goalPlan:validateGoalPlan(data.goalPlan,accounts.length),bills,billHistory,business,debts:validateDebts(data.debts,accounts.length),subBuckets,smartFinance};
}


export function quickAdaptiveEntry(data,draft){
 if([...data.entries,...data.expenses,...data.manualTransfers].some(r=>!r.archived&&r.day>draft.day))throw Error('Revisa los movimientos con fecha futura antes de usar el reparto inteligente.');
 return adaptiveIncomeProposal(validate(data),{amount:draft.amount,source:draft.account,day:draft.day,engine:SmartFinance.proposeAllocation}).entry;
}
export function validateQuickMoney(data){validate(data);}
export function quickCalendarProposal(data,draft,hints,matches,today){return bankCalendarProposal(data,draft,hints,matches,today);}
