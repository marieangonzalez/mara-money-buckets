'use strict';
const fs=require('node:fs');
const api=require('./smart-finance.js');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\nreturn {initial,validate,extendAccounts,recoveryCalendar,recoverySnapshot};")();
const model=makeModel(script);
const tests=()=>{
 let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
 const plan=x=>api.recoveryBudget({income:300000,essential:120000,required:130000,buffer:30000,discretionary:20000,stress:20,...x});
 const r=plan({});eq(r.normal.margin,0);eq(r.normal.requiredGap,0);eq(r.stressed.requiredGap,10000);eq(r.stressed.margin,-60000);eq(r.stressed.reserve.funded,0);eq(r.stressed.optional.funded,0);eq(plan({restricted:true}).normal.extraReview,null);eq(plan({stress:100}).stressed.requiredGap,250000);
 eq(plan({income:400000}).normal.remaining,100000);eq(plan({income:100000}).normal.essentials.missing,20000);throws(()=>plan({income:-1}));throws(()=>plan({stress:101}));throws(()=>plan({buffer:0.5}));
 let d=model.extendAccounts(model.initial(),["Origen","Propia","Terceros","IVU"]);d.rates=[10000,0,0,0];d.opening=[5000,25000,500000,0];d.smartFinance={version:1,profiles:["independent"],jurisdiction:"PR",horizon:30,rules:[{account:1,role:"responsibilities",target:null,protected:10000,priority:10},{account:2,role:"managed",target:null,protected:0,priority:0},{account:3,role:"ivu",target:null,protected:0,priority:0}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
 const bill=(id,amount,account,due,frequency="once")=>({id,name:id,category:"",amount,account,due,frequency,anchor:Number(due.slice(8)),lastPaid:null});
 d.bills=[bill("essential",10000,1,"2026-12-10","weekly"),bill("required",20000,1,"2026-12-20"),bill("external",50000,2,"2026-12-20"),bill("unassigned",5000,null,"2026-12-25"),bill("later",10000,1,"2027-03-01")];d=model.validate(d);
 const snapshot=JSON.stringify(d),day="2026-12-12",s=model.recoverySnapshot(d,day,30,["essential"]);eq(s.essential,50000);eq(s.required,25000);eq(s.excluded,50000);eq(s.unassigned,5000);eq(s.rows.length,3);eq(s.accounts.length,3);eq(s.currentGap,60000);eq(JSON.stringify(d),snapshot);
 eq(model.recoveryCalendar(d,day,30,[]).required,75000);eq(model.recoveryCalendar(d,day,90,["essential"]).rows.length,4);throws(()=>model.recoveryCalendar(d,day,91));throws(()=>model.recoveryCalendar(d,"2026-02-30",30));
 const pending={day,source:0,amount:10000,rates:[0,10000,0,0],parts:[0,10000,0,0],done:[false,false,false,false]};
 const q=model.recoverySnapshot({...d,entries:[pending]},day,30,["essential"]);eq(q.currentGap,60000);eq(q.accounts.find(a=>a.account===1).adjusted,25000);
 for(let i=1;i<=100;i++){const p=plan({income:i*7311,stress:i%101});for(const x of [p.normal,p.stressed]){eq(x.essentials.funded+x.obligations.funded+x.reserve.funded+x.optional.funded+x.remaining,x.income);eq(x.requiredGap>0?x.reserve.funded+x.optional.funded+x.remaining:0,0);eq(x.margin,x.income-300000);}}
 return n;
};
console.log(tests()+' comprobaciones de Smart Recovery superadas');
