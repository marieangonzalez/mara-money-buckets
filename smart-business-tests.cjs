'use strict';
const fs=require('node:fs');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const makeModel=code=>new Function(code.slice(0,code.indexOf("const el = id =>"))+"\nreturn {initial,validate,extendAccounts,businessPurchase,businessInventory,businessSummary,balancesFor};")();
const model=makeModel(script);
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Check "+n+": "+JSON.stringify({actual:a,expected:b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
let d=model.extendAccounts(model.initial(),["Negocio"]);d.rates=[10000];d.opening=[100000];d.business.items=[{id:"gel",name:"Gel",minimum:2}];d=model.validate(d);
const buy=(data,id,day,quantity,amount)=>model.businessPurchase(data,{id,item:"gel",day,quantity,amount,account:0,supplier:"Proveedor"});
const use=(data,id,day,quantity)=>model.validate({...data,business:{...data.business,usage:[...data.business.usage,{id,item:"gel",day,quantity}]}});
const a=buy(d,"p1","2026-12-01",10,10001);eq(model.balancesFor(a.entries,a.expenses,a.opening,[]).posted,[89999]);eq(d.expenses.length,0);
const b=buy(a,"p2","2026-12-02",5,7500);
const c=use(b,"u1","2026-12-03",12);const inv=model.businessInventory(c);eq(inv.items[0].quantity,3);eq(inv.items[0].value,4500);eq(inv.costs[0].cost,13001);eq(model.balancesFor(c.entries,c.expenses,c.opening,[]).posted,[82499]);
const sale={day:"2026-12-03",amount:25000,source:0,rates:[10000],parts:[25000],done:[false],businessSale:true};const s=model.validate({...c,entries:[sale],expenses:[...c.expenses,{day:"2026-12-03",amount:2000,account:0,note:"Renta",category:"",businessExpense:true}]});
const r=model.businessSummary(s,"2026-12-01","2026-12-31");eq([r.sales,r.purchases,r.cost,r.operating,r.margin,r.inventoryValue],[25000,17501,13001,2000,9999,4500]);
eq(model.validate(s),s);throws(()=>use(c,"u2","2026-12-04",4));throws(()=>use(b,"u2","2026-11-30",1));throws(()=>buy(b,"p1","2026-12-04",1,100));throws(()=>model.validate({...c,expenses:[]}));throws(()=>model.validate({...c,business:{...c.business,items:[]}}));throws(()=>model.validate({...s,entries:[{...sale,external:true}]}));
const archived=model.validate({...c,expenses:c.expenses.map(e=>({...e,archived:true}))});eq(model.businessInventory(archived),inv);
for(let i=1;i<=100;i++){const x=buy(d,"p1","2026-12-01",7,i*101+1);const y=use(x,"u1","2026-12-02",3);const z=use(y,"u2","2026-12-03",4);const q=model.businessInventory(z);eq(q.items[0].value,0);eq(q.items[0].quantity,0);eq(q.costs.reduce((s,c)=>s+c.cost,0),i*101+1);}
return n;
};
console.log(tests()+' comprobaciones de Smart Business superadas');
