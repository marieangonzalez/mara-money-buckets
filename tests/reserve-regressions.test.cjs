'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {proposeAllocation,reserveEstimate,forecastCash} = require('../smart-finance.js');

const account = (id, changes={}) => ({
  id,rate:0,balance:0,target:null,required:0,priority:0,managed:false,...changes
});

test('reserve estimate subtracts paid and already reserved amounts once', () => {
  assert.deepEqual(reserveEstimate({annual:220100,paid:31508,reserved:0,periods:10}),
    {outstanding:188592,needed:188592,perPeriod:18860});
  assert.deepEqual(reserveEstimate({annual:220100,paid:0,reserved:31508,periods:10}),
    {outstanding:220100,needed:188592,perPeriod:18860});
});

test('allocation prioritizes obligations, without counting target and required twice', () => {
  const result=proposeAllocation({income:100000,accounts:[
    account('responsibilities',{rate:4200,balance:31508,target:220100,required:220100,priority:90}),
    account('personal',{rate:5800,balance:0,priority:20})
  ]});
  assert.equal(result.rows[0].effectiveTarget,220100);
  assert.equal(result.rows[0].allocated,100000);
  assert.equal(result.rows[1].allocated,0);
  assert.equal(result.retained,0);
});

test('partner-managed balances are not allocated as personal income', () => {
  const result=proposeAllocation({income:10000,accounts:[
    account('business',{rate:10000,priority:10}),
    account('partner',{rate:0,balance:55000,managed:true})
  ]});
  assert.equal(result.rows[1].allocated,0);
  assert.equal(result.rows[1].projected,55000);
  assert.equal(result.rows[0].allocated,10000);
});

test('cash forecast does not treat future deposits as present money', () => {
  const result=forecastCash({start:'2026-12-19',days:2,
    accounts:[{id:'reg',balance:5000,protected:0,managed:false}],
    events:[
      {day:'2026-12-19',account:'reg',amount:-8000,kind:'bill',label:'Pago'},
      {day:'2026-12-20',account:'reg',amount:10000,kind:'income',label:'Ingreso futuro'}
    ]});
  assert.equal(result.firstGap,'2026-12-19');
  assert.equal(result.points[0].shortfall,3000);
});

test('linked sub-bucket reserves count only the amount above the scheduled bill', () => {
  const fs=require('node:fs');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const begin=source.indexOf('function subBucketExtra(');
  const end=source.indexOf('\nfunction subBucketPosition(',begin);
  assert.ok(begin>=0&&end>begin,'Expected pure subBucketExtra helper in index.html');
  const sum=values=>values.reduce((total,value)=>total+value,0);
  const extra=new Function('sum',source.slice(begin,end)+';return subBucketExtra;')(sum);
  const data={subBuckets:[
    {account:0,bill:'rent',reserved:10000,target:20000},
    {account:0,bill:null,reserved:5000,target:15000}
  ]};
  const rows=[{bill:{id:'rent',account:0},required:10000}];
  assert.equal(extra(data,0,rows,false),5000);
  assert.equal(extra(data,0,rows,true),25000);
  assert.equal(10000+extra(data,0,rows,true),35000);
  assert.equal(extra(data,1,rows,true),0);
});

test('a fully covered linked bill adds no duplicate reserve', () => {
  const fs=require('node:fs');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const begin=source.indexOf('function subBucketExtra(');
  const end=source.indexOf('\nfunction subBucketPosition(',begin);
  assert.ok(begin>=0&&end>begin);
  const extra=new Function('sum',source.slice(begin,end)+';return subBucketExtra;')(values=>values.reduce((a,b)=>a+b,0));
  const data={subBuckets:[{account:0,bill:'phone',reserved:27200,target:27200}]};
  assert.equal(extra(data,0,[{bill:{id:'phone',account:0},required:27200}],true),0);
});

