'use strict';
const fs=require('node:fs');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const model=new Function(script.slice(0,script.indexOf('const el = id =>'))+'\nreturn {initial,validate,extendAccounts,smartDashboard};')();
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};
const day="2026-12-11",empty=model.initial(),e=model.smartDashboard(empty,day);eq(e.summary.ownBalance,0);eq(e.personalMargin,null);eq(e.notices[0].kind,"setup");
const d=model.extendAccounts(empty,["Ingresos","Responsabilidades","Personal","Ahorros","Terceros","Contribuciones"]);d.rates=[0,6000,2500,1500,0,0];d.opening=[50000,320000,100000,75000,85000,35000];
d.smartFinance={version:1,profiles:["independent"],jurisdiction:"PR",horizon:30,rules:[{account:1,role:"responsibilities",target:325000,protected:70000,priority:10},{account:2,role:"personal",target:100000,protected:10000,priority:0},{account:3,role:"savings",target:75000,protected:0,priority:0},{account:4,role:"managed",target:null,protected:0,priority:0},{account:5,role:"tax",target:null,protected:0,priority:0}],overflow:3,tax:{year:2027,income:100000,social:20000,medicare:10000,paid:10000,reserved:35000,periods:12}};
const bill=(id,amount,account,due)=>({id,name:id,amount,account,frequency:"once",due,anchor:Number(due.slice(8)),lastPaid:null});
d.bills=[bill("rent",10000,1,"2026-12-12"),bill("personal",20000,2,"2026-12-20"),bill("external",50000,4,"2026-12-13"),bill("unassigned",4000,null,"2026-12-15")];
const checked=model.validate(d),snapshot=JSON.stringify(checked),r=model.smartDashboard(checked,day);
eq(r.summary.ownBalance,580000);eq(r.summary.managedBalance,85000);eq(r.personalMargin,70000);eq(r.required,114000);eq(r.covered,110000);eq(r.shortfall,4000);eq(r.unassigned,4000);eq(r.savingsBalance,75000);eq(r.taxNeeded,85000);eq(r.next.map(b=>b.name),["rent","personal"]);eq(r.notices.some(n=>n.kind==="target"&&n.account===3),true);eq(r.notices.some(n=>n.kind==="unassigned"),true);eq(JSON.stringify(checked),snapshot);
const pending={day,source:0,amount:10000,rates:[0,0,10000,0,0,0],parts:[0,0,10000,0,0,0],done:[false,false,false,false,false,false]};
const p=model.smartDashboard({...checked,entries:[pending]},day);eq(p.personalMargin,70000);eq(p.accounts.find(a=>a.account===2).pendingIn,10000);eq(p.accounts.find(a=>a.account===0).pendingOut,10000);
const low=model.smartDashboard({...checked,opening:[50000,10000,5000,75000,85000,35000]},day);eq(low.shortfall,99000);eq(low.personalMargin,0);
for(let i=0;i<100;i++){const t=model.smartDashboard({...checked,opening:[50000,i*1000,i*500,75000,85000,35000]},day);eq(t.covered+t.accounts.reduce((s,a)=>s+Math.max(0,a.required-a.covered),0)+t.unassigned,t.required);eq(t.summary.managedBalance,85000);}
return n;
};
console.log(tests()+' comprobaciones de dashboard superadas');
