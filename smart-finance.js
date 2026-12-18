'use strict';
// All amounts are integer cents, rates are basis points. Pure proposals only.
(function(root){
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
if(typeof module==='object'&&module.exports)module.exports=api;else root.SmartFinance=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
