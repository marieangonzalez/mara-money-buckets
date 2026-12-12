'use strict';
const fs=require('node:fs');
const api=require('./smart-finance.js');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\nreturn {initial,validate,extendAccounts,debtSummary,debtCalendarPlan,smartProposalInput,balancesFor,payBill,billPaymentRecord};")();
const model=makeModel(script);
const tests=()=>{
 let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
 const amort=x=>api.debtAmortization({principal:100000,apr:1200,payment:10000,...x});
 const a=amort({});eq(a.rows[0],{month:1,interest:1000,paid:10000,principalPaid:9000,balance:91000});eq(a.status,"paid");eq(amort({apr:0}).months,10);eq(amort({apr:0,principal:100001}).months,11);eq(amort({apr:0,principal:100001}).rows.at(-1).paid,1);
 eq(amort({payment:1000}).status,"insufficient");eq(amort({payment:0}).status,"insufficient");eq(amort({principal:0}).months,0);eq(amort({maxMonths:1}).status,"horizon");eq(amort({extra:5000}).months<a.months,true);eq(amort({extra:5000}).totalInterest<a.totalInterest,true);
 throws(()=>amort({apr:-1}));throws(()=>amort({payment:-1}));throws(()=>amort({maxMonths:601}));throws(()=>amort({principal:1.5}));
 let d=model.extendAccounts(model.initial(),["Ingresos","Responsabilidades","Terceros"]);d.rates=[0,10000,0];d.opening=[0,5000,100000];d.smartFinance={version:1,profiles:["independent"],jurisdiction:"PR",horizon:30,rules:[{account:2,role:"managed",target:null,protected:0,priority:0}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
 d.debts=[{id:"loan",name:"Préstamo",balance:100000,apr:1200,payment:10000,asOf:"2026-12-12",due:"2026-12-20",account:1}];d=model.validate(d);
 eq(model.debtSummary(d),{loans:100000,cards:0,monthly:10000,cardsMinimum:0,missingMinimum:0});const before=JSON.stringify(d);const p=model.debtCalendarPlan(d,"loan");eq(JSON.stringify(d),before);eq(p.bills[0].amount,10000);eq(p.bills[0].frequency,"once");eq(model.balancesFor(p.entries,p.expenses,p.opening,p.manualTransfers).posted,d.opening);eq(model.smartProposalInput(p,10000,"2026-12-12",p.smartFinance).accounts[1].required,10000);
 throws(()=>model.debtCalendarPlan(p,"loan"));throws(()=>model.debtCalendarPlan({...d,debts:[{...d.debts[0],account:2}]},"loan"));throws(()=>model.validate({...d,debts:[...d.debts,{...d.debts[0],id:"other"}]}));throws(()=>model.validate({...d,debts:[{...d.debts[0],balance:-1}]}));
 const bill=p.bills[0],paid=model.validate({...p,bills:[model.payBill(bill,"2026-12-20")],billHistory:[model.billPaymentRecord(bill,"2026-12-20")]});throws(()=>model.debtCalendarPlan(paid,"loan"));eq(model.debtSummary(paid).loans,100000);
 const closed=model.validate({...paid,debts:[{...d.debts[0],balance:0,due:null}]});eq(model.debtSummary(closed).monthly,0);throws(()=>model.debtCalendarPlan(closed,"loan"));
 for(let i=1;i<=100;i++){const r=amort({principal:i*1001,apr:i*25,payment:i*110,extra:i*5});eq(r.rows.reduce((s,x)=>s+x.principalPaid,0)+r.remaining,i*1001);eq(r.rows.every(x=>x.paid===x.interest+x.principalPaid),true);eq(r.rows.every(x=>x.balance>=0),true);}
 return n;
};
console.log(tests()+' comprobaciones de Smart Debt superadas');
