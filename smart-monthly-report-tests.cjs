'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const m=new Function(code.slice(0,code.indexOf('const el = id =>'))+'\n'+code.slice(code.indexOf('// Read-only reports:'),code.indexOf('const monthLabel='))+';return {reportMonthPeriod,reportMonthSnapshot,reportUpcoming};')();
const day='2026-12-20';
const bill=(id,account,amount,due,frequency='once',paidTowardDue=0)=>({id,name:id,account,amount,due,frequency,anchor:Number(due.slice(8)),paidTowardDue});
const data={accounts:['Negocio','Pagos','Owen','IVU','Eliminada'],removedAccounts:[4],smartFinance:{rules:[{account:2,role:'managed'},{account:3,role:'ivu'}]},entries:[
 {day,source:0,amount:11000,ivu:{amount:1000},parts:[5000,5000,0,1000,0],done:[false,false,false,false,false]},
 {day:'2026-11-20',source:0,amount:8000,parts:[8000,0,0,0,0],done:[false,false,false,false,false]},
 {day:'2026-11-21',source:0,amount:9000,parts:[9000,0,0,0,0],done:[false,false,false,false,false]},
 {day,source:2,external:true,amount:7000,parts:[0,0,7000,0,0],done:[false,false,false,false,false]},
 {day,source:0,external:true,amount:3000,parts:[0,3000,0,0,0],done:[false,false,false,false,false]},
 {day,source:4,amount:99999,parts:[0,0,0,0,99999],done:[false,false,false,false,false]},
 {day,source:0,amount:90000,archived:true,parts:[90000,0,0,0,0],done:[false,false,false,false,false]},
 {day:'2026-12-21',source:0,amount:100000,parts:[0,100000,0,0,0],done:[false,false,false,false,false]}
],expenses:[
 {day,account:1,amount:2000,category:'Vivienda y servicios',billPayment:{id:'rent'}},
 {day,account:0,amount:1000,category:'Negocio y materiales',businessExpense:true,budgetId:'materials'},
 {day,account:1,amount:3000,category:'Comida y supermercado',shared:{amount:1000}},
 {day,account:1,amount:400,budgetId:'gas',category:'Transporte'},
 {day,account:2,amount:200}, {day,account:3,amount:1000,ivuPayment:true},
 {day,account:4,amount:90000},{day,account:1,amount:90000,archived:true},
 {day:'2026-12-21',account:1,amount:90000}
],bills:[bill('rent',1,5000,'2026-12-19','weekly',1000),bill('unassigned',null,3000,'2026-12-23'),bill('owen',2,9000,'2026-12-24'),bill('removed',4,1000,'2026-12-25')],subBuckets:[{account:1,reserved:4000}],manualTransfers:[{day,source:0,destination:1,amount:1000}]};
const before=JSON.stringify(data);
const r=m.reportMonthSnapshot(data,'2026-12',day);
assert.deepEqual(r.period,{start:'2026-12-01',end:day,partial:true,previousStart:'2026-11-01',previousEnd:'2026-11-20'});
assert.equal(r.current.income,10000);assert.equal(r.current.expense,5400);assert.equal(r.current.net,4600);assert.equal(r.current.external,10000);
assert.equal(r.current.ivu,1000);assert.equal(r.current.thirdExpense,1200);
assert.equal(r.current.billPaid,2000);assert.equal(r.current.business,1000);assert.equal(r.current.other,2400);assert.equal(r.current.budget,1400);
assert.equal([...r.current.categories.values()].reduce((a,b)=>a+b,0),5400);
assert.equal(r.previous.income,8000);assert.equal(r.trend.length,6);assert.equal(r.trend.at(-2).income,17000);
assert.equal(m.reportMonthPeriod('2026-11',day).previousEnd,'2026-10-31');
assert.equal(m.reportMonthPeriod('2028-03','2028-03-30').previousEnd,'2028-02-29');
assert.throws(()=>m.reportMonthPeriod('2027-01',day),/mes/);
const f=m.reportUpcoming(data,day,7);assert.equal(f.total,13000);assert.equal(f.overdue,4000);assert.equal(f.unassigned,4000);assert.equal(f.groups.get(1),9000);assert.equal(f.pending,6000);assert.equal(f.reserved,4000);
assert.throws(()=>m.reportUpcoming(data,day,2),/horizonte/);
assert.equal(JSON.stringify(data),before);
console.log('PASS monthly comparisons, own and third-party scope, no transfer or IVU double-count, partial payments, rollover dates and horizon');