test('home goal notices require reconciled and confirmed bank evidence', () => {
  const fs=require('node:fs');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const begin=source.indexOf('function verifiedGoalNotices(');
  const end=source.indexOf('\nfunction homeNeedsAttention(',begin);
  assert.ok(begin>=0&&end>begin);
  const filter=new Function(source.slice(begin,end)+';return verifiedGoalNotices;')();
  const notices=[{kind:'target',account:0},{kind:'shortfall',amount:100}];
  assert.equal(filter(notices,[]).length,2,'No linked-bank evidence leaves ledger-only notice');
  for(const status of [
    {status:'future',gap:0,unreconciled:0},
    {status:'confirmed',gap:100,unreconciled:0},
    {status:'confirmed',gap:0,unreconciled:50}
  ]){
    const filtered=filter(notices,[{account:0,...status}]);
    assert.deepEqual(filtered,[notices[1]]);
  }
  assert.equal(filter(notices,[{account:0,status:'confirmed',gap:0,unreconciled:0}]).length,2);
  const verified=[{account:0,status:'confirmed',gap:0,unreconciled:0}];
  for(const rows of [[],[[0,{balance:5000,required:10000}]]]){
    assert.deepEqual(filter(notices,verified,{mode:'bank-first',details:new Map(rows)}),[notices[1]],'unknown or uncovered bank-first requirement cannot be celebrated');
  }
  assert.equal(filter(notices,verified,{mode:'bank-first',details:new Map([[0,{balance:10000,required:10000}]])}).length,2);

});

test('all inline application scripts parse as valid JavaScript', () => {
  const fs=require('node:fs');
  const vm=require('node:vm');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const scripts=[...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match=>!(/\bsrc\s*=/.test(match[1]))&&match[2].trim());
  assert.ok(scripts.length>0,'Expected inline application scripts');
  for(const script of scripts)new vm.Script(script[2],{filename:'index.html:inline'});
});

test('home goal labels distinguish ledger-only, unreconciled and verified coverage', () => {
  const fs=require('node:fs');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const begin=source.indexOf('function goalCoverageLabel(');
  const end=source.indexOf('\nfunction verifiedGoalNotices(',begin);
  assert.ok(begin>=0&&end>begin);
  const label=new Function(source.slice(begin,end)+';return goalCoverageLabel;')();
  const fmt=amount=>String(amount);
  const covered={targetGap:0},missing={targetGap:300};
  assert.equal(label(missing,null,fmt),'300 por completar según registros');
  assert.equal(label(covered,null,fmt),'Meta cubierta según registros');
  assert.equal(label(covered,{status:'confirmed',gap:0,unreconciled:0},fmt),'Meta cubierta según banco y registros');
  assert.equal(label(covered,{status:'confirmed',gap:0,unreconciled:1},fmt),'Meta registrada; cobertura bancaria por verificar');
  assert.equal(label(covered,{status:'future',gap:0,unreconciled:0},fmt),'Meta registrada; cobertura bancaria por verificar');
});

test('home, bank and goal-planner mount points exist exactly once', () => {
  const fs=require('node:fs');
  const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  for(const id of ['smart-home-goals','smart-home-insights','smart-home-next','home-next-action','home-next-action-content','goal-plan-modal','goal-plan-message','goal-plan-form','smart-setup-section']){
    const matches=[...html.matchAll(new RegExp('\\bid=["\\\']'+id+'["\\\']','g'))];
    assert.equal(matches.length,1,'Expected one markup mount point: '+id);
  }
});

test('home navigation anchors point to existing document IDs', () => {
  const fs=require('node:fs');
  const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const targets=['calendar-title','smart-setup-section'];
  for(const id of targets){
    assert.ok(html.includes('href="#'+id+'"'),'Expected home link to '+id);
    assert.ok(new RegExp('\\bid=["\\\']'+id+'["\\\']').test(html),'Missing anchor target '+id);
  }
});

test('goal progress labels its real source and never shows unknown bank coverage as zero', () => {
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const begin=source.indexOf('function goalCoverageLabel('),end=source.indexOf('function verifiedGoalNotices(',begin);
  const view=new Function(source.slice(begin,end)+';return goalProgressView;')();
  const fmt=String,a={account:0,target:10000,targetGap:5000,adjusted:5000};
  assert.deepEqual(view(a,null,null,fmt),{target:10000,balance:5000,percent:50,basis:'Progreso según registros',label:'5000 por completar según registros'});
  const plan={mode:'bank-first',details:new Map([[0,{required:15000,balance:15000}]])};
  const verified={status:'confirmed',required:10000,gap:0,unreconciled:10000};
  const actual=view(a,verified,plan,fmt);
  assert.deepEqual(actual,{target:15000,balance:15000,percent:100,basis:'Progreso según saldo bancario ajustado',label:'Meta cubierta según banco · revisa diferencias con tus registros'});
  for(const kind of ['missing','stale','review','future']){
    const uncertain=view(a,{status:kind,required:10000},plan,fmt);
    assert.equal(uncertain.balance,null,kind);assert.equal(uncertain.percent,null,kind);
  }
  const duplicate=view(a,verified,{mode:'bank-first',details:new Map()},fmt);
  assert.equal(duplicate.balance,null);assert.equal(duplicate.percent,null);
  assert.ok(source.includes("view.percent===null?'':'<progress"));
  assert.ok(source.includes("safe(view.basis+' de '+state.accounts[a.account])"));
});

