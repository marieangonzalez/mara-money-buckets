'use strict';
const api=require('./smart-finance.js');
function runTests(api){
  const {proposeAllocation:p,reserveEstimate:t}=api;
  let count=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}));count++;};
  const accounts=(reg=320000)=>[{id:"r",rate:6000,balance:reg,target:325000,required:0,priority:10,managed:false},{id:"p",rate:2500,balance:0,target:null,required:0,priority:1,managed:false},{id:"s",rate:1500,balance:0,target:null,required:0,priority:1,managed:false},{id:"o",rate:0,balance:12345,target:null,required:0,priority:0,managed:true}];
  const amounts=x=>x.rows.map(r=>r.allocated);
  eq(amounts(p({income:33500,accounts:accounts(),overflowId:"s"})),[5000,8375,20125,0]);
  eq(p({income:33500,accounts:accounts()}).retained,15100);
  eq(amounts(p({income:33500,accounts:accounts(286000)})),[20100,8375,5025,0]);
  eq(amounts(p({income:1,accounts:accounts(0)})),[1,0,0,0]);
  eq(amounts(p({income:0,accounts:accounts()})),[0,0,0,0]);
  let a=accounts();a[0].required=350000;
  eq(amounts(p({income:33500,accounts:a})),[30000,2188,1312,0]);
  a=accounts();a[0].required=400000;
  eq(p({income:33500,accounts:a}).rows[0].urgentShortfall,46500);
  a=accounts();a[2].target=0;
  eq(p({income:33500,accounts:a,overflowId:"s"}).retained,20125);
  a=accounts(-5000);a[0].required=1000;
  eq(p({income:1000,accounts:a}).rows[0].urgentShortfall,5000);
  eq(t({annual:1000000,paid:250000,reserved:300000,periods:10}),{outstanding:750000,needed:450000,perPeriod:45000});
  eq(t({annual:100,paid:150,reserved:0,periods:3}),{outstanding:0,needed:0,perPeriod:0});
  let threw=false;try{p({income:100,accounts:accounts(),overflowId:"o"})}catch{threw=true}eq(threw,true);
  for(let i=0;i<100;i++){const q=p({income:i*173,accounts:accounts(i*3300),overflowId:"s"});eq(q.rows.reduce((s,r)=>s+r.allocated,0)+q.retained,i*173);eq(q.rows[3].allocated,0);}
  return count;
}
console.log(runTests(api)+' comprobaciones superadas');
