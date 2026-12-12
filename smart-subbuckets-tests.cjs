'use strict';
const fs=require('node:fs');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\nreturn {initial,validate,extendAccounts,subBucketPosition,changeSubBucket,replenishSubBuckets,smartProposalInput,smartDashboard,recoverySnapshot,smartForecastInput,balancesFor};")();
const model=makeModel(script);
const tests=()=>{
 let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
 const day="2026-12-12";let d=model.extendAccounts(model.initial(),["Ingresos","Responsabilidades","Terceros","IVU"]);d.rates=[0,10000,0,0];d.opening=[0,325000,500000,20000];d.smartFinance={version:1,profiles:["independent"],jurisdiction:"PR",horizon:30,rules:[{account:1,role:"responsibilities",target:325000,protected:20000,priority:10},{account:2,role:"managed",target:null,protected:0,priority:0},{account:3,role:"ivu",target:null,protected:0,priority:0}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
 d.bills=[{id:"bill",name:"Cuota",category:"",amount:39000,account:1,due:"2026-12-20",frequency:"once",anchor:20,lastPaid:null}];
 d.subBuckets=[{id:"a",account:1,name:"Cuota",target:39000,reserved:10000,priority:100,bill:"bill"},{id:"b",account:1,name:"Materiales",target:100000,reserved:70000,priority:80,bill:null},{id:"c",account:1,name:"Ahorros",target:200000,reserved:0,priority:10,bill:null}];d=model.validate(d);
 const snap=JSON.stringify(d),p=model.subBucketPosition(d,1,day);eq(p.reserved,80000);eq(p.required,129000);eq(p.free,196000);eq(p.gap,0);
 const f=model.changeSubBucket(d,"a",29000,day);eq(model.subBucketPosition(f,1,day).free,196000);eq(model.balancesFor(f.entries,f.expenses,f.opening,f.manualTransfers).posted,d.opening);eq(JSON.stringify(d),snap);
 const plan=model.replenishSubBuckets(d,1,day);eq(plan.changes,[{id:"a",amount:29000},{id:"b",amount:30000},{id:"c",amount:166000}]);eq(model.subBucketPosition(plan.next,1,day).required,325000);eq(model.subBucketPosition(plan.next,1,day).free,0);eq(model.subBucketPosition(plan.next,1,day).gap,0);eq(model.balancesFor(plan.next.entries,plan.next.expenses,plan.next.opening,plan.next.manualTransfers).posted,d.opening);
 const released=model.changeSubBucket(plan.next,"b",-20000,day);eq(model.subBucketPosition(released,1,day).free,20000);
 throws(()=>model.changeSubBucket(d,"a",30000,day));throws(()=>model.changeSubBucket(d,"b",-70001,day));throws(()=>model.changeSubBucket(plan.next,"c",1,day));
 const spent=model.validate({...plan.next,opening:[0,300000,500000,20000]});eq(model.subBucketPosition(spent,1,day).gap,25000);eq(model.replenishSubBuckets(spent,1,day).changes,[]);
 const pending={day,amount:100000,source:0,rates:[0,10000,0,0],parts:[0,100000,0,0],done:[false,false,false,false]};eq(model.subBucketPosition({...spent,entries:[pending]},1,day).gap,25000);
 eq(model.smartProposalInput(d,10000,day,d.smartFinance).accounts[1].required,359000);eq(model.smartDashboard(d,day).accounts.find(a=>a.account===1).required,129000);eq(model.recoverySnapshot(d,day,30).accounts.find(a=>a.account===1).obligations,129000);
 eq(model.smartForecastInput(d,day,30,null,null,0).accounts.find(a=>a.id==="1").protected,90000);
 throws(()=>model.validate({...d,subBuckets:[...d.subBuckets,{...d.subBuckets[0],id:"d",name:"Duplicado"}]}));throws(()=>model.validate({...d,bills:[]}));throws(()=>model.validate({...d,subBuckets:[{...d.subBuckets[0],account:2,bill:null}]}));throws(()=>model.validate({...d,subBuckets:[{...d.subBuckets[0],account:3,bill:null}]}));
 for(let i=0;i<100;i++){const next=model.validate({...d,opening:[0,129000+i*1000,500000,20000]});const result=model.replenishSubBuckets(next,1,day);const position=model.subBucketPosition(result.next,1,day);eq(position.gap,0);eq(position.required+position.free,position.adjusted);eq(JSON.stringify(result.next.opening),JSON.stringify(next.opening));}
 return n;
};
console.log(tests()+' comprobaciones de sub-buckets superadas');
