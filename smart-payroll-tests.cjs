'use strict';
const fs=require('node:fs');
const api=require('./smart-finance.js');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\nreturn {initial,validate,extendAccounts,payrollCalendarPlan,smartProposalInput,smartDashboard,billForecast,balancesFor,payBill,billPaymentRecord};")();
const model=makeModel(script);
const tests=()=>{
 let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
 const fields={kind:"employee",fixed:0,minutes:2400,rate:1500,premiumMinutes:300,premiumRate:2250,commission:5000,withheld:10000,employer:8000};
 const p=api.payrollEstimate(fields);eq(p,{gross:76250,net:66250,withheld:10000,employer:8000,total:84250});
 throws(()=>api.payrollEstimate({...fields,withheld:100000}));throws(()=>api.payrollEstimate({...fields,minutes:-1}));throws(()=>api.payrollEstimate({...fields,kind:"contractor"}));
 eq(api.payrollEstimate({...fields,kind:"contractor",employer:0}).total,76250);
 let d=model.extendAccounts(model.initial(),["Ingresos","Nómina","Remesas","Terceros"]);d.rates=[0,6000,4000,0];d.opening=[0,50000,10000,20000];
 d.smartFinance={version:1,profiles:["company"],jurisdiction:"PR",horizon:30,rules:[{account:1,role:"responsibilities",target:null,protected:0,priority:50},{account:2,role:"tax",target:null,protected:0,priority:50},{account:3,role:"managed",target:null,protected:0,priority:0}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};d=model.validate(d);
 const request={code:"team-1",label:"Equipo",kind:"employee",day:"2026-12-18",remitDay:"2026-12-22",employerDay:"2027-01-15",account:1,taxAccount:2,estimate:p};
 const snap=JSON.stringify(d),planned=model.payrollCalendarPlan(d,request);eq(JSON.stringify(d),snap);eq(planned.bills.map(b=>b.amount),[66250,10000,8000]);eq(planned.bills.map(b=>b.frequency),["once","once","once"]);eq(planned.bills.map(b=>b.due),[request.day,request.remitDay,request.employerDay]);eq(model.balancesFor(planned.entries,planned.expenses,planned.opening,[]).posted,d.opening);
 const input=model.smartProposalInput(planned,20000,"2026-12-12",planned.smartFinance);eq(input.accounts.map(a=>a.required),[0,66250,10000,0]);eq(model.smartDashboard(planned,"2026-12-12").shortfall,16250);
 eq(model.billForecast(planned.bills,d.opening,[],"2026-12-12",60).total,84250);
 throws(()=>model.payrollCalendarPlan(planned,request));throws(()=>model.payrollCalendarPlan(d,{...request,account:3}));throws(()=>model.payrollCalendarPlan(d,{...request,taxAccount:3}));throws(()=>model.payrollCalendarPlan(d,{...request,remitDay:""}));throws(()=>model.payrollCalendarPlan(d,{...request,estimate:{...p,total:1}}));
 const b=planned.bills[0];const paid=model.validate({...planned,bills:planned.bills.map(x=>x===b?model.payBill(b,"2026-12-18"):x),billHistory:[model.billPaymentRecord(b,"2026-12-18")]});
 eq(model.billForecast(paid.bills,d.opening,[],"2026-12-18",60).total,18000);throws(()=>model.payrollCalendarPlan({...paid,bills:[]},request));
 for(let i=1;i<=100;i++){const r=api.payrollEstimate({kind:"employee",fixed:i*100,minutes:i,rate:1234,premiumMinutes:0,premiumRate:0,commission:0,withheld:i,employer:i*2});eq(r.net+r.withheld,r.gross);eq(r.total,r.gross+r.employer);eq(r.net+r.withheld+r.employer,r.total);}
 return n;
};
console.log(tests()+' comprobaciones de nómina superadas');
