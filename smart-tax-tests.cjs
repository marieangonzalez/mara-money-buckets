'use strict';
const api=require('./smart-finance.js');
const tests=()=>{
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Check '+n+': '+JSON.stringify({a,b}));n++;};const throws=f=>{let ok=false;try{f()}catch{ok=true}eq(ok,true)};
const est=(opts={})=>api.estimateFederalTax({year:2026,netProfit:5000000,ssWages:0,medicareWages:0,filing:'single',...opts});
const a=est();eq(a.seBase,4617500);eq(a.social,572570);eq(a.medicare,133908);eq(a.total,706478);eq(a.additionalReview,false);
eq(est({netProfit:0}).total,0);eq(est({netProfit:43000}).total,0);eq(est({netProfit:43400}).seBase,40080);
eq(est({ssWages:18450000,medicareWages:18450000}).social,0);eq(est({ssWages:18000000,medicareWages:18000000}).social,55800);
eq(est({year:2027,ssWages:18450000,medicareWages:18450000}).social,96720);eq(est({year:2027}).cap,19230000);
const w=est({netProfit:0,ssWages:5000000,medicareWages:5000000});eq(w.employeeSocial,310000);eq(w.employeeMedicare,72500);eq(w.total,0);
eq(est({filing:'separate',medicareWages:10000000}).additionalReview,true);eq(est({filing:'joint',spouseMedicare:22000000}).additionalReview,true);
eq(est({netProfit:0,medicareWages:20000000}).additionalReview,false);eq(est({netProfit:0,medicareWages:20000001}).additionalReview,true);
throws(()=>est({year:2028}));throws(()=>est({netProfit:-1}));throws(()=>est({filing:'unknown'}));throws(()=>est({spouseMedicare:1}));throws(()=>est({ssWages:1.5}));
let prev=0;for(let i=0;i<100;i++){const r=est({netProfit:i*300000});eq(r.total,r.social+r.medicare);eq(r.total>=prev,true);eq(r.social<=2287800,true);prev=r.total;}
return n;
};
console.log(tests()+' comprobaciones de estimación contributiva superadas');
