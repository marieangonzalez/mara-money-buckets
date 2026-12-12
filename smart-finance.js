'use strict';
// All amounts are integer cents, rates are basis points. Pure proposals only.
(function(root){
function apportion(total,weights){
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!sum)return weights.map(()=>0);
  const raw=weights.map(w=>BigInt(total)*BigInt(w));
  const out=raw.map(x=>Number(x/BigInt(sum)));
  const order=weights.map((_,i)=>i).sort((a,b)=>{const d=raw[b]%BigInt(sum)-raw[a]%BigInt(sum);return d>0n?1:d<0n?-1:a-b;});
  const remaining=total-out.reduce((a,b)=>a+b,0);
  for(const i of order.slice(0,remaining))out[i]++;
  return out;
}

function proposeAllocation({income,accounts,overflowId=null}){
  const valid=(x,min=0)=>Number.isSafeInteger(x)&&x>=min&&x<=1000000000;
  if(!valid(income)||!Array.isArray(accounts)||accounts.length<1||accounts.length>100)throw Error("Importe o cuentas inválidos.");
  const ids=new Set();
  for(const a of accounts){
    if(!a||typeof a.id!=="string"||!a.id||ids.has(a.id)||!valid(a.rate)||a.rate>10000||!valid(a.balance,-1000000000)||!(a.target===null||valid(a.target))||!valid(a.required)||!valid(a.priority)||typeof a.managed!=="boolean"||(a.managed&&(a.rate!==0||a.required!==0)))throw Error("Revisa las reglas de las cuentas.");
    ids.add(a.id);
  }
  if(accounts.reduce((s,a)=>s+a.rate,0)!==10000)throw Error("Los porcentajes elegibles deben sumar 100%.");
  if(overflowId!==null&&!accounts.some(a=>a.id===overflowId&&!a.managed))throw Error("Destino de excedente inválido.");
  const base=apportion(income,accounts.map(a=>a.rate));
  const allocated=accounts.map(()=>0);
  let remaining=income;
  const limit=accounts.map(a=>a.managed?0:a.target===null?income:Math.max(0,Math.max(a.target,a.required)-a.balance));
  const urgent=accounts.map(a=>a.managed?0:Math.max(0,a.required-a.balance));
  const assign=(i,n)=>{const amount=Math.min(n,remaining,Math.max(0,limit[i]-allocated[i]));allocated[i]+=amount;remaining-=amount;};
  const order=accounts.map((_,i)=>i).sort((a,b)=>accounts[b].priority-accounts[a].priority||a-b);
  for(const i of order)assign(i,urgent[i]);
  const demands=base.map((n,i)=>Math.max(0,Math.min(n-allocated[i],limit[i]-allocated[i])));
  const desired=demands.reduce((s,n)=>s+n,0);
  const parts=apportion(Math.min(remaining,desired),demands);
  parts.forEach((n,i)=>assign(i,n));
  const overflowBefore=remaining;
  if(overflowId!==null)assign(accounts.findIndex(a=>a.id===overflowId),remaining);
  return {income,retained:remaining,overflowBefore,rows:accounts.map((a,i)=>({id:a.id,base:base[i],allocated:allocated[i],projected:a.balance+allocated[i],target:a.target,effectiveTarget:a.target===null?null:Math.max(a.target,a.required),urgentShortfall:Math.max(0,urgent[i]-allocated[i]),managed:a.managed}))};
}

function reserveEstimate({annual,paid,reserved,periods}){
  if(![annual,paid,reserved].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000000)||!Number.isInteger(periods)||periods<1||periods>366)throw Error("Revisa la estimación y los periodos.");
  const outstanding=Math.max(0,annual-paid),needed=Math.max(0,outstanding-reserved);
  return {outstanding,needed,perPeriod:Math.ceil(needed/periods)};
}
const api={proposeAllocation,reserveEstimate};
if(typeof module==='object'&&module.exports)module.exports=api;else root.SmartFinance=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
