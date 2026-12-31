'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of [320,390,430]){
   const page=await browser.newPage({...devices['iPhone 13'],viewport:{width,height:844},reducedMotion:'reduce'});
   page.setDefaultTimeout(10000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(()=>{
    const d=extendAccounts(initial(),['Responsabilidades de ejemplo','Meta de ahorro de ejemplo','Gastos personales de ejemplo']);
    d.rates=[5000,3000,2000];d.opening=[50000,25000,10000];d.purposes=['Pagos','Ahorros','Personal'];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['responsibilities','savings','personal'].map((role,account)=>({account,role,target:[80000,50000,10000][account],protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    state=validate(d);cloudUser={id:'mobile-fixture',email:'fixture@example.invalid'};cloudUnlock();
   });
   const before=await page.evaluate(()=>JSON.stringify(state));
   const bankResults=await page.evaluate(async()=>{
    const saved={ready,bankData,message:el('bank-message').textContent},results=[];
    try{
     ready=false;bankData={items:[]};
     for(const message of ['Conexión recuperada. Puedes actualizar tus balances.','No se completó la autenticación bancaria.']){
      el('bank-message').textContent=message;
      await Promise.resolve();
      results.push({label:el('bank-status-open').textContent,tone:el('bank-status-open').dataset.tone});
     }
     return results;
    }finally{ready=saved.ready;bankData=saved.bankData;el('bank-message').textContent=saved.message;updateBankStatusButton();}
   });
   assert.deepEqual(bankResults,[{label:'Conexión recuperada',tone:'neutral'},{label:'Revisar banco',tone:'warning'}]);
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Bank result messages never change financial records');
   assert.equal(await page.locator('#mobile-nav').isVisible(),true);
   assert.equal(await page.locator('#learning-tip').isVisible(),false);
   await page.locator('#learning-help').click();
   assert.equal(await page.locator('#learning-tip').isVisible(),true);
   const layout=()=>page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.deepEqual(await layout(),{width,scroll:width});
   const tip=await page.locator('#learning-tip').boundingBox(),nav=await page.locator('#mobile-nav').boundingBox();
   assert.ok(tip.x>=0&&tip.x+tip.width<=width+1&&tip.y+tip.height<=nav.y,'advice must not cover navigation');
   await page.locator('#learning-toggle').click();
   assert.equal(await page.locator('#learning-tip').isVisible(),false);
   const routeFocus=await page.evaluate(()=>{
    const original=requestAnimationFrame,callbacks=[],oldAmount=el('pace-daily').value;
    window.requestAnimationFrame=callback=>{callbacks.push(callback);return 0;};
    try{
     history.replaceState(null,'','#home-income-pace');showView({});
     el('pace-daily').focus();el('pace-daily').value='250';
     callbacks.splice(0).forEach(callback=>callback());
     const editingPreserved=document.activeElement.id==='pace-daily'&&el('pace-daily').value==='250';
     showView({});
     history.replaceState(null,'','#income');showView({});el('amount').focus();
     callbacks.splice(0).forEach(callback=>callback());
     return {editingPreserved,newViewPreserved:document.activeElement.id==='amount'};
    }finally{window.requestAnimationFrame=original;el('pace-daily').value=oldAmount;history.replaceState(null,'','#inicio');showView();}
   });
   assert.deepEqual(routeFocus,{editingPreserved:true,newViewPreserved:true},'Delayed route focus must preserve typing and ignore obsolete navigation');
   assert.equal(await page.title(),'Mara Money');
   assert.equal(await page.locator('#planner-home .planner-task-group').count(),3);
   assert.equal(await page.evaluate(()=>!!(el('preview').compareDocumentPosition(el('save-entry'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'Income preview precedes saving');
   await page.evaluate(()=>{
    window.expenseReadFixture=state;state=validate({...state,expenses:[{day:localDay(),amount:500,account:0,note:'Consulta ficticia',category:'Otros'}]});
    history.replaceState(null,'','#daily-section');showView();renderExpenses();
   });
   const readBefore=await page.evaluate(()=>JSON.stringify(state));
   assert.equal(await page.locator('#expenses form').count(),0);
   await page.locator('#expense-edit-toggle').click();
   assert.equal(await page.locator('#expenses form').count(),1);
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),readBefore);
   await page.locator('#expense-edit-toggle').click();
   assert.equal(await page.locator('#expenses form').count(),0);
   await page.evaluate(()=>{state=window.expenseReadFixture;delete window.expenseReadFixture;history.replaceState(null,'','#inicio');showView();renderExpenses();});
   await page.locator('#mobile-more').click();
   await page.locator('#more-advanced > summary').click();
   await page.locator('#mobile-more-links .menu-category > summary').filter({hasText:'Planificación'}).click();
   await page.locator('#mobile-more-links a[href="#planning-tools-title"]').click();
   await page.locator('#planner-home a[href="#planner-goals"]').click();
   await page.locator('#planner-goals').waitFor({state:'visible'});
   assert.equal(await page.locator('#smart-home-goals .smart-goal').count(),3);
   for(const card of await page.locator('#smart-home-goals .smart-goal').all()){
     const box=await card.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1);
     assert.equal(await card.locator('progress').count(),1);
   }
   await page.locator('#mobile-more').click();
   await page.locator('#more-advanced > summary').click();
   await page.locator('#mobile-more-links .menu-category > summary').filter({hasText:'Finanzas personales'}).click();
   await page.locator('#mobile-more-links a[href="#goal-plan-section"]').click();
   await page.waitForFunction(()=>location.hash==='#goal-plan-section');
   assert.equal(await page.locator('#learning-tip').isVisible(),false);
   await page.locator('#open-goal-plan').click();
   const dialog=page.locator('#goal-plan-modal');
   assert.equal(await dialog.isVisible(),true);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'goal-dialog-title','mobile open should not focus a text field');
   assert.equal(await dialog.locator('form > :first-child').getAttribute('class'),'goal-plan-income');
   assert.equal(await dialog.locator('form > :last-child summary').innerText(),'Opciones avanzadas: importar un borrador');
   const box=await dialog.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1&&box.height<=844);
   const sizes=await dialog.evaluate(e=>({w:e.clientWidth,sw:e.scrollWidth,sh:e.scrollHeight,h:e.clientHeight}));
   console.log('goal layout',width,sizes);
   assert.ok(sizes.sw<=sizes.w+1,'goal dialog horizontal overflow');
   await page.locator('#goal-income').fill('2500');
   await page.locator('#goal-remainder').selectOption('2');
   await page.locator('#goal-plan-form button[type=submit]').click();
   assert.match(await page.locator('#goal-plan-message').innerText(),/Propuesta completa: 100 %/);
   assert.equal(await page.locator('#apply-goal-plan').isEnabled(),true);
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'preview does not modify financial state');
   await page.locator('#close-goal-plan').click();
   assert.equal(await dialog.isVisible(),false);
   await page.locator('#mobile-nav a[href="#account-balances"]').click();
   await page.waitForFunction(()=>location.hash==='#account-balances');
   await page.evaluate(()=>{
     bankAccess={epoch:cloudEpoch,user:cloudUser.id};
     const acct=(bucket,current,available)=>({bucket,bucketName:state.accounts[bucket],account_id:'fixture-'+bucket,type:'depository',balances:{current,available,iso_currency_code:'USD'}});
     const item=(id,stamp,account)=>({id,status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[account],transactions:[]});
     const fresh=new Date(Date.now()-60000).toISOString(),old=new Date(Date.now()-2*86400000).toISOString();
     bankData={items:[item('stale',old,acct(0,500,500)),item('missing',fresh,acct(1,250,null)),item('fresh',fresh,acct(2,100,100))]};renderBucketBankEvidence();renderSmartDashboard();
   });
   const stale=page.locator('[data-bucket-bank="0"]'),missing=page.locator('[data-bucket-bank="1"]'),fresh=page.locator('[data-bucket-bank="2"]');
   assert.match(await stale.innerText(),/Saldo bancario desactualizado/);assert.doesNotMatch(await stale.innerText(),/Reserva por verificar/);
   assert.match(await missing.innerText(),/Saldo bancario incompleto/);assert.doesNotMatch(await missing.innerText(),/Reserva por verificar/);
   assert.equal(await fresh.isHidden(),true,'covered account advice no longer crowds the list');
   assert.equal(await stale.locator('progress').count(),0,'stale coverage is not zero');
   assert.equal(await missing.locator('progress').count(),0,'missing coverage is not zero');
   const reserveCard=page.locator('[data-bucket-index="2"]');
   assert.equal(await reserveCard.locator('.bucket-card-details').getAttribute('open'),null);
   assert.equal(await reserveCard.locator('.bucket-reserve-mini').isVisible(),false,'Reserve progress is disclosed inside account details');
   assert.equal(await reserveCard.locator('.bucket-status').first().isVisible(),false,'ordinary advice is in details');
   const reserveBefore=await page.evaluate(()=>JSON.stringify(state));
   await reserveCard.locator('.bucket-card-details>summary').click();
   assert.equal(await reserveCard.locator('.bucket-status').first().isVisible(),true);assert.match(await reserveCard.locator('.bucket-status').innerText(),/Meta cubierta según banco/);
   assert.equal(await reserveCard.locator('.bucket-reserve-mini progress').getAttribute('value'),'100');
   assert.equal(await reserveCard.locator('.bucket-reserve-mini').isVisible(),true);
   await reserveCard.locator('.bucket-card-details>summary').click();
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),reserveBefore,'Disclosing reserve details never saves data');
   await stale.locator('.bucket-next-step button').click();
   await page.locator('#simple-info-dialog').waitFor({state:'visible'});
   assert.match(await page.locator('#simple-info-content').innerText(),/no repitas intentos/);
   await page.locator('#simple-info-dialog [data-simple-close]').click();
   await page.locator('#mobile-nav a[href="#inicio"]').click();
   await page.locator('#mobile-more').click();
   await page.locator('#mara-assistant-open').click();
   await page.locator('#mara-assistant-dialog [data-mara-question]').first().click();
   assert.match(await page.locator('#mara-assistant-answer').innerText(),/pagos|registrados/i);
   await page.locator('#mara-assistant-dialog [data-simple-close]').click();
   await page.locator('#mobile-more').click();
   await page.locator('#more-advanced > summary').click();
   await page.locator('#mobile-more-links .menu-category > summary').filter({hasText:'Planificación'}).click();
   await page.locator('#mobile-more-links a[href="#planning-tools-title"]').click();
   await page.locator('#planner-home a[href="#planner-goals"]').click();
   await page.locator('#planner-goals').waitFor({state:'visible'});
   const goals=page.locator('#smart-home-goals .smart-goal');
   assert.equal(await goals.nth(0).locator('progress').count(),0);
   assert.match(await goals.nth(0).innerText(),/Por verificar/);
   assert.equal(await goals.nth(1).locator('progress').count(),0);
   assert.equal(await goals.nth(2).locator('progress').getAttribute('value'),'100');
   assert.match(await goals.nth(2).locator('progress').getAttribute('aria-label'),/saldo bancario/);
   await page.locator('#mobile-nav a[href="#account-balances"]').click();
   await page.locator('#account-balances').waitFor({state:'visible'});
   const duplicates=await page.evaluate(()=>{
     const saved=bankData;
     try{
       const items=structuredClone(saved.items);
       // Duplicate a physical bank account across two otherwise valid mapped buckets.
       for(const i of [0,2]){items[i].balance_synced_at=new Date(Date.now()-60000).toISOString();items[i].accounts[0].account_id='same-physical-fixture';}
       bankData={items};renderBucketBankEvidence();
       return [0,2].map(i=>{const node=document.querySelector('[data-bucket-bank="'+i+'"]');return {message:node.textContent,balance:node.closest('.bucket-card').querySelector('.bucket-card-label').textContent,amount:node.closest('.bucket-card').querySelector('.bucket-card-amount').textContent,progress:node.querySelectorAll('progress').length};});
     }finally{bankData=saved;renderBucketBankEvidence();renderSmartDashboard();}
   });
   for(const duplicate of duplicates){assert.match(duplicate.message,/Vínculo bancario por revisar/);assert.match(duplicate.balance,/Disponible bancario por verificar/);assert.equal(duplicate.amount,'—','ambiguous account must not present the manual ledger as bank cash');assert.equal(duplicate.progress,0);}

   await page.locator('#mobile-more').click();
   await page.locator('#mobile-more-links .more-essentials a[href="#banking-title"]').click();
   await page.evaluate(()=>{
     window.dailyReviewFixture={data:bankData,request:bankRequest};window.dailyReviewCalls=0;
     bankRequest=async()=>{window.dailyReviewCalls++;throw Error('Read-only shortcut must not call a backend');};
     const item=bankData.items[0],day=localDay(),transaction=(id,date,extra={})=>({transaction_id:id,account_id:item.accounts[0].account_id,name:'Café de prueba',amount:-10,date,iso_currency_code:'USD',...extra});
     renderBank({items:[{...item,transactions:[transaction('recent',day),transaction('old',shiftBillDay(day,-7)),transaction('future',shiftBillDay(day,1)),transaction('recorded',day,{recorded:true})]}]});setBankView('summary');
   });
   assert.match(await page.locator('#bank-review-next-note').innerText(),/^1 movimiento/);
   await page.locator('#bank-review-next').click();
   assert.equal(await page.locator('[data-bank-panel="transactions"]').isVisible(),true);
   assert.equal(await page.locator('#bank-filter-status').inputValue(),'review');
   assert.equal(await page.locator('#bank-review .bank-transaction').count(),1);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'bank-result-count','Focus follows the review results instead of the hidden shortcut');
   await page.locator('#bank-search').fill('cafe');
   assert.equal(await page.locator('#bank-review .bank-transaction').count(),1,'Accent-free merchant search');
   await page.locator('#bank-search').fill('$10.00');
   assert.equal(await page.locator('#bank-review .bank-transaction').count(),1,'Formatted amount search');
   await page.locator('#bank-search').fill('sin coincidencias');
   assert.equal(await page.locator('#bank-review .bank-transaction').count(),0);
   assert.equal(await page.locator('#bank-empty-clear').isVisible(),true);
   assert.equal(await page.locator('#bank-filter-details').getAttribute('open'),null,'Recovery is available without opening advanced filters');
   await page.evaluate(()=>{bankBusy=true;});
   await page.locator('#bank-empty-clear').click();
   assert.equal(await page.locator('#bank-search').inputValue(),'sin coincidencias','Busy operation keeps the current filters');
   await page.evaluate(()=>{bankBusy=false;});
   await page.locator('#bank-empty-clear').click();
   assert.equal(await page.locator('#bank-search').inputValue(),'');
   assert.equal(await page.locator('#bank-review .bank-transaction').count(),4);
   assert.equal(await page.locator('#bank-empty-clear').isHidden(),true);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'bank-result-count');
   await page.evaluate(()=>{
    window.paginationFixture=bankData;
    const item=bankData.items[0],transaction=item.transactions[0];el('bank-page-size').value='10';
    renderBank({items:[{...item,transactions:Array.from({length:26},(_,i)=>({...transaction,transaction_id:'page-fixture-'+i}))}]});
   });
   await page.locator('#bank-next').click();
   assert.match(await page.locator('#bank-page-label').innerText(),/2 de 3/);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'bank-result-count');
   assert.ok(await page.locator('#bank-result-count').evaluate(e=>e.getBoundingClientRect().top<innerHeight),'Next page returns the result summary to the viewport');
   await page.locator('#bank-prev').click();
   assert.match(await page.locator('#bank-page-label').innerText(),/1 de 3/);
   await page.evaluate(()=>{bankBusy=true;});await page.locator('#bank-next').click();
   assert.match(await page.locator('#bank-page-label').innerText(),/1 de 3/,'Busy operation prevents paging');
   await page.evaluate(()=>{bankBusy=false;renderBank(window.paginationFixture);delete window.paginationFixture;});
   await page.locator('#bank-review-recent').click();
   await page.locator('[data-bank-view="summary"]').click();
   await page.evaluate(()=>{bankBusy=true;el('bank-search').value='keep search';});
   await page.locator('#bank-review-next').click();
   assert.equal(await page.locator('[data-bank-panel="summary"]').isVisible(),true,'Busy banking must not change the review view');
   await page.evaluate(()=>{bankBusy=false;renderBank({items:bankData.items.map(item=>({...item,transactions:[]}))});});
   assert.equal(await page.locator('#bank-review-next').isHidden(),true);
   assert.match(await page.locator('#bank-review-next-note').innerText(),/No hay movimientos recientes.*última consulta/);
   await page.evaluate(()=>{
     bankBusy=false;bankRequest=window.dailyReviewFixture.request;renderBank(window.dailyReviewFixture.data);delete window.dailyReviewFixture;
   });
   assert.equal(await page.evaluate(()=>window.dailyReviewCalls),0,'Shortcut neither syncs banks nor writes financial data');
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
   await page.locator('#mobile-nav a[href="#account-balances"]').click();

   assert.deepEqual(await layout(),{width,scroll:width});
   await page.locator('#mobile-more').click();
   await page.locator('#mobile-record').click();
   await page.locator('#mobile-record-links a[href="#income"]').click();
   await page.waitForFunction(()=>location.hash==='#income');
   await page.locator('#income').waitFor({state:'visible'});
   await page.locator('#account-balances').waitFor({state:'hidden'});
   assert.equal(await page.locator('#mobile-nav [aria-current="page"]').count(),1);
   assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
   // Real controls on an isolated fixture: no hosted database or bank calls.
   await page.evaluate(()=>{
     bankAccess=null;bankData={items:[]};
     writeCloudState=async()=>new Date().toISOString();
     const d=localDay();
     state=validate({...state,bills:[{id:'mobile-rent',name:'Renta de prueba',category:'Vivienda y servicios',account:0,amount:10000,frequency:'weekly',due:d,anchor:Number(d.slice(-2)),lastPaid:null}]});render();
   });
   const paymentBefore=await page.evaluate(()=>JSON.stringify(state));
   await page.locator('#mobile-more').click();
   await page.locator('#mobile-record').click();
   await page.locator('#mobile-record-links a[href="#calendar-title"]').click();
   await page.locator('#bill-calendar').waitFor({state:'visible'});
   assert.equal(await page.locator('#bill-filter').inputValue(),'pending');
   assert.equal(await page.locator('#bill-summary-details').getAttribute('open'),null);
   assert.equal(await page.locator('#bill-metrics').isVisible(),false);
   const calendarBefore=await page.evaluate(()=>JSON.stringify(state));
   assert.equal(await page.locator('#bill-nearby-amount').innerText(),await page.locator('#bill-metric-upcoming').textContent());
   await page.locator('#bill-summary-details>summary').click();
   assert.equal(await page.locator('#bill-metrics').isVisible(),true);
   await page.locator('#bill-summary-details>summary').click();
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),calendarBefore);
   const due=page.locator('#bill-list .bill-due-cell time').first();
   assert.equal(await due.getAttribute('datetime'),await page.evaluate(()=>localDay()));
   assert.doesNotMatch(await due.innerText(),/^\d{4}-\d{2}-\d{2}$/,'Dates read naturally while retaining their machine-readable value');
   const billTable=page.locator('#bill-list .bill-scroll');
   assert.ok(await billTable.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'responsibilities fit mobile viewport');
   assert.equal(await page.locator('.bill-row-detail').count(),1);
   assert.equal(await page.locator('[data-bill-edit="mobile-rent"]').isVisible(),false);
   await page.locator('[data-bill-detail="mobile-rent"] summary').click();
   assert.equal(await page.locator('[data-bill-edit="mobile-rent"]').isVisible(),true);
   assert.match(await page.locator('[data-bill-detail="mobile-rent"] .bill-mobile-meta').innerText(),/Vivienda y servicios/);
   await page.locator('[data-bill-detail="mobile-rent"] summary').click();
   await page.locator('#bill-search').fill('sin coincidencia');
   assert.match(await page.locator('#bill-result-count').innerText(),/0 de 1/);
   await page.locator('#bill-clear-filters').click();
   assert.match(await page.locator('#bill-result-count').innerText(),/1 de 1/);
   await page.locator('#bill-extra-filters summary').click();
   await page.locator('#bill-order').selectOption('amount:desc');
   assert.equal(await page.locator('#bill-list [data-bill-sort="amount"]').locator('..').getAttribute('aria-sort'),'descending');
   await page.locator('#bill-clear-filters').click();
   await page.locator('#bill-extra-filters summary').click();
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),paymentBefore,'calendar controls never write financial data');
   await page.locator('[data-bill-pay="mobile-rent"]').click();
   const payDialog=page.locator('#bill-pay-dialog');await payDialog.waitFor({state:'visible'});
   const payBox=await payDialog.boundingBox();assert.ok(payBox.x>=0&&payBox.x+payBox.width<=width+1);
   assert.equal(await page.locator('#bill-pay-match').inputValue(),'new');
   await page.locator('#bill-pay-cancel').click();
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),paymentBefore);
   await page.locator('[data-bill-pay="mobile-rent"]').click();
   await page.locator('#bill-pay-form button[type="submit"]').click();
   await payDialog.waitFor({state:'hidden'}).catch(async e=>{throw Error(e.message+' · '+await page.locator('#bill-pay-error').textContent());});
   assert.match(await page.locator('#bill-status').innerText(),/Tu saldo bancario sigue siendo el informado por el banco/);
   const paid=await page.evaluate(()=>({expense:state.expenses.at(-1),paid:state.billHistory.at(-1),balance:balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers).posted[0]}));
   assert.equal(paid.balance,40000);assert.equal(paid.expense.billPayment.id,'mobile-rent');assert.equal(paid.paid.amount,10000);
   await page.locator('[data-bill-pay="mobile-rent"]').click();
   await payDialog.waitFor({state:'visible'});
   await page.locator('#bill-pay-amount').fill('40.00');
   assert.match(await page.locator('#bill-pay-preview').innerText(),/60[.,]00.*pendientes/);
   await page.locator('#bill-pay-form button[type="submit"]').click();
   await payDialog.waitFor({state:'hidden'}).catch(async e=>{throw Error(e.message+' · '+await page.locator('#bill-pay-error').textContent());});
   const part=await page.evaluate(()=>({bill:state.bills.find(b=>b.id==='mobile-rent'),history:state.billHistory.at(-1),balance:balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers).posted[0]}));
   assert.equal(part.bill.paidTowardDue,4000);assert.equal(part.bill.amount,10000);assert.ok(part.history.installment);assert.equal(part.balance,36000);
   await page.locator('[data-bill-pay="mobile-rent"]').click();await payDialog.waitFor({state:'visible'});
   assert.equal(await page.locator('#bill-pay-amount').inputValue(),'60.00');
   await page.locator('#bill-pay-form button[type="submit"]').click();await payDialog.waitFor({state:'hidden'}).catch(async e=>{throw Error(e.message+' · '+await page.locator('#bill-pay-error').textContent());});
   const final=await page.evaluate(()=>({bill:state.bills.find(b=>b.id==='mobile-rent'),balance:balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers).posted[0]}));
   assert.equal(final.bill.paidTowardDue,undefined);assert.notEqual(final.bill.due,part.bill.due);assert.equal(final.balance,30000);
   assert.deepEqual(errors,[]);
   console.log('passed',name,width);
   await page.close();
  }
 }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
