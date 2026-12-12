'use strict';
const fs=require('node:fs');
const api=require('./smart-finance.js');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\n"+code.slice(code.indexOf("function reportRows("),code.indexOf("function reportCsv("))+"\nreturn {initial,validate,extendAccounts,ivuSaleProposal,ivuPaymentRecord,ivuLedger,smartPersonalSummary,balancesFor,smartDashboard,reportRows,smartProposalInput};")();
const model=makeModel(script);
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
const day="2026-12-11";let d=model.extendAccounts(model.initial(),["Ventas","Responsabilidades","Personal","Ahorros","IVU"]);d.rates=[0,6000,2500,1500,0];d.smartFinance={version:1,profiles:["business"],jurisdiction:"PR",horizon:30,rules:[{account:4,role:"ivu",target:null,protected:0,priority:0}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};d=model.validate(d);
const sale=(amount=11150,tax=1150)=>model.ivuSaleProposal(d,{day,amount,source:0,tax,account:4,rates:d.rates,engine:api.allocateTaxedSale});
const e=sale();eq(e.parts,[0,6000,2500,1500,1150]);eq(e.ivu,{account:4,amount:1150});const saved=model.validate({...d,entries:[e]});eq(saved.entries[0],e);eq(model.smartPersonalSummary(saved,day,day).income,10000);eq(model.balancesFor(saved.entries,saved.expenses,saved.opening,saved.manualTransfers).posted,[11150,0,0,0,0]);eq(model.ivuLedger(saved)[0],{account:4,collected:1150,paid:0,pendingTransfer:1150,outstanding:1150});eq(model.smartDashboard(saved,day).ivuOutstanding,1150);eq(model.smartDashboard(saved,day).shortfall,1150);eq(model.reportRows(saved,day,day,-1,"").map(r=>[r.kind,r.amount]),[["Ingreso",10000],["IVU recaudado",1150]]);
const pay=data=>model.ivuPaymentRecord(data,{day,amount:1150,account:4,note:"Pago",category:""});throws(()=>pay(saved));const transferred=model.validate({...saved,entries:[{...e,done:[false,true,true,true,true]}]});eq(model.balancesFor(transferred.entries,[],d.opening,[]).posted,[0,6000,2500,1500,1150]);const paid=model.validate({...transferred,expenses:[pay(transferred)]});eq(model.ivuLedger(paid)[0].outstanding,0);eq(model.smartPersonalSummary(paid,day,day).ownExpense,0);eq(model.reportRows(paid,day,day,-1,"Pago IVU")[0].amount,1150);throws(()=>pay(paid));throws(()=>model.validate({...saved,entries:[{...e,cancelled:[4]}]}));throws(()=>sale(100,100));throws(()=>sale(100,0));eq(model.smartProposalInput(saved,1000,day,saved.smartFinance).accounts[4].managed,true);
for(let i=1;i<=100;i++){const x=sale(i*137+100,i);eq(x.parts.reduce((s,p)=>s+p,0),x.amount);eq(x.parts[4],i);eq(x.parts.slice(0,4).reduce((s,p)=>s+p,0),x.amount-i);}
return n;
};
console.log(tests()+' comprobaciones de IVU real superadas');
