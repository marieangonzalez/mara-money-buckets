'use strict';
const fs=require('node:fs');
const api=require('./smart-finance.js');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const model=new Function(script.slice(0,script.indexOf('const el = id =>'))+'\nreturn {validateSmartConfig};')();
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({a,b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
const pr=(x={})=>api.prTaxPreview({year:2026,age:25,resident:true,eligibleIncome:4500000,standardSales:100000,specialSales:50000,exemptSales:30000,marketplaceSales:40000,certificate:"retainer",...x});
eq(pr().ivuEstimate,13500);eq(pr().salesTotal,220000);eq(pr().youthPotential,4000000);eq(pr({age:16}).youthPotential,4000000);eq(pr({age:26}).youthPotential,4000000);eq(pr({age:27}).youthPotential,null);eq(pr({age:15}).youthPotential,null);eq(pr({resident:false}).youthPotential,null);eq(pr({year:2027}).youthPotential,null);eq(pr({eligibleIncome:1000000}).youthPotential,1000000);eq(pr({certificate:"nonretainer"}).reviewCertificate,true);eq(pr({standardSales:0,specialSales:0,certificate:"nonretainer"}).reviewCertificate,false);throws(()=>pr({standardSales:-1}));throws(()=>pr({year:2028}));
const p=(x={})=>api.taxPaymentPlan({annual:600000,paid:100000,reserved:100000,periods:10,mode:"quarterly",installments:2,...x});
eq(p().outstanding,500000);eq(p().needed,400000);eq(p().perPeriod,40000);eq(p().illustrativePayment,250000);eq(p({mode:"annual"}).illustrativePayment,500000);eq(p({mode:"annual"}).reviewRequired,true);eq(p({mode:"review"}).reviewRequired,true);eq(p({paid:700000}).needed,0);throws(()=>p({installments:0}));throws(()=>p({periods:0}));
const c={version:1,profiles:["independent"],jurisdiction:"PR",horizon:30,rules:[],overflow:null,tax:{year:2026,income:1000,social:2000,medicare:300,paid:0,reserved:0,periods:12,federalMode:"quarterly",prMode:"annual"}};
eq(model.validateSmartConfig(c,[]),c);throws(()=>model.validateSmartConfig({...c,tax:{...c.tax,prMode:"invalid"}},[]));
for(let i=0;i<100;i++){const a=p({annual:i*12221,paid:i*200,reserved:i*300}),b=p({annual:i*12221,paid:i*200,reserved:i*300,mode:"annual"});eq(a.needed,b.needed);eq(a.perPeriod,b.perPeriod);eq(b.reviewRequired,true);}
return n;
};
console.log(tests()+' comprobaciones de IVU y planificación de pagos superadas');
