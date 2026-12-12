'use strict';
const assert=require('node:assert/strict'),{prRegularTax}=require('./smart-finance.js');
let count=0;const eq=(a,b)=>{assert.equal(a,b);count++;};
const tax=(taxable,grossForFactor=taxable,year=2026)=>prRegularTax({taxable,grossForFactor,year});
for(const [n,t] of [[0,0],[900000,0],[2500000,112000],[4150000,343000],[6150000,843000],[6800000,1057500]])eq(tax(n).tableTax,t);
eq(tax(4150000,4500000).regularTax,315560);
eq(tax(6800000,8000000).regularTax,972900);
eq(tax(9000000,10000000).factor,92);eq(tax(9000000,10000001).factor,95);
eq(tax(4150000,4500000,2025).provisional,false);
eq(tax(4150000,4500000).provisional,true);
eq(tax(4150000,4500000).reviewRequired,true);
for(const x of [{year:2027,taxable:100,grossForFactor:100},{year:2026,taxable:101,grossForFactor:100},{year:2026,taxable:50000001,grossForFactor:50000001}]){assert.throws(()=>prRegularTax(x));count++;}
let last=0;for(let n=0;n<=10000000;n+=100000){const r=tax(n);eq(r.regularTax>=last,true);last=r.regularTax;}
console.log(count+' comprobaciones de contribución normal PR superadas');
