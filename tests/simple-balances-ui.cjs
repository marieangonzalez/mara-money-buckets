'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 try {
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(()=>{
    const d=extendAccounts(initial(),['Pagos ejemplo','Personal ejemplo','Ingresos ejemplo','Terceros ejemplo','Ahorros ejemplo']),day=localDay();
    d.rates=[4000,2000,3000,0,1000];d.opening=[60000,50000,20000,800000,70000];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['responsibilities','personal','income','managed','savings'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.bills=[{id:'bill',name:'Renta',category:'',amount:39000,account:0,due:day,frequency:'once',anchor:Number(day.slice(8)),lastPaid:null}];
    d.creditCards=[{label:'PayPal',bank:'Synchrony',limit:500000,opening:5000,apr:3049,minimum:null,due:'',lastFour:'',movements:[]}];
    d.subBuckets=[{id:'a',name:'Viajes',account:1,target:20000,reserved:0,priority:90,bill:null}];
    state=validate(d);cloudUser={id:'simple-fixture',email:'fixture@example.invalid'};cloudUnlock();bankAccess={epoch:cloudEpoch,user:cloudUser.id};
    const stamp=new Date(Date.now()-60000).toISOString();
    const accounts=[500,300,400,900,100].map((amount,i)=>({bucket:i,bucketName:d.accounts[i],account_id:'acct'+i,type:'depository',balances:{current:amount,available:amount,iso_currency_code:'USD'}}));
    renderBank({items:[{id:'bank',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts,transactions:[]}]});
    window.bankRequests=0;bankRequest=async()=>{window.bankRequests++;throw Error('test must not request live bank');};
    history.replaceState(null,'','#inicio');showView();
   });
   const before=await page.evaluate(()=>JSON.stringify([state,bankData]));
   await page.locator('#home-summary').waitFor({state:'visible'});
   assert.equal(await page.locator('#home-today-card #home-next-action').isVisible(),true,'plan and advice are together');
   assert.equal(await page.locator('#home-today-card .home-reserve-card').isVisible(),true);
   assert.equal(await page.locator('#home-money-section .simple-overview-grid > div').count(),2);
   assert.match(await page.locator('.simple-home-primary > strong').innerText(),/1,300\.00/);
   assert.match(await page.locator('#simple-free').innerText(),/50\.00/);
   assert.match(await page.locator('#simple-assigned').innerText(),/1,250\.00/);
   assert.equal(await page.locator('.simple-home-more').evaluate(e=>e.open),false,'secondary links are closed at first');
   assert.equal(await page.locator('.home-details').evaluate(e=>e.open),false,'learning forecast is collapsed');
   assert.equal(await page.locator('#simple-week-learning').isVisible(),false);
   await page.locator('.simple-home-more > summary').click();
   assert.match(await page.locator('#simple-card-debt').innerText(),/50\.00/);
   await page.locator('#simple-card-debt a').click();
   await page.locator('#card-budget').waitFor({state:'visible'});
   assert.match(await page.locator('#card-budget-debt').innerText(),/50\.00/);
   assert.match(await page.locator('.card-budget-grid > div').nth(0).innerText(),/50\.00/);
   assert.match(await page.locator('.card-budget-grid > div').nth(1).innerText(),/0\.00/);
   assert.equal(await page.locator('#card-credit-details').evaluate(e=>e.open),false);
   assert.equal(await page.locator('#card-history-details').evaluate(e=>e.open),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'card view has no horizontal overflow');
   assert.equal(await page.locator('#card-movement-form').isVisible(),false,'form hidden until a choice');
   if(width===390&&process.env.CARD_PREVIEW)await page.screenshot({path:process.env.CARD_PREVIEW,fullPage:true});
   await page.locator('[data-card-kind="payment"]').click();
   assert.equal(await page.locator('#card-movement-form select[name=kind]').inputValue(),'payment');
   assert.match(await page.locator('#card-kind-help').innerText(),/ya hiciste/);
   // A charge greater than the remaining cash leaves a card shortfall;
   // a same-day payment invalidates spendable cash until bank evidence catches up.
   const variants=await page.evaluate(()=>{
    const original=state,day=localDay(),bank=redistributionBankContext();
    const extra={kind:'purchase',day,amount:8000,note:'Compra ejemplo'};
    state=validate({...state,creditCards:state.creditCards.map(c=>({...c,movements:[extra]}))});
    renderSmartDashboard();
    const short=cardPaymentBudget(simpleMoneySnapshot(state,day,bank));
    const text=el('card-budget').innerText;
    const paid={kind:'payment',day,amount:1000,note:'Pago ejemplo'};
    state=validate({...state,creditCards:state.creditCards.map(c=>({...c,movements:[extra,paid]}))});
    renderSmartDashboard();
    const review=cardPaymentBudget(simpleMoneySnapshot(state,day,bank));
    const reviewText=el('card-budget').innerText;
    state=original;render();history.replaceState(null,'','#inicio');showView();
    return {short,text,review,reviewText};
   });
   assert.deepEqual([variants.short.debt,variants.short.covered,variants.short.gap,variants.short.free],[13000,10000,3000,0]);
   assert.match(variants.text,/30\.00/);
   assert.equal(variants.review.covered,null);
   assert.match(variants.reviewText,/Actualiza tus cuentas/);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'card budget is read-only');
   if(await page.locator('.simple-home-more').evaluate(e=>e.open))await page.locator('.simple-home-more > summary').click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
   assert.equal(await page.locator(width<701?'#mobile-nav > :is(a,button)':'.primary-nav > :is(a,button)').count(),3,'three top-level destinations');
   await page.locator(width<701?'#mobile-more':'#desktop-more').click();
   assert.equal(await page.locator('#more-advanced').evaluate(e=>e.open),false);
   await page.locator('#mobile-record').click();
   assert.equal(await page.locator('#mobile-record-links a[href="#income"]').isVisible(),true);
   await page.locator('#mobile-record-back').click();
   assert.equal(await page.locator('#mobile-more-links').isVisible(),true);
   await page.locator('#mobile-sheet-close').click();
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'initial overview is read-only');
   await page.locator('#home-income-shortcut').click();
   await page.locator('#home-daily-income').waitFor({state:'visible'});
   await page.evaluate(()=>{history.replaceState(null,'','#inicio');showView();});
   await page.locator('.simple-home-more > summary').click();
   await page.locator('.home-details a[href="#smart-subbuckets"]').click();
   await page.locator('#sub-open').waitFor({state:'visible'});
   await page.locator('#sub-open').click();
   await page.locator('#sub-account').selectOption('1');
   assert.match(await page.locator('#sub-position').innerText(),/Saldo para reservar según banco/);
   assert.match(await page.locator('#sub-position').innerText(),/300\.00/);
   assert.match(await page.locator('#sub-position').innerText(),/500\.00/);
   await page.locator('#sub-cancel').click();
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'navigation and review never write money');
   await page.locator('#sub-all-prepare').click();
   assert.match(await page.locator('#sub-all-preview').innerText(),/200\.00/);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'preview never writes');
   await page.evaluate(()=>{window.fixtureWrites=0;save=next=>{state=validate(next);window.fixtureWrites++;return true;};});
   await page.locator('#sub-all-apply').click();
   assert.match(await page.locator('#sub-all-preview').innerText(),/Reservas organizadas/);
   assert.deepEqual(await page.evaluate(()=>[window.fixtureWrites,state.subBuckets[0].reserved]),[1,20000]);
   assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(bankData))),JSON.parse(before)[1],'virtual allocation never changes bank snapshot');
   await page.evaluate(()=>{
    const day=localDay();state=validate(confirmManualBillPayment(state,'bill',day,day,39000,'new',day));render();
    history.replaceState(null,'','#inicio');showView();
   });
   assert.match(await page.locator('.simple-home-primary > strong').innerText(),/1,300\.00/,'manual payment does not change bank');
   assert.equal(await page.locator('#simple-free').innerText(),'Por verificar');
   assert.match(await page.locator('#simple-money-note').innerText(),/pagos recientes/);
   await page.evaluate(()=>{
    const item=bankData.items[0];renderBank({items:[{...item,balance_synced_at:new Date(Date.now()-2*86400000).toISOString()}]});
    history.replaceState(null,'','#account-balances');showView();
   });
   assert.match(await page.locator('[data-bucket-index="0"] .bucket-card-label').innerText(),/Último disponible informado/);
   assert.match(await page.locator('[data-bucket-index="0"] .bucket-card-amount').innerText(),/500\.00/);
   // Bank says $600 available but only $80 actual, and $140 is already committed.
   // Use verified available cash, keep the full buffer, and list both existing and new transfers.
   await page.evaluate(()=>{
    const day=localDay(),d=extendAccounts(initial(),['Negocio ejemplo','Responsabilidades ejemplo','Personal ejemplo']);
    d.rates=[3300,4200,2500];d.opening=[0,0,0];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','personal'].map((role,account)=>({account,role,target:account===0?40000:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.entries=[{day,amount:14000,source:0,rates:[0,0,10000],parts:[0,0,14000],done:[false,false,false]}];
    d.bills=[{id:'due-soon',name:'Pago ejemplo',category:'',amount:15000,account:1,due:shiftBillDay(day,1),frequency:'once',anchor:Number(shiftBillDay(day,1).slice(8)),lastPaid:null},{id:'rent-next',name:'Renta ejemplo',category:'',amount:10000,account:0,due:shiftBillDay(day,2),frequency:'once',anchor:Number(shiftBillDay(day,2).slice(8)),lastPaid:null}];
    state=validate(d);const stamp=new Date(Date.now()-60000).toISOString();const accounts=d.accounts.map((bucketName,bucket)=>({bucket,bucketName,account_id:'acct'+bucket,type:'depository',balances:{current:bucket===0?80:0,available:bucket===0?600:0,iso_currency_code:'USD'}}));
    renderBank({items:[{id:'bank',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts,transactions:[]}]});render();history.replaceState(null,'','#account-balances');showView();
   });
   const newBefore=await page.evaluate(()=>JSON.stringify([state,bankData]));
   for(const id of ['bank-accounts-help','add-bucket-panel','bucket-advanced'])assert.equal(await page.locator('#account-tools-card #'+id).count(),1);
   assert.ok(await page.locator('#daily-reserve-panel').evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('#bucket-distribution'))&Node.DOCUMENT_POSITION_FOLLOWING)),'plan comes before account cards');
   await page.locator('#daily-reserve-panel > summary').click();
   const todayCard=page.locator('#daily-reserve-summary .bank-today-action'),nextCard=page.locator('#daily-reserve-summary .bank-next-income');
   assert.match(await todayCard.innerText(),/Transferencias nuevas:.*60\.00/);assert.match(await todayCard.locator('.plan-metric-grid').innerText(),/600\.00/);assert.match(await todayCard.innerText(),/140\.00/);
   const bankCalc=todayCard.locator('.plan-info').filter({hasText:'Ver saldo y cálculo'});assert.equal(await bankCalc.evaluate(e=>e.open),false);await bankCalc.locator('summary').click();assert.match(await bankCalc.innerText(),/80\.00/);await bankCalc.locator('summary').click();
   assert.match(await todayCard.textContent(),/Negocio ejemplo.*Responsabilidades ejemplo.*60\.00/);
   assert.match(await todayCard.textContent(),/Negocio ejemplo.*Personal ejemplo.*140\.00/);
   assert.match(await nextCard.locator('li').nth(0).innerText(),/90\.00/);assert.match(await nextCard.locator('li').nth(0).innerText(),/Responsabilidades ejemplo/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),newBefore,'next income plan never records money');
   // Identifying a suspected bill points to that specific account and names the debit.
   await page.evaluate(()=>{const doc=JSON.parse(JSON.stringify(bankData));doc.items[0].transactions=[{transaction_id:'possible-paid',account_id:'acct1',name:'Cargo ejemplo',amount:150,date:localDay(),iso_currency_code:'USD',pending:false}];renderBank(doc);});
   assert.match(await todayCard.innerText(),/Cargo ejemplo.*150\.00.*Pago ejemplo/);
   assert.equal(await todayCard.locator('a[href="#bank-review/bucket/1"]').count(),1);
   // A dated reserve called a fund is replenished gradually rather than treated as a bill today.
   await page.evaluate(()=>{const day=localDay(),due=shiftBillDay(day,56);state=validate({...state,smartFinance:{...state.smartFinance,rules:state.smartFinance.rules.map(r=>({...r,target:null}))},bills:[...state.bills,{id:'materials-fund',name:'Reserva materiales ejemplo',category:'Negocio y materiales',amount:40000,account:0,due,frequency:'once',anchor:Number(due.slice(8)),lastPaid:null}]});const doc=JSON.parse(JSON.stringify(bankData));doc.items[0].transactions=[];renderBank(doc);render();});
   const funds=todayCard.locator('details').filter({hasText:'Fondos para más adelante'});await funds.locator('summary').click();assert.match(await funds.innerText(),/400\.00.*50\.00 esta semana/);
   assert.match(await todayCard.locator('.plan-metric').filter({hasText:'Necesitas guardar'}).innerText(),/150\.00/);
   // A two-month fund stays a planning record with the existing supported
   // format; setup, virtual earmarks and renewal never transfer cash.
   const fundFixture=await page.evaluate((width)=>{
    const day=localDay(),due=shiftBillDay(day,width===390?35:28),rentDue=shiftBillDay(day,2);
    const d=extendAccounts(initial(),['Negocio ejemplo','Personal ejemplo']);
    d.rates=[7500,2500];d.opening=[20000,0];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','personal'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.bills=[{id:'rent',name:'Renta del salón',category:'Vivienda y servicios',amount:10000,account:0,due:rentDue,frequency:'once',anchor:Number(rentDue.slice(8)),lastPaid:null}];
    state=validate(d);const stamp=new Date(Date.now()-60000).toISOString();
    renderBank({items:[{id:'bank',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:d.accounts.map((bucket,bucketIndex)=>({bucket:bucketIndex,bucketName:bucket,account_id:'acct'+bucketIndex,type:'depository',balances:{current:bucketIndex===0?50:0,available:bucketIndex===0?200:0,iso_currency_code:'USD'}})),transactions:[]}]});
    history.replaceState(null,'','#account-balances');showView();render();el('daily-reserve-panel').open=false;
    return {due,weekly:width===390?80:100,bank:JSON.stringify(bankData),financial:JSON.stringify([state.opening,state.entries,state.expenses,state.manualTransfers])};
   },width);
   const panel=page.locator('#dated-reserve-panel');
   if(!(await panel.evaluate(e=>e.open)))await panel.locator('summary').click();
   await page.locator('#dated-reserve-add').click();
   await page.locator('#dated-reserve-name').fill('Materiales');
   await page.locator('#dated-reserve-account').selectOption('0');
   await page.locator('#dated-reserve-amount').fill('400');
   await page.locator('#dated-reserve-due').fill(fundFixture.due);
   await page.locator('#dated-reserve-cycle').selectOption('two');
   assert.ok((await page.locator('#dated-reserve-preview').innerText()).includes(fundFixture.weekly.toFixed(2)));
   await page.locator('#dated-reserve-form button[type=submit]').click();
   await page.locator('#dated-reserve-dialog').waitFor({state:'hidden'});
   const material=page.locator('#dated-reserve-list article').filter({hasText:'Materiales'});
   assert.match(await material.innerText(),/Cada 2 meses/);
   assert.match(await material.innerText(),/400\.00/);
   assert.ok((await material.locator('.dated-reserve-pace').innerText()).includes(fundFixture.weekly.toFixed(2)));
   const cashPlan=await page.evaluate(()=>simpleMoneySnapshot(state,localDay(),redistributionBankContext()).entries.find(a=>a.account===0));
   assert.equal(cashPlan.assigned,10000+fundFixture.weekly*100,'near-term obligation includes rent plus paced reserve, not full future fund');
   assert.equal(cashPlan.gap,0);
   const fixed=await page.evaluate(()=>{const day=localDay(),bank=redistributionBankContext(),d=validate({...state,smartFinance:{...state.smartFinance,rules:state.smartFinance.rules.map(r=>r.account===0?{...r,target:50000}:r)}});const snapshot=simpleMoneySnapshot(d,day,bank),plan=bankDirectedTransferPlan(d,day,smartDashboard(d,day),bank);return {assigned:snapshot.entries.find(a=>a.account===0).assigned,plan:plan.details.get(0).required};});
   assert.deepEqual(fixed,{assigned:50000,plan:50000},'fixed account target is a floor, never added to the same dated reserve');
   if(width===390&&process.env.DATED_PREVIEW)await page.screenshot({path:process.env.DATED_PREVIEW});
   await page.locator('[data-dated-fund]').click();
   await page.locator('#dated-reserve-fund-amount').fill('100');
   await page.locator('#dated-reserve-fund-form button[type=submit]').click();
   await page.locator('#dated-reserve-fund-dialog').waitFor({state:'hidden'});
   assert.match(await material.locator('.dated-reserve-grid').innerText(),/100\.00/);
   assert.equal(await page.evaluate(()=>datedReserveFundingPosition(state,0,localDay(),redistributionBankContext()).basis),20000,'dated funding uses $200 available rather than $50 current');
   assert.match(await material.locator('.dated-reserve-grid').innerText(),/300\.00/);
   const checks=await page.evaluate(()=>{
    const day=localDay(),b=state.bills.find(c=>c.id!=='rent'),linked=state.subBuckets.find(s=>s.bill===b.id);
    let duplicate=false,tooMuch=false,unverified=false;
    try{saveDatedReservePlan(state,{name:'Materiales de uñas',account:0,amount:40000,due:b.due,cycle:'two'},day,'new','newsub')}catch{duplicate=true;}
    try{fundDatedReserve(state,b.id,10000,day,redistributionBankContext(),'unused')}catch{tooMuch=true;}
    try{fundDatedReserve(state,b.id,100,day,null,'unused')}catch{unverified=true;}
    return {b,linked,duplicate,tooMuch,unverified,bank:JSON.stringify(bankData),financial:JSON.stringify([state.opening,state.entries,state.expenses,state.manualTransfers])};
   });
   assert.equal(checks.b.frequency,'once','no unsupported schema value is ever stored');
   assert.equal(checks.linked.reserved,10000);assert.ok(checks.duplicate&&checks.tooMuch&&checks.unverified);
   assert.equal(checks.financial,fundFixture.financial);assert.equal(checks.bank,fundFixture.bank);
   const safety=await page.evaluate(()=>{
    const day=localDay(),due=shiftBillDay(day,4),b=state.bills.find(c=>c.id!=='rent'),bank=redistributionBankContext();
    const base=validate({...state,bills:state.bills.map(x=>x.id===b.id?{...x,amount:10000,due,anchor:Number(due.slice(8))}:x),subBuckets:state.subBuckets.map(x=>x.bill===b.id?{...x,target:0,reserved:0}:x)});
    const exact=fundDatedReserve(base,b.id,10000,day,bank,'unused');
    const low={...bank,items:bank.items.map(item=>({...item,accounts:item.accounts.map(a=>a.bucket===0?{...a,balances:{...a.balances,available:199}}:a)}))};
    let rejected=false;try{fundDatedReserve(base,b.id,10000,day,low,'unused')}catch{rejected=true;}
    return {reserved:exact.subBuckets.find(x=>x.bill===b.id).reserved,rejected};
   });
   assert.deepEqual(safety,{reserved:10000,rejected:true},'near-date reserve uses the available balance but still protects the full due amount and rent');
   await page.locator('[data-dated-pay]').click();
   await page.locator('#bill-pay-dialog').waitFor({state:'visible',timeout:4000});
   assert.match(await page.locator('#bill-pay-context').innerText(),/Materiales/);
   await page.locator('#bill-pay-form button[type=submit]').click();
   await page.locator('#bill-pay-dialog').waitFor({state:'hidden'});
   const renewal=await page.evaluate(()=>({date:datedReserveNextDate(state.bills.find(x=>x.id!=='rent')),financial:JSON.stringify([state.opening,state.entries,state.expenses,state.manualTransfers,state.billHistory])}));
   await page.evaluate(()=>{history.replaceState(null,'','#account-balances');showView();el('dated-reserve-panel').open=true;});
   await page.locator('[data-dated-edit]').click();
   assert.equal(await page.locator('#dated-reserve-due').inputValue(),renewal.date);
   await page.locator('#dated-reserve-retain').fill('0');
   await page.locator('#dated-reserve-form button[type=submit]').click();
   await page.locator('#dated-reserve-dialog').waitFor({state:'hidden'});
   const afterRenew=await page.evaluate(()=>({b:state.bills.find(c=>c.id!=='rent'),count:state.bills.length,held:state.subBuckets[0].reserved,financial:JSON.stringify([state.opening,state.entries,state.expenses,state.manualTransfers,state.billHistory])}));
   assert.equal(afterRenew.b.id,checks.b.id);assert.equal(afterRenew.b.due,renewal.date);assert.equal(afterRenew.count,2);assert.equal(afterRenew.held,0);assert.equal(afterRenew.financial,renewal.financial,'renewal preserves expense and history without a second payment');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   // The existing cash plan protects the card after scheduled bills and
   // before optional goals; only its own share of incoming money is counted.
   const coupledFixture=await page.evaluate(()=>{
    const day=localDay(),d=extendAccounts(initial(),['Negocio ejemplo','Responsabilidades ejemplo','Personal ejemplo','Ahorros ejemplo']);
    d.rates=[3000,3000,2000,2000];d.opening=[100000,0,5000,0];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','personal','savings'].map((role,account)=>({account,role,target:[50000,30000,10000,30000][account],protected:0,priority:[10,90,30,100][account]})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.bills=[{id:'bill',name:'Factura ejemplo',category:'Otros',amount:30000,account:1,due:shiftBillDay(day,1),frequency:'once',anchor:Number(shiftBillDay(day,1).slice(8)),lastPaid:null}];
    d.creditCards=[{label:'PayPal',bank:'Banco ejemplo',opening:40000,limit:500000,apr:null,minimum:null,due:'',lastFour:'',movements:[]}];
    state=validate(d);const stamp=new Date(Date.now()-60000).toISOString();
    renderBank({items:[{id:'bank',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[1000,0,50,0].map((amount,i)=>({bucket:i,bucketName:d.accounts[i],account_id:'acct'+i,type:'depository',balances:{current:amount,available:amount,iso_currency_code:'USD'}})),transactions:[]}]});
    render();history.replaceState(null,'','#account-balances');showView();el('dated-reserve-panel').open=false;el('daily-reserve-panel').open=true;
    return JSON.stringify([state,bankData]);
   });
   const cardPlan=page.locator('#daily-reserve-summary .plan-card-amounts');
   assert.match(await cardPlan.innerText(),/400\.00/);
   assert.match(await cardPlan.innerText(),/150\.00/);
   assert.match(await cardPlan.innerText(),/250\.00/);
   const proposed=page.locator('#daily-reserve-summary .plan-routes').first();
   assert.match(await proposed.innerText(),/Responsabilidades ejemplo[\s\S]*300\.00/);
   assert.match(await proposed.innerText(),/Personal ejemplo[\s\S]*200\.00/);
   assert.match(await page.locator('#daily-reserve-summary .bank-next-income-list').innerText(),/dinero para pagar tarjeta/);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),coupledFixture);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width===390&&process.env.INTEGRATED_PREVIEW){await page.setViewportSize({width,height:1510});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:process.env.INTEGRATED_PREVIEW});await page.setViewportSize({width,height:844});}
   await page.evaluate(()=>{
    const day=localDay();state=validate({...state,bills:[...state.bills,{id:'duplicate-card',name:'Pago PayPal',category:'Deudas y quiebra',amount:40000,account:1,due:day,frequency:'once',anchor:Number(day.slice(8)),lastPaid:null}]});render();
   });
   assert.match(await page.locator('#daily-reserve-summary .bank-today-action').innerText(),/Transferencias nuevas: por verificar/);
   assert.match(await page.locator('#daily-reserve-summary .plan-alert-card').innerText(),/dos veces/);
   assert.equal(await page.locator('#daily-reserve-summary .plan-card-amounts').count(),0);
   assert.equal(await page.evaluate(()=>window.bankRequests),0);
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS: '+width+'px initial dashboard, shortcuts, virtual reserve and stale/manual payment evidence');
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