test('home goals exclude zero-value and invalid targets', () => {
  const fs=require('node:fs');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const match=source.match(/const goals=d\.accounts\.filter\(([^;]+)\);/);
  assert.ok(match,'Expected home goals filter');
  const select=new Function('d','return d.accounts.filter('+match[1]+');');
  const accounts=[{target:0},{target:null},{target:100},{target:-10},{target:NaN},{target:Infinity}];
  assert.deepEqual(select({accounts}),[accounts[2]]);
});

test('future-dated movements flag only their affected bank buckets', () => {
 const fs=require('node:fs');
 const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=source.indexOf(' const futureAccounts=new Set();',source.indexOf('function bucketLiquidityGuidance('));
 const end=source.indexOf('\n const goalAccounts=',begin);
 assert.ok(begin>=0&&end>begin);
 const affected=new Function('data','day',source.slice(begin,end)+';return futureAccounts;');
 const data={
  entries:[{day:'2027-01-02',source:0,parts:[0,50,0],done:[false,true,false]}],
  expenses:[{day:'2027-01-03',account:2,amount:100}],
  manualTransfers:[{day:'2027-01-04',source:3,destination:4,amount:75}],
 };
 assert.deepEqual([...affected(data,'2027-01-01')].sort(),[0,1,2,3,4]);
 assert.deepEqual([...affected(data,'2027-01-05')],[]);
 data.entries[0].done=[false,false,false];
 data.expenses[0].archived=true;
 data.manualTransfers[0].archived=true;
 assert.deepEqual([...affected(data,'2027-01-01')],[0],'An uncompleted allocation does not post into the destination');
});

test('stale or incomplete bank evidence takes priority over future movement warnings', () => {
 const fs=require('node:fs');
 const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=source.indexOf('function bankLiquidityReviewStatus(');
 const end=source.indexOf('\nfunction bucketLiquidityGuidance(',begin);
 assert.ok(begin>=0&&end>begin);
 const status=new Function(source.slice(begin,end)+';return bankLiquidityReviewStatus;')();
 assert.equal(status('stale',true),'stale');
 assert.equal(status('missing',true),'missing');
 assert.equal(status('review',true),'review');
 assert.equal(status('bank',true),'future');
 assert.equal(status('bank',false),null);
});

test('bank cards preserve specific stale and missing warnings instead of duplicate generic warnings', () => {
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const start=source.indexOf('function bucketPlainAdvice('),end=source.indexOf('function renderBucketBankEvidence(',start);
 const advice=new Function(source.slice(start,end)+';return bucketPlainAdvice;')();
 const stale={status:'stale',current:5000,available:5000},missing={status:'fresh',current:5000,available:null};
 assert.equal(advice(stale,{status:'future'},0,'savings').title,'Saldo bancario desactualizado');
 assert.equal(advice(missing,{status:'future'},0,'savings').title,'Saldo bancario incompleto');
 assert.equal(advice({status:'fresh',current:5000,available:5000},{status:'future'},0,'savings').title,'Reserva pendiente por movimientos futuros');
 const render=source.slice(end,source.indexOf('\nfunction ',end+9));
 assert.ok(render.includes("const verified=g?.status==='confirmed';"));
 assert.ok(render.includes("const covered=verified?"));
 assert.ok(render.includes("right.textContent=verified?"));
 assert.ok(render.includes("Cobertura no confirmada."));
 assert.ok(!render.includes("status('Reserva por verificar')"));
});

