'use strict';
// Isolated production-source tests: no browser, network, Supabase, Plaid, credentials or personal data.
const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const script=html.match(/<script>\r?\n([\s\S]*?)<\/script>/)[1];
new vm.Script(script,{filename:'index-inline.js'});
const section=(start,end)=>{
 const a=script.indexOf(start),b=script.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'Production function boundaries changed: '+start);
 return script.slice(a,b);
};
const calls=[],messages=[],storage=new Map(),elements=new Map();
let callbacks,onOpen,cancelFails=false;
const context=vm.createContext({
 console, Date, URL, setTimeout,
 isManaged:(data,i)=>data.smartFinance?.rules.some(r=>r.account===i&&r.role==='managed'),
 fundingPeriods:{weekly:52,biweekly:26,monthly:12,yearly:1},
 ready:true,cloudUser:{id:'fixture-user'},cloudEpoch:1,bankBusy:false,bankLink:null,
 bankLinkGeneration:0,bankIdle:Promise.resolve(),bankData:{items:[{id:'existing-fixture',status:'connected'}]},
 window:{Plaid:{create:o=>{callbacks=o;return {open:()=>onOpen?.(o),destroy:()=>{}};}}},
 sessionStorage:{setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 location:{origin:'https://fixture.invalid',pathname:'/'},history:{replaceState:()=>{}},
 el:id=>{if(!elements.has(id))elements.set(id,{set textContent(v){messages.push(v);this.value=v;},get textContent(){return this.value;}});return elements.get(id);},
 refreshBankDraft(){},updateBankQuickToolbar(){},renderDailyIncome(){},renderBank(){},
 bankCanReconnect:()=>true,bankCanRead:()=>true,bankPendingReconnect:()=>null,bankMode:()=> 'production',
 bankRequest:async body=>{
  calls.push(body);
  if(body.action==='reconnect')return {link_token:'fixture-link',session_id:'fixture-session',item_id:body.item_id,update_mode:true,redirect_uri:'https://fixture.invalid/'};
  if(body.action==='cancel_link'&&cancelFails)throw Error('fixture raw error that must not be displayed');
  if(['cancel_link','finish_reconnect'].includes(body.action))return {items:[]};
  throw Error('unexpected request: '+body.action);
 }
});
vm.runInContext([
 section('async function bankTask(','async function refreshBankSelection('),
 section('function bankLinkDiagnostic(','el(\'bank-connect\').onclick='),
 section('const maxIncome =','const validDay ='),
 section('const validDay =','function units('),
 section('const billPeriods=','function validateBillHistory('),
 section('function shiftBillDay(','function nextBillDue('),
 section('function billOccurrencesThrough(','function billSummary('),
 section('const bankRecoveryCodes=','function profileReserveGuidance('),
 section('function linkedBucketEvidence(','// Draft only: use scheduled commitments'),
 section('function bankDirectedTransferPlan(','function renderBankDirectedPlan('),
 section('function maraAssistantAnswer(','function maraAsk('),
 section('function autoBalanceCandidates(','async function refreshStaleBankBalances('),
 section('function nextBillDue(','function billOccurrencesThrough('),
 section('const coupleShared =','const coupleFundMovement'),
 section('function coupleLedger(','function validateCouple('),
 section('function subBucketCoupleReserve(','function subBucketPosition('),
 section('function dailyReserveRates(','let dailyRateTicket='),
 section('function isIvu(','function ivuLedger('),
 section('function homeReserveOverview(','function renderSmartDashboard('),
 section('function bankOverviewSnapshot(','function renderBankOverview('),
 section('function bucketRecordedBreakdown(','function bucketCardsMarkup('),
 section('function bucketPlainAdvice(','function renderBucketBankEvidence('),
 section('function bankReviewScope(','function renderBankTransactions(')
].join('\n'),context);
const run=src=>vm.runInContext(src,context);
let count=0;
const equal=(actual,expected,label)=>{assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected,label);count++;};
const check=(actual,label)=>{assert.ok(actual,label);count++;};
const settle=()=>new Promise(r=>setImmediate(r));
async function reset(){
 await settle();calls.length=0;messages.length=0;onOpen=undefined;cancelFails=false;
}
(async()=>{
 await reset();
 // A provider can close the UI before the initiating task is done.
 onOpen=o=>o.onExit({error_code:'ITEM_LOCKED',error_message:'private fixture'}, {request_id:'private fixture'});
 await run("reconnectBank('existing-fixture')");await settle();
 equal(calls.map(x=>x.action),['reconnect','cancel_link'],'initialization exit cancels exactly one temporary session');
 equal(calls.at(-1).exit_code,'ITEM_LOCKED','backend gets safe lock code');
 check(messages.at(-1).includes('ITEM_LOCKED'),'lock code retained after cancellation');
 check(!messages.join(' ').includes('private fixture'),'raw metadata never displayed');
 check(!storage.has('msb-plaid-oauth'),'local temporary session cleared');
 callbacks.onExit({error_code:'ITEM_LOCKED'});callbacks.onSuccess('unused',{});await settle();
 equal(calls.map(x=>x.action),['reconnect','cancel_link'],'duplicate terminal callbacks ignored');

 await reset();await run("reconnectBank('existing-fixture')");
 check(messages.at(-1).includes('aún no está confirmada'),'opened window does not imply connection recovery');
 callbacks.onExit({error_type:'RATE_LIMIT_EXCEEDED',error_code:'LINK_TOKEN_RATE_LIMIT_EXCEEDED'});await settle();
 equal(calls.map(x=>x.action),['reconnect','cancel_link'],'no retry after rate limit');
 equal(calls.at(-1).exit_code,'RATE_LIMIT','only allowlisted normalized status sent to backend');
 check(messages.at(-1).includes('Demasiados intentos o solicitudes'),'rate limit distinct from locked institution');
 check(!messages.at(-1).includes('ITEM_LOCKED'),'not misclassified');

 await reset();await run("reconnectBank('existing-fixture')");cancelFails=true;callbacks.onExit({error_code:'ITEM_LOCKED'});await settle();
 check(messages.at(-1).includes('ITEM_LOCKED')&&messages.at(-1).includes('No pudimos confirmar'),'cancellation failure preserves diagnosis');
 check(!messages.at(-1).includes('fixture raw error'),'raw server information hidden on exit');

 await reset();const create=context.window.Plaid.create;
 context.window.Plaid.create=()=>{throw Error('unexpected SDK content');};
 await run("reconnectBank('existing-fixture')");await settle();context.window.Plaid.create=create;
 equal(calls.map(x=>x.action),['reconnect','cancel_link'],'Link SDK initialization failure cancels reservation');
 check(messages.at(-1).includes('No se pudo abrir'),'SDK failure described');
 check(!storage.has('msb-plaid-oauth'),'failed SDK cleared local session');

 await reset();await run("reconnectBank('existing-fixture')");callbacks.onExit(null,{});await settle();
 check(messages.at(-1).includes('sin completar'),'ordinary close not treated as failure or success');

 await reset();onOpen=o=>o.onSuccess('never-exchanged',{});
 await run("reconnectBank('existing-fixture')");await settle();
 equal(calls.map(x=>x.action),['reconnect','finish_reconnect'],'early success finalizes existing Item without exchange');
 check(messages.at(-1).includes('Conexión recuperada'),'success feedback');

 await reset();await run("reconnectBank('existing-fixture')");
 const old=callbacks;context.cloudEpoch=2;context.cloudUser={id:'other-fixture'};
 old.onExit({error_code:'ITEM_LOCKED'});old.onSuccess('unused',{});await settle();
 equal(calls.map(x=>x.action),['reconnect'],'logout/account change rejects stale callbacks');
 await reset();
 check(run("bankLinkDiagnostic({error_code:'INVALID_CREDENTIALS'})").includes('credenciales'),'credential error');
 check(run("bankLinkDiagnostic({error_code:'UNKNOWN',error_message:'private'})").includes('No se completó'),'generic safe fallback');
 check((await run("readBankReconnectError(null,{error:'Plaid Production: ITEM_LOCKED'})")).includes('ITEM_LOCKED'),'provider code in server response');
 check((await run("readBankReconnectError({context:{clone:()=>({json:async()=>({error:'Plaid Production: ITEM_LOCKED'})})}},null)")).includes('ITEM_LOCKED'),'provider code in Supabase non-2xx error context');
 check((await run("readBankReconnectError(null,{error:'Plaid Production: LINK_TOKEN_RATE_LIMIT_EXCEEDED'})")).includes('Demasiados intentos o solicitudes'),'server rate-limit code separate from lock');
 check((await run("readBankReconnectError(null,{error:'Link session already in progress'})")).includes('temporal pendiente'),'pending-session error actionable');
 check(!(await run("readBankReconnectError(null,{error:'secret fixture data'})")).includes('secret fixture'),'unrecognized server error not exposed');

 // Exact production functions for the home summary. Account snapshot is synthetic,
 // independently supplied to isolate the summary's arithmetic from unrelated UI.
 const day='2026-12-18',now=Date.parse(day+'T15:00:00Z');
 const roles=['income','responsibilities','personal','managed','ivu'];
 const rules=roles.map((role,account)=>({account,role,target:null,protected:0,priority:50}));
 const bill=(id,account,amount,due,frequency='once')=>({id,name:id,account,amount,due,anchor:Number(due.slice(8)),frequency});
 const d={accounts:['Ingreso','Pagos','Personal','Terceros','IVU'],opening:[0,20000,10000,999999,90000],removedAccounts:[],entries:[],expenses:[],manualTransfers:[],bills:[bill('today',1,6000,day),bill('tomorrow',1,9000,'2026-12-19'),bill('later',1,100000,'2026-12-26'),bill('thirdParty',3,90000,day)],subBuckets:[],coupleFinances:[],smartFinance:{rules},goalPlan:null,rates:[5000,2500,2500,0,0]};
 const dash={accounts:[{account:0,role:'income',adjusted:0,pendingOut:0,required:0,target:null},{account:1,role:'responsibilities',adjusted:20000,pendingOut:0,required:115000,target:null},{account:2,role:'personal',adjusted:10000,pendingOut:0,required:0,target:null},{account:4,role:'ivu',adjusted:90000,pendingOut:0,required:0,target:null}],horizon:30,taxNeeded:0,ivuOutstanding:0};
 context.fixture=d;context.dash=dash;context.day=day;
 const overview=(data=d,dashboard=dash,bank=null)=>{
  Object.assign(context,{fixture:data,dash:dashboard,bank});
  return run('homeReserveOverview(fixture,day,bank,dash)');
 };
 const first=overview();
 equal([first.total,first.covered,first.gap,first.todayTotal,first.todayGap],[15000,15000,0,6000,0],'week coverage excludes third party and day 8');
 const reserved=overview({...d,subBuckets:[{account:1,reserved:10000,target:10000,bill:null}]});
 equal([reserved.total,reserved.covered,reserved.gap,reserved.todayGap],[15000,10000,5000,0],'other reserve cannot fund payments');
 const coupled=overview({...d,coupleFinances:[{kind:'contribution',amount:8000,reverses:null},{kind:'deposit',amount:8000,reverses:null,savings:{account:1,label:'fixture'}}]});
 equal([coupled.covered,coupled.gap],[12000,3000],'household funds reserved in own account cannot pay unrelated bills');
 const linked=overview({...d,subBuckets:[{account:1,reserved:6000,target:6000,bill:'today'}]});
 equal([linked.covered,linked.gap],[15000,0],'linked bill reserve not deducted twice');
 const bank=(available,stamp=day+'T14:00:00Z',current=available)=>({now,items:[{status:'connected',balance_synced_at:stamp,accounts:[{bucket:1,bucketName:'Pagos',type:'depository',balances:{current,available,iso_currency_code:'USD'}}]}]});
 const lower=overview(d,dash,bank(120));
 equal([lower.covered,lower.gap,lower.todayGap],[12000,3000,0],'bank can reduce but not inflate available funds');
 const rich=overview(d,dash,bank(1000));
 equal([rich.covered,rich.gap],[15000,0],'bank excess never increases ledger money');
 // A single coverage method must work with different dates and stale balances.
 const coverageBank=bank(120);
 Object.assign(context,{fixture:d,dash,bank:coverageBank,money:n=>'$'+(n/100).toFixed(2)});
 const seven=run('paymentCoverage(fixture,day,7,bank,dash)');
 equal([seven.confirmedGap,seven.total,seven.accounts[0].source],[3000,15000,'bank'],'calendar and Home use identical 7-day coverage');
 const eight=run('paymentCoverage(fixture,day,8,bank,dash)');
 equal([eight.confirmedGap,eight.total],[103000,115000],'later bill is included only in the longer period');
 context.sample={overview:seven,redistribution:{mode:'bank-first',status:'tax',moves:[]},accounts:d.accounts};
 equal(run("maraAssistantAnswer(sample,'¿Puedo mover dinero?').tax"),true,'assistant links actual tax blocker without implying transfer');
 check(run("maraAssistantAnswer(sample,'¿Me alcanza para mis pagos?').text").includes('$30.00'),'assistant reads shared coverage');
 check(run("maraAssistantAnswer(sample,'explica la física cuántica').text").includes('no entiendo'),'local assistant rejects unsupported topics');
 const zero=overview(d,dash,bank(0));
 equal([zero.covered,zero.gap,zero.unknown],[0,15000,false],'confirmed zero distinct from an unverified balance');
 const overdue=overview({...d,bills:[...d.bills,bill('overdue',1,2000,'2026-12-17')]});
 equal([overdue.total,overdue.todayTotal],[17000,8000],'overdue payment explicitly included in week and today total');
 const stale=overview(d,dash,bank(120,'2026-12-10T14:00:00Z'));
 equal([stale.covered,stale.gap,stale.todayGap,stale.unknown],[null,null,null,true],'stale balance is unknown, not zero');
 equal([stale.confirmedCovered,stale.confirmedGap,stale.unverified,stale.todayUnverified],[0,0,15000,6000],'stale amount explicitly isolated, never a confirmed shortage');
 const mixedData={...d,bills:[...d.bills,bill('known-pay',2,12000,day),bill('unassigned-mixed',null,1000,day)]};
 const mixed=overview(mixedData,dash,bank(120,'2026-12-10T14:00:00Z'));
 equal([mixed.confirmedCovered,mixed.confirmedGap,mixed.unverified],[10000,3000,15000],'independent registered coverage and shortage remain visible with stale bank');
 equal([mixed.todayConfirmedCovered,mixed.todayConfirmedGap,mixed.todayUnverified],[10000,3000,6000],'today mixed evidence identifies known shortage');
 equal(mixed.confirmedCovered+mixed.confirmedGap+mixed.unverified,mixed.total,'coverage decomposition preserves total');
 equal(mixed.todayConfirmedCovered+mixed.todayConfirmedGap+mixed.todayUnverified,mixed.todayTotal,'today decomposition preserves total');
 context.overview=mixed;
 check(run("homeNeedsAttention({kind:'shortfall'},overview,day)"),'unknown obligation cannot hide independently known due-today shortage');
 const mixedItems=[
   {status:'connected',balance_synced_at:day+'T14:00:00Z',transactions_synced_at:'2026-12-10T14:00:00Z',accounts:[{type:'depository',balances:{current:100,iso_currency_code:'USD'}},{type:'credit',balances:{current:99,iso_currency_code:'USD'}}]},
   {status:'connected',balance_synced_at:'2026-12-10T14:00:00Z',transactions_synced_at:day+'T14:00:00Z',accounts:[{type:'depository',balances:{current:200,iso_currency_code:'USD'}}]},
   {status:'connected',balance_synced_at:day+'T16:00:00Z',transactions_synced_at:day+'T16:00:00Z',accounts:[{type:'depository',balances:{current:300,iso_currency_code:'USD'}}]},
   {status:'connected',balance_synced_at:day+'T14:00:00Z',transactions_synced_at:day+'T14:00:00Z',connection_health:{code:'ITEM_LOCKED',needs_reconnect:true},accounts:[{type:'depository',balances:{current:400,iso_currency_code:'USD'}}]},
   {status:'connected',balance_synced_at:day+'T14:00:00Z',transactions_synced_at:day+'T14:00:00Z',accounts:[{type:'depository',balances:{current:null,iso_currency_code:'USD'}}]},
   {status:'disconnected',synced_at:day+'T14:00:00Z',accounts:[{type:'depository',balances:{current:500,iso_currency_code:'USD'}}]}
 ];
 Object.assign(context,{mixedItems,now});
 const combined=run('bankOverviewSnapshot(mixedItems,now)');
 equal([...combined.fresh],[['USD',10000]],'fresh bank total ignores credit, stale, future, blocked and disconnected');
 equal([...combined.stale],[['USD',90000]],'earlier bank observations separately aggregated');
 equal([combined.freshBalances,combined.freshTransactions,combined.missing,combined.freshCount,combined.staleCount],[2,2,1,1,3],'independent balances and movements with missing account count');
 equal(run('bankConnectionLabel(mixedItems[2],now)'),'Datos desactualizados','future timestamps are not current');
 check(run('bankStampFresh(day+"T14:00:00Z",now)'),'recent timestamp accepted');
 check(!run('bankStampFresh(day+"T16:00:00Z",now)'),'future timestamp rejected');
 const advice=(e,g,difference,role)=>{Object.assign(context,{e,g,difference,role});return run('bucketPlainAdvice(e,g,difference,role)');};
 const freshEvidence={status:'fresh',available:5000,current:5000};
 check(advice(freshEvidence,{status:'confirmed',required:10000,covered:2000},3000,'responsibilities').href==='#bank-review','mismatch directs user to review movements before funding');
 check(advice(freshEvidence,{status:'confirmed',required:10000,covered:2000},0,'responsibilities').href==='#calendar-title','confirmed shortfall points to payments');
 check(advice(freshEvidence,{status:'confirmed',required:10000,covered:2000},0,'savings').href==='#smart-setup-section','savings shortfall points to goals, not a transfer');
 check(advice({status:'stale'},null,null,'savings').message.includes('no repitas intentos'),'stale bank gives safe concrete instructions');
 check(advice(freshEvidence,{status:'protected'},0,'managed').message.includes('No lo cuentes'),'third-party money protected');
 check(advice(freshEvidence,{status:'confirmed',required:10000,covered:10000},0,'responsibilities').message.includes('No significa'),'covered does not imply spendable');
 check(advice(null,null,null,'personal').message.includes('Anota lo que entra y sale'),'manual bucket guidance');
 const scopeData={accounts:['Negocio','Pagos'],removedAccounts:[]},scopeAccount={account_id:'a',bucket:0,bucketName:'Negocio',type:'depository',balances:{iso_currency_code:'USD'}};
 const scopeItem={id:'fixture',status:'connected',transactions_synced_at:new Date().toISOString(),accounts:[scopeAccount,{...scopeAccount,account_id:'b',bucket:1,bucketName:'Pagos'}]};
 Object.assign(context,{scopeData,scopeItem,scopeAccount});
 equal(run("bankReviewScope(scopeData,[scopeItem],'#bank-review/bucket/0')"),{index:0,name:'Negocio',valid:true,itemId:'fixture',accountId:'a',fresh:true},'scope identifies only the selected matched account');
 equal(run("bankReviewScope(scopeData,[scopeItem],'#bank-review')"),null,'general review is not scoped');
 check(!run("bankReviewScope(scopeData,[scopeItem],'#bank-review/bucket/99')").valid,'invalid route cannot expose unrelated transactions');
 check(!run("bankReviewScope(scopeData,[scopeItem,{...scopeItem,id:'other'}],'#bank-review/bucket/0')").valid,'ambiguous account must not show transactions');
 check(!run("bankReviewScope(scopeData,[scopeItem,{...scopeItem,id:'other',accounts:[{...scopeAccount,bucket:null}]}],'#bank-review/bucket/0')").valid,'same physical account elsewhere blocks scoped review');
 context.breakdownData={opening:[0,0],entries:[{day:'2026-12-18',source:0,amount:18000,parts:[10440,7560],done:[true,false]},{day:'2026-12-18',source:0,amount:2000,parts:[1000,1000],done:[true,true]},{day:'2026-12-19',source:0,amount:5000,parts:[0,5000],done:[true,true]}],expenses:[{day:'2026-12-18',account:1,amount:10000,billPayment:{id:'fixture'}},{day:'2026-12-18',account:1,amount:817},{day:'2026-12-18',account:1,amount:999,archived:true}],manualTransfers:[]};
 const beforeBreakdown=JSON.stringify(context.breakdownData);
 equal(run("bucketRecordedBreakdown(breakdownData,1,'2026-12-18')"),{opening:0,income:0,expenses:10817,paidResponsibilities:10000,incoming:1000,outgoing:0,pendingIn:7560,pendingOut:0,balance:-9817,expected:-2257},'negative balance explains actual paid expenses, completed and pending transfers without counting future or archived records');
 check(beforeBreakdown===JSON.stringify(context.breakdownData),'balance breakdown is read-only');

 check(!run("bankReviewScope({...scopeData,removedAccounts:[0]},[scopeItem],'#bank-review/bucket/0')").valid,'removed bucket cannot access another account');
 check(!run("bankReviewScope(scopeData,[{...scopeItem,accounts:[{...scopeAccount,bucketName:'Old name'}]}],'#bank-review/bucket/0')").valid,'renamed or mismatched bank link cannot show transactions');
 check(!run("bankReviewScope(scopeData,[{...scopeItem,transactions_synced_at:'2000-01-01T00:00:00Z'}],'#bank-review/bucket/0')").fresh,'scope flags older transactions separately');



 const blockedBank=bank(120);blockedBank.items[0].connection_health={code:'ITEM_LOCKED',needs_reconnect:true};
 const blockedOverview=overview(d,dash,blockedBank);
 equal([blockedOverview.covered,blockedOverview.gap,blockedOverview.unknown],[null,null,true],'recent but locked bank balance is unverified');
 const pending=overview(d,{...dash,accounts:dash.accounts.map(a=>a.account===1?{...a,adjusted:10000,pendingOut:10000}:a)},bank(200));
 equal([pending.covered,pending.gap],[10000,5000],'outgoing scheduled transfer is protected');
 const unassigned=overview({...d,bills:[...d.bills,bill('no-bucket',null,1000,day)]});
 equal([unassigned.total,unassigned.gap,unassigned.todayGap],[16000,1000,1000],'unassigned bill remains a gap');
 const future=overview({...d,entries:[{day:'2026-12-19',archived:false}]});
 equal([future.covered,future.gap,future.unknown],[null,null,true],'future income not cash today');
 context.bank=bank(0.29);equal(run('redistributionBankLimit(fixture,1,bank.items,bank.now).limit'),29,'exact cents do not lose a penny');
 context.bank=bank(0.299);equal(run('redistributionBankLimit(fixture,1,bank.items,bank.now).limit'),29,'fractional cents still rounded down');
 // Bank-directed plan: actual cash, not manually recorded deposits.
 const planData={...d,accounts:['Negocio','Pagos','Personal','Ahorros','IVU'],opening:[20000,0,0,0,0],bills:[bill('due',1,30000,day)],rates:[2000,4000,2000,2000,0],smartFinance:{rules:['income','responsibilities','personal','savings','ivu'].map((role,account)=>({account,role,target:[50000,100000,20000,20000,null][account],protected:0,priority:[10,90,30,20,0][account]}))}};
 const planDash={...dash,unassigned:0,accounts:planData.smartFinance.rules.map(r=>({account:r.account,role:r.role,adjusted:r.account===0?10000:0,required:r.account===1?30000:0,target:r.target,pendingOut:r.account===0?10000:0,pendingIn:r.account===1?10000:0}))};
 const planBank={now,items:[{status:'connected',balance_synced_at:day+'T14:00:00Z',accounts:[1200,300,500,50,900].map((available,i)=>({account_id:'bank-'+i,bucket:i,bucketName:planData.accounts[i],type:'depository',balances:{current:available,available,iso_currency_code:'USD'}}))}]};
 const bankPlan=(data=planData,dashboard=planDash,bank=planBank)=>{Object.assign(context,{planData:data,planDash:dashboard,planBank:bank});return run('bankDirectedTransferPlan(planData,day,planDash,planBank)');};
 const saved=JSON.stringify([planData,planDash,planBank]),proposal=bankPlan();
 equal(proposal.moves.map(m=>[m.source,m.destination,m.amount,m.sourceAfter,m.destinationAfter]),[[0,1,60000,50000,90000]],'bank surplus funds recipient target without manual income; outgoing and pending incoming protected');
 equal([proposal.before,proposal.proposed,proposal.after,proposal.pending],[85000,60000,25000,10000],'unreceived pending remains a real gap');
 check(JSON.stringify([planData,planDash,planBank])===saved,'bank plan is read-only');
 const cardData={...planData,creditCards:[{label:'PayPal',opening:40000,movements:[]}],smartFinance:{rules:planData.smartFinance.rules.map(r=>({...r,target:r.account===0?50000:r.account===1?30000:r.account===2?10000:r.account===3?30000:null,priority:r.account===3?100:r.priority}))}};
 const cardDash={...planDash,accounts:planDash.accounts.map(a=>({...a,pendingOut:0,pendingIn:0,target:cardData.smartFinance.rules[a.account].target}))};
 const cardBank={...planBank,items:[{...planBank.items[0],accounts:planBank.items[0].accounts.map(a=>({...a,balances:{...a.balances,current:[1000,0,50,0,900][a.bucket],available:[1000,0,50,0,900][a.bucket]}}))}]};
 const cardProposal=bankPlan(cardData,cardDash,cardBank);
 equal(cardProposal.cardPlan.status,'ready','identified personal account can receive a card reserve');
 equal(cardProposal.moves.map(m=>[m.destination,m.amount]),[[1,30000],[2,20000]],'dated bill first, then card before even high-priority optional savings');
 equal(cardProposal.details.get(2).required,50000,'existing personal buffer plus debt exactly once');
 Object.assign(context,{candidateCardPlan:cardProposal,cardData,cardDash});
 equal(run('cardTransferAmounts(candidateCardPlan)'),{debt:40000,covered:0,gap:40000,pending:0,suggested:15000,remaining:25000},'card portion excludes other personal reserve');
 const nextCard=run('bankNextIncomeSteps(cardData,day,cardDash,candidateCardPlan)');
 equal(nextCard.steps.map(x=>[x.account,x.amount,x.label]),[[2,25000,'dinero para pagar tarjeta'],[3,30000,'completar reserva']],'next income funds remaining card amount before optional goals');
 const pendingDash={...cardDash,accounts:cardDash.accounts.map(a=>a.account===2?{...a,pendingIn:10000}:a)};
 const pendingCard=bankPlan(cardData,pendingDash,cardBank);
 Object.assign(context,{pendingCard});
 equal(run('cardTransferAmounts(pendingCard)').pending,5000,'only the card-specific portion of pending incoming is counted');
 equal(run('cardTransferAmounts(pendingCard)').remaining,15000,'do not propose the same pending card funding again');
 const overlapCard={...cardData,bills:[...cardData.bills,{...bill('card-duplicate',2,40000,day),name:'Pago PayPal'}]};
 equal(bankPlan(overlapCard,cardDash,cardBank).status,'cardReview','existing card bill stops duplicate funding');
 const recentCard={...cardData,creditCards:[{label:'PayPal',opening:40000,movements:[{kind:'payment',day,amount:1000}]}]};
 equal(bankPlan(recentCard,cardDash,cardBank).cardPlan.reason,'recent','manual recent payment is not assumed reflected');
 const missingCard={...cardBank,items:[{...cardBank.items[0],accounts:cardBank.items[0].accounts.filter(a=>a.bucket!==2)}]};
 equal(bankPlan(cardData,cardDash,missingCard).cardPlan.reason,'bank','card funding requires a verified destination');
 check(bankPlan(overlapCard,cardDash,cardBank).moves.length===0,'ambiguous debt does not generate transfers');

 const possiblePaid={...planBank,items:[{...planBank.items[0],transactions_synced_at:day+'T14:00:00Z',transactions:[{account_id:'bank-1',amount:300,date:day,iso_currency_code:'USD'}]}]};
 equal(bankPlan(planData,planDash,possiblePaid).status,'paymentReview','potential already-paid responsibility suspends additional suggested transfers');
 check(!bankPlan(planData,planDash,possiblePaid).moves.length,'potential payment remains review only');
 const candidate=bankPlan(planData,planDash,possiblePaid).paymentCandidates[0];equal([candidate.account,candidate.amount,candidate.due,candidate.bankDay],[1,30000,day,day],'specific blocker describes actual debit and pending bill');
 const coveredReview={...possiblePaid,items:[{...possiblePaid.items[0],accounts:possiblePaid.items[0].accounts.map(a=>a.bucket===1?{...a,balances:{...a.balances,current:1000,available:1000}}:a)}]};
 const unrelated=bankPlan(planData,planDash,coveredReview);equal(unrelated.status,'proposal','fully funded possible payment does not block unrelated verified transfer');check(unrelated.moves.every(m=>m.destination!==1&&m.sourceAfter>=m.sourceFloor),'the full reserve remains untouched, even for a suspected bill');
 // Example: current bank balance is much lower than available, and pending transfers already use it.
 const shortData={...planData,bills:[bill('soon',1,15000,'2026-12-19'),bill('rent',0,10000,'2026-12-20')],smartFinance:{rules:planData.smartFinance.rules.map(r=>({...r,target:r.account===0?40000:0}))}};
 const shortDash={...planDash,accounts:planDash.accounts.map(r=>({...r,target:r.account===0?40000:0,required:r.account===0?10000:r.account===1?15000:0,pendingIn:0,pendingOut:r.account===0?14000:0}))};
 const shortBank={...planBank,items:[{...planBank.items[0],accounts:planBank.items[0].accounts.map(a=>({...a,balances:{...a.balances,current:a.bucket===0?80:0,available:a.bucket===0?600:0}}))}]};
 const availablePlan=bankPlan(shortData,shortDash,shortBank);equal([availablePlan.status,availablePlan.proposed,availablePlan.details.get(0).bankBasis,availablePlan.details.get(0).balance],['proposal',6000,60000,46000],'available is the withdrawable bank amount; subtract already planned outgoing only once');
 equal(availablePlan.moves.map(m=>[m.source,m.destination,m.amount,m.sourceAfter]),[[0,1,6000,40000]],'exact surplus transfer preserves the entire configured reserve');
 const trulyShortBank={...shortBank,items:[{...shortBank.items[0],accounts:shortBank.items[0].accounts.map(a=>a.bucket===0?{...a,balances:{...a.balances,current:600,available:80}}:a)}]};
 const shortPlan=bankPlan(shortData,shortDash,trulyShortBank);equal([shortPlan.status,shortPlan.proposed,shortPlan.details.get(0).bankBasis,shortPlan.details.get(0).balance],['insufficient',0,8000,-6000],'lower available balance and outgoing commitments still protect cash');
 context.shortPlan=shortPlan;const next=run('bankNextIncomeSteps(planData,day,planDash,shortPlan)');
 equal(next.steps.slice(0,2).map(x=>[x.account,x.amount,x.due]),[[0,6000,null],[1,15000,'2026-12-19']],'next received cash fills already committed source and earliest due responsibility before later reserves');
 check(next.steps.every(x=>x.account!==4),'no IVU or third-party funds used');
 equal(next.steps.slice(2).map(x=>[x.account,x.amount,x.due]),[[0,10000,'2026-12-20'],[0,30000,null]],'bill amount and optional reserve are separate steps');
 check(!run("bankNextIncomeSteps(planData,day,planDash,{...shortPlan,status:'verify'})"),'unverified bank data cannot yield a concrete future allocation');
 const materialData={...shortData,bills:[...shortData.bills,{...bill('material',0,40000,'2027-02-12'),name:'Reserva materiales ejemplo'}],smartFinance:{rules:shortData.smartFinance.rules.map(r=>({...r,target:null}))}};
 const materialDash={...shortDash,accounts:shortDash.accounts.map(r=>({...r,target:null}))};
 const pacePlan=bankPlan(materialData,materialDash,shortBank);
 equal(pacePlan.pacedReserves.map(p=>[p.amount,p.weekly,p.floor]),[[40000,5000,5000]],'eight-week dated reserve sets aside only one weekly installment before the purchase');
 equal(pacePlan.details.get(0).required,15000,'current rent and weekly material savings are separate from the full future target');
 const materialShort=bankPlan(materialData,materialDash,trulyShortBank);Object.assign(context,{materialShort,materialData,materialDash});
 const nextMaterials=run('bankNextIncomeSteps(materialData,day,materialDash,materialShort)');
 equal(nextMaterials.steps.filter(x=>x.label.includes('materiales')).map(x=>[x.account,x.amount]),[[0,5000]],'next income identifies the weekly materials amount rather than entire purchase');

 const materialWithBalance={...materialData,subBuckets:[{id:'already-held',account:0,name:'Reserva materiales ejemplo',target:40000,reserved:10000,priority:50,bill:'material'}]};
 const heldDash={...materialDash,accounts:materialDash.accounts.map(r=>r.account===0?{...r,required:r.required+10000}:r)};
 const heldPlan=bankPlan(materialWithBalance,heldDash,shortBank);equal([heldPlan.pacedReserves[0].held,heldPlan.pacedReserves[0].weekly,heldPlan.details.get(0).required],[10000,3750,23750],'existing reserve stays protected; only plan the remaining weekly contribution');
 const ignoredPaid={...possiblePaid,items:[{...possiblePaid.items[0],transactions:possiblePaid.items[0].transactions.map(t=>({...t,decision:'ignore'}))}]};
 equal(bankPlan(planData,planDash,ignoredPaid).status,'proposal','reviewed unrelated debit does not block plan');
 const stalePaid={...possiblePaid,items:[{...possiblePaid.items[0],transactions_synced_at:'2026-12-01T14:00:00Z'}]};
 equal(bankPlan(planData,planDash,stalePaid).status,'proposal','stale transaction does not assert a recent candidate');
 const historicalData={...planData,bills:[{...planData.bills[0],due:'2026-12-22'}],billHistory:[{id:'due',due:'2026-12-15',day:'2026-12-17',account:1,amount:30000}]};
 const historical=bankPlan(historicalData,planDash,possiblePaid);equal(historical.status,'proposal','a debit closer to the already recorded prior installment does not block the next bill');
 check(!historical.paymentCandidates.length&&historical.details.get(1).required>=30000,'the upcoming bill remains fully in the reserve; nothing marked paid');

 const highSavings={...planData,smartFinance:{rules:planData.smartFinance.rules.map(r=>r.account===3?{...r,priority:100}:r)},bills:[bill('urgent',1,80000,day)]};
 const urgentDash={...planDash,accounts:planDash.accounts.map(a=>a.account===1?{...a,required:80000,pendingIn:0}:a)};
 const urgent=bankPlan(highSavings,urgentDash);
 equal(urgent.moves.map(m=>[m.destination,m.amount]),[[1,50000],[3,10000]],'due bill takes precedence over a higher-priority optional savings goal');
 check(bankPlan(planData,{...planDash,taxNeeded:100}).moves.length===0,'tax reserve cannot be bypassed');
 check(bankPlan(planData,{...planDash,ivuOutstanding:100}).moves.length===0,'IVU cannot be bypassed');
 const stalePlan={...planBank,items:[{...planBank.items[0],accounts:planBank.items[0].accounts.slice(1)}]};
 check(bankPlan(planData,planDash,stalePlan).moves.length===0,'unlinked donor, personal and savings cannot donate');
 const blocked={...planBank,items:[{...planBank.items[0],balance_synced_at:'2026-12-01T14:00:00Z'}]};
 check(!bankPlan(planData,planDash,blocked).moves.length,'stale bank cannot generate transfers');
 const dup={...planBank,items:[{...planBank.items[0],accounts:[...planBank.items[0].accounts,{...planBank.items[0].accounts[0],bucket:null}]}]};
 check(!bankPlan(planData,planDash,dup).moves.length,'duplicate physical account cannot generate transfer');
 const noFloor={...planData,smartFinance:{rules:planData.smartFinance.rules.map(r=>r.account===0?{...r,target:null}:r)}};
 check(!bankPlan(noFloor,{...planDash,accounts:planDash.accounts.map(a=>a.account===0?{...a,target:null}:a)}).moves.length,'undefined source floor cannot release money');
 const missingDestination={...planBank,items:[{...planBank.items[0],accounts:planBank.items[0].accounts.filter(a=>a.bucket!==1)}]};
 equal(bankPlan(planData,planDash,missingDestination).status,'verify','unknown bill account blocks optional recommendations');
 const afterDeposit={...planBank,items:[{...planBank.items[0],accounts:planBank.items[0].accounts.map(a=>a.bucket===1?{...a,balances:{...a.balances,current:1000,available:1000}}:a)}]};
 equal(bankPlan(planData,planDash,afterDeposit).moves.map(m=>[m.destination,m.amount]),[[3,15000]],'when payment bucket reaches target, next eligible goal automatically receives suggestion');
 const zeroRegisters={...dash,accounts:dash.accounts.map(a=>a.account===1?{...a,adjusted:0}:a)};
 equal(overview(d,zeroRegisters,bank(200)).covered,15000,'bank-backed bill coverage does not require registered income');
 const autoData={pilot_split_sync:true,items:[{...planBank.items[0],id:'past',balance_synced_at:'2026-12-01T00:00:00Z'},{...planBank.items[0],id:'recent'},{...planBank.items[0],id:'locked',balance_synced_at:'2026-12-01T00:00:00Z',connection_health:{code:'ITEM_LOCKED',needs_reconnect:true}}]};
 Object.assign(context,{autoData,autoNow:now});
 equal(run('autoBalanceCandidates(autoData,autoNow,()=>0)'),['past'],'auto refresh only old healthy connected bank');
 equal(run('autoBalanceCandidates(autoData,autoNow,()=>autoNow-1000)'),[],'failed or recent attempts not retried automatically');
 equal(run('autoBalanceCandidates({...autoData,reconnect_pending:{expires:autoNow+1000}},autoNow,()=>0)'),[],'pending reconnect stops all automatic balance refresh');
 equal(run('autoBalanceCandidates({...autoData,pilot_split_sync:false},autoNow,()=>0)'),[],'no combined refresh without split-sync capability');
 const planner={...d,bills:[bill('weekly',1,10000,day,'weekly'),bill('monthly',1,20000,day,'monthly'),bill('one-off',1,100000,day)],rates:[5000,2500,2500,0,0]};
 context.fixture=planner;
 const before=JSON.stringify(planner);
 const rates=run('dailyReserveRates(fixture,25000,5)');
 const baseNeeds=rates.needs[0]; const reserveRates=run("dailyReserveRates({...fixture,bills:[...fixture.bills,{id:'materials-cycle',name:'Reserva materiales · cada 2 meses',account:0,amount:40000,due:'2027-02-05',frequency:'once',anchor:5,lastPaid:null}]},25000,5)"); equal(reserveRates.needs[0]-baseNeeds,240000,'six two-month reserve cycles counted annually');
 equal(rates.needs,[0,760000,0,0,0],'annual recurrent payments weekly and monthly, no one-off');
 equal(rates.rates,[6300,1200,2500,0,0],'integer percentage rounding and personal contribution preserved');
 check(before===JSON.stringify(planner),'reserve planner never mutates state');
 check(run("homeNeedsAttention({kind:'shortfall'}, {todayGap:0},day)===false"),'future reserve gap is not an overdue alert');
 check(run("homeNeedsAttention({kind:'shortfall'}, {todayGap:100},day)===true"),'confirmed due-today shortfall is urgent');
 console.log('PASS: '+count+' isolated checks (Link callbacks and Home / reserve arithmetic).');
})().catch(e=>{console.error(e);process.exitCode=1;});
