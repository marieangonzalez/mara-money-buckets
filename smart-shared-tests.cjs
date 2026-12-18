'use strict';
const fs=require('node:fs');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const model=new Function(script.slice(0,script.indexOf('const el = id =>'))+'\nreturn {initial,validate,extendAccounts,recordManagedContribution,recordSharedExpense,recordSharedReimbursement,sharedLedger,smartPersonalSummary,balancesFor};')();
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
const day="2026-12-11",start="2026-12-01";
let d=model.extendAccounts(model.initial(),["Negocio","Responsabilidades","Terceros"]);d.rates=[0,10000,0];d.opening=[0,100000,0];
d.smartFinance={version:1,profiles:["independent","family"],jurisdiction:"PR",horizon:30,rules:[{account:2,role:"managed",target:null,protected:0,priority:0}],overflow:null,tax:{year:2027,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
d=model.validate(d);const original=JSON.stringify(d);
const paid=model.recordManagedContribution(d,{day,account:2,amount:50000});eq(JSON.stringify(d),original);eq(paid.entries[0].external,true);eq(paid.entries[0].parts,[0,0,50000]);
const summarize=x=>model.smartPersonalSummary(x,start,day);
eq(summarize(paid),{income:0,external:50000,ownExpense:0,thirdExpense:0,reimbursements:0,pending:0,ownBalance:100000,managedBalance:50000});
const shared=model.recordSharedExpense(paid,{day,account:1,other:2,amount:20000,share:10000,note:"Electricidad",category:"Vivienda y servicios",id:"shared-1"});
eq(summarize(shared),{income:0,external:50000,ownExpense:10000,thirdExpense:10000,reimbursements:0,pending:10000,ownBalance:80000,managedBalance:50000});
const half=model.recordSharedReimbursement(shared,{day,id:"shared-1",amount:4000});eq(summarize(half).pending,6000);eq(summarize(half).ownBalance,84000);eq(summarize(half).managedBalance,46000);
const done=model.recordSharedReimbursement(half,{day,id:"shared-1",amount:6000});
eq(summarize(done),{income:0,external:50000,ownExpense:10000,thirdExpense:10000,reimbursements:10000,pending:0,ownBalance:90000,managedBalance:40000});
eq(model.validate(done),done);eq(model.sharedLedger(done)[0].reimbursed,10000);
throws(()=>model.recordSharedReimbursement(done,{day,id:"shared-1",amount:1}));throws(()=>model.recordSharedReimbursement(shared,{day:"2026-12-10",id:"shared-1",amount:100}));
throws(()=>model.recordManagedContribution(d,{day,account:1,amount:500}));throws(()=>model.recordSharedExpense(paid,{day,account:1,other:2,amount:100,share:101,note:"x",category:"",id:"x"}));
throws(()=>model.validate({...done,expenses:[]}));throws(()=>model.validate({...done,manualTransfers:[...done.manualTransfers,done.manualTransfers[0]]}));
throws(()=>model.recordSharedReimbursement({...shared,opening:[0,100000,-49000]},{day,id:"shared-1",amount:10000}));
const reversed=model.validate({...done,manualTransfers:done.manualTransfers.slice(0,1)});eq(summarize(reversed).pending,6000);
const archived=model.validate({...done,opening:[0,0,0],entries:done.entries.map(e=>({...e,archived:true})),expenses:done.expenses.map(e=>({...e,archived:true})),manualTransfers:done.manualTransfers.map(e=>({...e,archived:true}))});eq(summarize(archived),{income:0,external:0,ownExpense:0,thirdExpense:0,reimbursements:0,pending:0,ownBalance:0,managedBalance:0});
for(let i=1;i<=100;i++){const e=model.recordSharedExpense(paid,{day,account:1,other:2,amount:10000,share:i*100,note:"Gasto",category:"",id:"x"});const r=model.recordSharedReimbursement(e,{day,id:"x",amount:i*100});const s=summarize(r);eq(s.ownExpense+s.thirdExpense,10000);eq(s.ownBalance+s.managedBalance,140000);eq(s.pending,0);}
return n;
};
console.log(tests()+' comprobaciones de fondos compartidos superadas');