test('goal planner preserves visual and keyboard order without mobile autofocus of an input', () => {
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const form=source.slice(source.indexOf('<form id="goal-plan-form">'),source.indexOf('</form>',source.indexOf('<form id="goal-plan-form">')));
 assert.ok(form.indexOf('id="goal-income"')<form.indexOf('id="goal-plan-import"'));
 assert.ok(form.indexOf('Revisar distribución propuesta')<form.indexOf('id="goal-plan-import"'));
 assert.match(source,/id="goal-dialog-title" tabindex="-1"/);
 assert.ok(source.includes("matchMedia('(max-width:700px)').matches?el('goal-dialog-title'):el('goal-income')"));
});

test('bank coverage rejects the same provider account mapped to distinct buckets', () => {
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=source.indexOf('function duplicateBankAccountLink('),end=source.indexOf('function bankLiquidityReviewStatus(',begin);
 const model=new Function('bankConnectionStale','bankBalanceStamp',source.slice(begin,end)+';return {linkedBucketEvidence,redistributionBankLimit};')(()=>false,item=>item.balance_synced_at);
 const now=Date.now(),stamp=new Date(now-60000).toISOString(),data={accounts:['A','B'],removedAccounts:[]};
 const acct=(bucket,id)=>({account_id:id,bucket,bucketName:data.accounts[bucket],type:'depository',balances:{current:150,available:150,iso_currency_code:'USD'}});
 const bank=accounts=>[{status:'connected',balance_synced_at:stamp,accounts}];
 const unique=bank([acct(0,'a'),acct(1,'b')]);
 assert.equal(model.linkedBucketEvidence(data,0,unique,now).status,'fresh');
 assert.deepEqual(model.redistributionBankLimit(data,0,unique,now),{kind:'bank',limit:15000});
 const duplicate=bank([acct(0,'same'),acct(1,'same')]);
 for(const i of [0,1]){
  assert.equal(model.linkedBucketEvidence(data,i,duplicate,now).status,'review');
  assert.deepEqual(model.redistributionBankLimit(data,i,duplicate,now),{kind:'review',limit:0});
 }
});

// Include responsibility reconciliation regressions in the existing financial CI job.
require('./responsibility-payment-reconciliation-regression.cjs');

test('unreconciled redistribution cannot appear as an actionable home transfer', () => {
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=source.indexOf('function renderBankDirectedPlan(');
 const end=source.indexOf('\nfunction clearRedistribution(',begin);
 assert.ok(begin>=0&&end>begin,'Expected home redistribution renderer');
 const renderer=source.slice(begin,end);
 assert.match(renderer,/const eligibleMoves=\[\];/,'Unsafe recommendations must remain fail-closed');
 assert.match(source,/const nextMove=null;/,'Home must not advertise an unverified transfer');
 assert.match(source,/const showRedistribution=false;/,'Home CTA must not advertise an unverified transfer');
 assert.match(source,/const transfer=null;/,'Bucket cards must not advertise an unverified transfer');
});

test('salon rent and material reserves cannot be counted as transferable surplus', () => {
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=source.indexOf('function subBucketExtra(');
 const end=source.indexOf('\nfunction subBucketPosition(',begin);
 assert.ok(begin>=0&&end>begin,'Expected sub-bucket reserve helper');
 const extra=new Function('sum',source.slice(begin,end)+';return subBucketExtra;')(values=>values.reduce((a,b)=>a+b,0));
 const data={subBuckets:[
  {account:0,bill:'salon-rent',reserved:10000,target:10000},
  {account:0,bill:null,reserved:25000,target:70000}
 ]};
 const forecast=[{bill:{id:'salon-rent',account:0},required:10000}];
 assert.equal(extra(data,0,forecast,false),25000,'Materials reserve remains protected without double-counting scheduled rent');
 assert.equal(extra(data,0,forecast,true),70000,'Target planning retains full materials goal');
 assert.equal(extra(data,0,[],false),35000,'Rent reserve remains protected if no scheduled rent appears in the forecast');
 assert.equal(extra(data,1,forecast,false),0,'Unrelated accounts cannot inherit business reserves');
});

test('bank calendar reconciliation rejects duplicate hints and inventory expense matches', () => {
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=html.indexOf('function bankCalendarProposal(');
 const end=html.indexOf('\nfunction preserveBillScheduleCutoff(',begin);
 assert.ok(begin>=0&&end>begin,'Expected bank calendar proposal helper');
 const fn=new Function(
  'billDay','boundedInt','maxIncome','billRemaining','checkBillSchedule','maxEntries',
  'responsibilityExpenseCategory','payBill','billPaymentRecord',
  html.slice(begin,end)+';return bankCalendarProposal;'
 )(
  v=>/^\d{4}-\d{2}-\d{2}$/.test(v),
  (v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max,1000000,
  b=>b.amount-(b.paidTowardDue||0),()=>{},20000,
  ()=> 'Otros',b=>b,b=>b
 );
 const bill={id:'rent',due:'2026-12-19',account:0,amount:100,name:'Renta salón'};
 const draft={direction:'outflow',day:'2026-12-19',amount:100,account:0};
 const hints={bills:[{id:'rent',day:'2026-12-19'}],paid:[],transfers:[]};
 const base={accounts:['NEGOCIO'],bills:[bill],billHistory:[],expenses:[{day:draft.day,account:0,amount:100}],smartFinance:{rules:[{account:0,role:'income'}]}};
 const match=[{kind:'expense',index:0}];
 assert.throws(()=>fn({...base}, {...draft,possibleDuplicate:true},hints,match,'2026-12-20'),/revisión manual/);
 assert.throws(()=>fn({...base,expenses:[{...base.expenses[0],stock:true}]},draft,hints,match,'2026-12-20'),/revisión manual/);
 const valid=fn(base,draft,hints,match,'2026-12-20');
 assert.equal(valid.created,false);
 assert.equal(valid.next.expenses.length,1);
 assert.equal(valid.next.expenses[0].billPayment.id,'rent');
});

test('multiple reserves linked to one bill subtract its forecast only once', () => {
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const begin=html.indexOf('function subBucketExtra(');
 const end=html.indexOf('\nfunction subBucketPosition(',begin);
 assert.ok(begin>=0&&end>begin,'Expected sub-bucket reserve helper');
 const extra=new Function('sum',html.slice(begin,end)+';return subBucketExtra;')(values=>values.reduce((a,b)=>a+b,0));
 const data={subBuckets:[
  {account:0,bill:'rent',reserved:8000,target:8000},
  {account:0,bill:'rent',reserved:7000,target:7000},
  {account:0,bill:null,reserved:2000,target:5000}
 ]};
 const forecast=[{bill:{id:'rent',account:0},required:10000}];
 assert.equal(extra(data,0,forecast,false),7000,'Only one $100 bill offset applies to combined $150 linked reserves');
 assert.equal(extra(data,0,forecast,true),10000,'Unlinked target remains protected');
 assert.equal(extra(data,0,[],false),17000,'All reserves remain protected without forecast');
 assert.equal(extra(data,1,forecast,false),0,'Reserves do not leak into another account');
});

test('business free cash excludes upcoming bills, pending outgoing allocations and material reserves', () => {
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('function subBucketExtra(');
 const end=html.indexOf('\nfunction changeSubBucket(',start);
 assert.ok(start>=0&&end>start,'Expected reserve position helpers');
 const position=new Function('billDay','boundedInt','shiftBillDay','isManaged','isIvu','balancesFor','billForecast','sum','coupleLedger',html.slice(start,end)+';return subBucketPosition;')(
  v=>/^\d{4}-\d{2}-\d{2}$/.test(v),
  (v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max,
  (v)=>v,()=>false,()=>false,
  ()=>({posted:[100000]}),
  ()=>({rows:[{bill:{id:'rent',account:0},required:10000}]}),
  values=>values.reduce((a,b)=>a+b,0),
  ()=>({locations:new Map()})
 );
 const data={accounts:['NEGOCIO'],entries:[{source:0,parts:[0,12000],done:[true,false]}],expenses:[],opening:[],manualTransfers:[],
  bills:[],subBuckets:[{account:0,bill:'rent',reserved:10000,target:10000},{account:0,bill:null,reserved:25000,target:70000}],
  smartFinance:{horizon:30,rules:[{account:0,protected:5000}]}};
 const result=position(data,0,'2026-12-20');
 assert.equal(result.outgoing,12000,'Pending outgoing allocation remains unavailable');
 assert.equal(result.required,40000,'Rent, material reserve and protected cash are all accounted for');
 assert.equal(result.free,48000,'Only cash remaining after obligations is free');
 assert.equal(result.gap,0);
});


test('recurring reserve pace and linked contributions preserve the financial ledger', () => {
 require('../smart-reserve-plan-tests.cjs');
});
