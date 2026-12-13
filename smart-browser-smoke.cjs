'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {configureAssets,withTestBase,loadTestPage}=require('./test-assets.cjs');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'./local-tests/node_modules/playwright');
(async()=>{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch({headless:true});
  try{
   for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await configureAssets(page);
    await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
    assert.deepEqual(errors,[],'startup');
    await page.evaluate(()=>{
      let d=extendAccounts(initial(),['Origen de prueba','Reserva de prueba']);
      d.rates=[0,10000];d.opening=[0,100000];
      d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:[{account:1,role:'responsibilities',target:100000,protected:0,priority:10}],overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
      d.subBuckets=[{id:'fixture',name:'Apartado de prueba',account:1,target:20000,reserved:10000,priority:10,bill:null}];
      state=validate(d);cloudUser={id:'smoke-test',email:'fixture@example.invalid'};cloudUnlock();
    });
    await page.locator('#home-summary').waitFor({state:'visible'});
    await page.locator('#learning-tip').waitFor({state:'visible'});
    assert.match(await page.locator('#learning-title').innerText(),/Tu saldo/);
    await page.locator('#learning-close').click();
    assert.equal(await page.locator('#learning-tip').isHidden(),true);
    await page.evaluate(()=>showView());
    assert.equal(await page.locator('#learning-tip').isHidden(),true);
    await page.locator('#learning-help').click();
    await page.locator('#learning-action').click();
    await page.locator('#account-balances').waitFor({state:'visible'});
    assert.match(await page.locator('#learning-title').innerText(),/propósito/);
    await page.locator('#learning-toggle').click();
    assert.equal(await page.locator('#learning-tip').isHidden(),true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(learningKey(cloudUser.id))).enabled),false);
    await page.evaluate(()=>{loadLearningGuide();location.hash='income';showView();});
    assert.equal(await page.locator('#learning-tip').isHidden(),true);
    await page.locator('#learning-help').click();
    assert.match(await page.locator('#learning-title').innerText(),/recibiste/);
    await page.locator('#learning-toggle').click();
    await page.evaluate(()=>{location.hash='spending';showView();});
    assert.match(await page.locator('#learning-title').innerText(),/dinero que salió/);
    await page.locator('#learning-toggle').click();
    await page.evaluate(()=>{location.hash='inicio';showView();});
    assert.equal(await page.locator('#learning-tip').isHidden(),true);
    assert.equal(await page.locator('#getting-started').isVisible(),true);
    await page.locator('#getting-started > summary').click();
    assert.equal(await page.locator('#getting-started ol li').count(),4);
    assert.equal(await page.locator('#getting-started ul li').count(),2);
    assert.equal(await page.locator('#getting-started progress').getAttribute('max'),'4');
    const stepsBefore=Number(await page.locator('#getting-started progress').getAttribute('value'));
    assert.ok(stepsBefore>=2&&stepsBefore<=3);
    await page.evaluate(()=>{window.startFixture=state;state=initial();renderGettingStarted();});
    assert.equal(await page.locator('#getting-started progress').getAttribute('value'),'0');
    await page.evaluate(()=>{state=window.startFixture;delete window.startFixture;renderGettingStarted();});
    assert.equal(Number(await page.locator('#getting-started progress').getAttribute('value')),stepsBefore);
    await page.locator('#getting-started > summary').click();
    await page.locator('#practice-learning > summary').click();
    const beforePractice=await page.evaluate(()=>JSON.stringify(state));
    const storageBeforePractice=await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
    await page.locator('#practice-open').click();
    assert.equal(await page.locator('#practice-modal').evaluate(e=>e.open),true);
    assert.match(await page.locator('#practice-bills-money').innerText(),/150[.,]00/);
    assert.match(await page.locator('#practice-savings-money').innerText(),/37[.,]50/);
    assert.match(await page.locator('#practice-personal-money').innerText(),/62[.,]50/);
    await page.locator('#practice-amount').fill('0.01');
    assert.equal(await page.evaluate(()=>practiceAmounts(1,60,15).reduce((a,b)=>a+b,0)),1);
    assert.equal(await page.evaluate(()=>practiceAmounts(101,33,33).reduce((a,b)=>a+b,0)),101);
    await page.locator('#practice-bills').focus();
    await page.keyboard.press('End');
    assert.equal(await page.locator('#practice-personal-percent').innerText(),'0%');
    await page.locator('#practice-amount').fill('-1');
    assert.equal(await page.locator('#practice-error').isVisible(),true);
    assert.equal(await page.locator('#practice-values').isHidden(),true);
    await page.locator('#practice-reset').click();
    assert.equal(await page.locator('#practice-amount').inputValue(),'250');
    await page.locator('#practice-done').click();
    assert.equal(await page.locator('#practice-modal').evaluate(e=>e.open),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforePractice);
    assert.equal(await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]))),storageBeforePractice);
    await page.locator('#budget-practice-open').click();
    assert.equal(await page.locator('#budget-practice-modal').evaluate(e=>e.open),true);
    assert.match(await page.locator('#budget-practice-balance').innerText(),/150[.,]00/);
    await page.locator('#budget-practice-income').fill('1500');
    assert.equal(await page.locator('#budget-practice-balance-label').innerText(),'Dinero que falta');
    assert.match(await page.locator('#budget-practice-feedback').innerText(),/incluso sin ahorrar/);
    await page.locator('#budget-practice-income').fill('1800');
    assert.match(await page.locator('#budget-practice-feedback').innerText(),/no queda suficiente/);
    await page.locator('#budget-practice-income').fill('1850');
    assert.match(await page.locator('#budget-practice-feedback').innerText(),/todo el ingreso/);
    await page.locator('#budget-practice-income').fill('1000');
    assert.match(await page.locator('#budget-practice-feedback').innerText(),/gastos necesarios superan/);
    await page.locator('#budget-practice-income').fill('-1');
    assert.equal(await page.locator('#budget-practice-error').isVisible(),true);
    assert.equal(await page.locator('#budget-practice-result').isHidden(),true);
    await page.locator('#budget-practice-reset').click();
    assert.equal(await page.locator('#budget-practice-income').inputValue(),'2000');
    await page.locator('#budget-practice-done').click();
    assert.equal(await page.locator('#budget-practice-modal').evaluate(e=>e.open),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforePractice);
    assert.equal(await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]))),storageBeforePractice);
    await page.locator('#savings-practice-open').click();
    assert.equal(await page.locator('#savings-practice-modal').evaluate(e=>e.open),true);
    assert.match(await page.locator('#savings-practice-payment').innerText(),/166[.,]67/);
    await page.locator('#savings-practice-frequency').selectOption('fortnight');
    await page.locator('#savings-practice-periods').fill('10');
    assert.equal(await page.locator('#savings-practice-payment-label').innerText(),'Ahorra cada 14 días');
    assert.match(await page.locator('#savings-practice-payment').innerText(),/100[.,]00/);
    await page.locator('#savings-practice-frequency').selectOption('weekly');
    assert.equal(await page.locator('#savings-practice-payment-label').innerText(),'Ahorra cada semana');
    await page.locator('#savings-practice-saved').fill('1200');
    assert.match(await page.locator('#savings-practice-feedback').innerText(),/Ya alcanzaste/);
    await page.locator('#savings-practice-saved').fill('1300');
    assert.match(await page.locator('#savings-practice-payment').innerText(),/0[.,]00/);
    await page.locator('#savings-practice-saved').fill('1199.99');
    assert.match(await page.locator('#savings-practice-payment').innerText(),/0[.,]01/);
    await page.locator('#savings-practice-periods').fill('0');
    assert.equal(await page.locator('#savings-practice-error').isVisible(),true);
    await page.locator('#savings-practice-periods').fill('2.5');
    assert.equal(await page.locator('#savings-practice-result').isHidden(),true);
    await page.locator('#savings-practice-reset').click();
    await page.locator('#savings-practice-goal').fill('-1');
    assert.equal(await page.locator('#savings-practice-error').isVisible(),true);
    await page.locator('#savings-practice-reset').click();
    assert.equal(await page.locator('#savings-practice-goal').inputValue(),'1200');
    await page.locator('#savings-practice-done').click();
    assert.equal(await page.locator('#savings-practice-modal').evaluate(e=>e.open),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforePractice);
    assert.equal(await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]))),storageBeforePractice);
    await page.locator('#practice-learning > summary').click();
    const density=await page.evaluate(()=>({
      body:parseFloat(getComputedStyle(document.body).fontSize),
      header:document.querySelector('.assessment-header').getBoundingClientRect().height,
      nav:[...document.querySelectorAll('.primary-nav a')].map(a=>a.getBoundingClientRect().height)
    }));
    assert.ok(density.body<=16&&density.body>=14,'Compact readable body font');
    assert.ok(density.header<150,'Compact signed-in header');
    if(width===390){
      assert.equal(await page.locator('.primary-nav').isHidden(),true);
      assert.equal(await page.locator('#mobile-nav').isVisible(),true);
      assert.ok(await page.locator('#mobile-nav').evaluate(e=>getComputedStyle(e).position==='fixed'));
      assert.ok(await page.locator('#mobile-nav :is(a,button)').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height>=44)));
      await page.locator('#mobile-record').click();
      assert.equal(await page.locator('#mobile-menu-sheet').evaluate(e=>e.open),true);
      await page.locator('#mobile-record-links a[href="#income"]').click();
      await page.locator('#income').waitFor({state:'visible'});
      assert.equal(await page.locator('#income').isVisible(),true);
      assert.equal(await page.locator('#spending').isHidden(),true);
      assert.equal(await page.locator('#account-balances').isHidden(),true);
      await page.locator('#mobile-more').click();
      assert.equal(await page.locator('#mobile-more-links details').count(),7);
      assert.equal(await page.locator('#mobile-more-links details[open]').count(),0);
      await page.locator('#mobile-more-links details').filter({hasText:'Crédito y deudas'}).locator('summary').click();
      await page.locator('#mobile-more-links a[href="#smart-debt"]').click();
      await page.locator('#smart-debt').waitFor({state:'visible'});
      assert.equal(await page.locator('#smart-debt').isVisible(),true);
      assert.equal(await page.locator('#smart-business').isHidden(),true);
      await page.locator('#mobile-nav a[href="#inicio"]').click();
      await page.locator('#home-summary').waitFor({state:'visible'});
    }else assert.equal(await page.locator('#mobile-nav').isHidden(),true);

    assert.match(await page.locator('#home-summary').innerText(),/Tu dinero registrado/);
    assert.match(await page.locator('#home-summary').innerText(),/Estimado para gastos personales/);
    assert.match(await page.locator('#home-summary').innerText(),/Dinero que falta reservar/);
    assert.equal(await page.locator('.smart-month').isHidden(),true);
    assert.equal(await page.locator('.home-details').evaluate(e=>e.open),false);
    await page.locator('.home-details > summary').click();
    assert.equal(await page.locator('.smart-month').isVisible(),true);
    assert.match(await page.locator('.smart-month').innerText(),/Ingresos propios del mes/);
    await page.locator('.home-details > summary').click();
    assert.equal(await page.locator('.smart-month').isHidden(),true);
    assert.ok(await page.locator('.smart-next-list li').count()<=3);
    assert.equal(await page.locator('#home-next-title ~ a[href="#calendar-title"]').isVisible(),true);
    await page.evaluate(()=>cloudMessage('Guardado en la nube ✓'));
    assert.equal(await page.locator('#cloud-status-bar').isVisible(),true);
    assert.equal(await page.locator('#cloud-status-bar').evaluate(e=>getComputedStyle(e).position),'fixed');
    await page.locator('#cloud-status-bar').waitFor({state:'hidden',timeout:6000});
    await page.evaluate(()=>cloudMessage('Pendiente de sincronización…'));
    assert.equal(await page.locator('#cloud-status-bar').isVisible(),true);
    await page.evaluate(()=>cloudMessage('Error de sincronización',true,'Fixture'));
    assert.equal(await page.locator('#cloud-sync-link').isVisible(),true);
    await page.evaluate(()=>cloudMessage('Sin cambios pendientes'));
    assert.equal(await page.locator('#cloud-status-bar').isHidden(),true);
    await page.evaluate(()=>{location.hash='account-balances';showView();});
    assert.equal(await page.locator('#add-bucket-panel').evaluate(e=>e.open),false);
    assert.equal(await page.locator('#bucket-advanced').evaluate(e=>e.open),false);
    assert.equal(await page.locator('#reset-balances').isHidden(),true);
    assert.equal(await page.locator('#bucket-overview').isVisible(),true);
    assert.ok(await page.evaluate(()=>el('bucket-overview').getBoundingClientRect().top<el('bucket-distribution').getBoundingClientRect().top));
    assert.match(await page.locator('#bucket-overview').innerText(),/Reparto: 100/);
    await page.locator('[data-manage-bucket]').first().click();
    assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.open),true);
    await page.keyboard.press('Escape');
    await page.locator('#bucket-advanced > summary').click();
    assert.equal(await page.locator('#reset-balances').isVisible(),true);
    await page.locator('#bucket-advanced > summary').click();
    if(width===390){
      assert.ok(await page.locator('.bucket-card').first().evaluate(e=>e.getBoundingClientRect().height<=125),'Compact mobile bucket card');
      assert.ok(await page.locator('[data-manage-bucket]').first().evaluate(e=>e.getBoundingClientRect().height>=44),'Accessible manage target');
    }

    await page.locator('#add-bucket-panel summary').click();
    assert.equal(await page.locator('#bank-account-name').isVisible(),true);
    await page.locator('#add-bucket-panel summary').click();
    await page.evaluate(()=>{location.hash='income';showView();});
    assert.ok(await page.locator('#day').evaluate(e=>e.getBoundingClientRect().right<=e.parentElement.getBoundingClientRect().right+1));
    await page.evaluate(()=>{location.hash='inicio';showView();});

    // Inspect every applicable grouped navigation route at both screen widths.
    const routes=await page.locator('#mobile-more-links a').evaluateAll(as=>as.filter(a=>!a.hidden&&!a.closest('details').hidden).map(a=>a.hash.slice(1)));
    assert.ok(routes.includes('bank-connections'));
    for(const id of routes){
      await page.evaluate(id=>{location.hash=id;showView({});},id);
      await page.locator('#'+id).waitFor({state:'visible'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Route horizontal overflow: '+id);
      assert.equal(await page.locator('main > .workspace-group:visible').count(),1,'One visible workspace: '+id);
    }
    await page.evaluate(()=>{location.hash='inicio';showView();});

    await page.evaluate(()=>{
      const original=state;window.historyFixture=original;
      state={...state,expenses:Array.from({length:63},(_,i)=>({day:localDay(),amount:100+i,account:0,note:'Gasto ficticio '+i,category:'Otros'}))};
      location.hash='daily-section';showView();renderExpenses();
    });
    assert.equal(await page.locator('#expenses form[data-expense-index]').count(),10);
    assert.match(await page.locator('#expenses-count').innerText(),/1–10 de 63/);
    await page.locator('#expenses-next').click();
    assert.match(await page.locator('#expenses-count').innerText(),/11–20 de 63/);
    assert.equal(await page.locator('#expenses form').first().getAttribute('data-expense-index'),'52');
    await page.locator('#expenses-size').selectOption('25');
    assert.equal(await page.locator('#expenses form[data-expense-index]').count(),25);
    assert.equal(await page.evaluate(()=>state.expenses.length),63);
    await page.evaluate(()=>{state=window.historyFixture;delete window.historyFixture;resetFinancialPages();renderExpenses();location.hash='inicio';showView();});

    await page.evaluate(()=>{location.hash='preferences-title';showView();});
    assert.equal(await page.locator('#smart-setup-section').isVisible(),true);
    await page.locator('#settings-subnav a[href="#install-app"]').click();
    await page.locator('#install-app').waitFor({state:'visible'});
    await page.evaluate(()=>{el('install-app').open=true;});
    assert.equal(await page.locator('#install-instructions').isVisible(),true);
    assert.equal(await page.locator('#install-browser-prompt').isHidden(),true);
    await page.evaluate(()=>{Object.defineProperty(navigator,'standalone',{configurable:true,value:true});refreshInstallMode();});
    assert.equal(await page.locator('#install-instructions').isHidden(),true);
    assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('app-standalone')),true);
    assert.match(await page.locator('#install-mode-status').innerText(),/modo independiente/);
    await page.evaluate(()=>{delete navigator.standalone;refreshInstallMode();});
    assert.equal(await page.locator('#install-instructions').isVisible(),true);
    assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('app-standalone')),false);
    assert.equal(await page.locator('#goal-plan-section').isHidden(),true);
    await page.locator('#settings-subnav a[href="#goal-plan-section"]').click();
    await page.locator('#goal-plan-section').waitFor({state:'visible'});
    assert.equal(await page.locator('#smart-setup-section').isHidden(),true);
    await page.evaluate(()=>{location.hash='tracking-title';showView();});
    assert.equal(await page.locator('#history-section').isVisible(),true);
    assert.equal(await page.locator('#financial-analysis').isHidden(),true);
    await page.locator('#report-subnav a[href="#report-section"]').click();
    await page.locator('#report-section').waitFor({state:'visible'});
    assert.equal(await page.locator('#history-section').isHidden(),true);
    await page.evaluate(()=>{location.hash='operations-title';showView();});
    assert.equal(await page.locator('#account-balances').isVisible(),true);
    assert.equal(await page.locator('#income').isHidden(),true);
    await page.locator('#accounts-subnav a[href="#income"]').click();
    await page.locator('#income').waitFor({state:'visible'});
    assert.equal(await page.locator('#account-balances').isHidden(),true);
    await page.evaluate(()=>{location.hash='inicio';showView();});

    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'document horizontal overflow');
    assert.equal(await page.locator('#bank-connect').isDisabled(),true);
    assert.equal(await page.locator('#bank-refresh').isDisabled(),true);
    assert.equal(await page.locator('#income-business-options').evaluate(e=>e.hidden),false,'Independent profile retains business classification');
    assert.equal(await page.locator('#income-business-options').evaluate(e=>e.open),false);
    assert.equal(await page.locator('#expense-business-options').evaluate(e=>e.open),false);
    await page.evaluate(()=>{const snapshot=state;state={...state,smartFinance:{...state.smartFinance,profiles:['employee']}};refreshOptionalTools();window.optionalFixture=snapshot;});
    assert.equal(await page.locator('#mobile-more-links a[href="#smart-business"]').evaluate(e=>e.hidden),true);
    assert.equal(await page.locator('#income-business-options').evaluate(e=>e.hidden),true);
    await page.evaluate(()=>{state=window.optionalFixture;delete window.optionalFixture;refreshOptionalTools();});
    assert.equal(await page.locator('#mobile-more-links a[href="#smart-business"]').evaluate(e=>e.hidden),false);
    assert.equal(await page.locator('#home-alerts').evaluate(e=>e.open),false);
    assert.equal(await page.locator('.home-details').evaluate(e=>e.open),false);
    if(width===1280){
      await page.locator('#desktop-more').click();
      assert.equal(await page.locator('#mobile-more-links details').count(),7);
      await page.locator('#mobile-sheet-close').click();
    }
    await page.evaluate(()=>{location.hash='banking-title';showView();setBankView('summary');});
    assert.equal(await page.locator('#bank-connect').isVisible(),true);
    assert.equal(await page.locator('#bank-refresh').isVisible(),true);
    assert.equal(await page.locator('[data-bank-panel=accounts]').isHidden(),true);
    await page.locator('#bank-manage-link').click();
    await page.locator('#bank-accounts-panel').waitFor({state:'visible'});
    assert.equal(await page.locator('#bank-connect').isVisible(),true);
    await page.evaluate(()=>{location.hash='inicio';showView();});
    await page.evaluate(()=>{
      bankAccess={epoch:cloudEpoch,user:cloudUser.id,connect:false};updateBankAccess();
    });
    assert.equal(await page.locator('#bank-refresh').isDisabled(),false,'Authorized read-only pilot');
    assert.equal(await page.locator('#bank-connect').isDisabled(),true,'Read-only pilot cannot connect');
    await page.evaluate(()=>{bankAccess.connect=true;updateBankAccess();});
    assert.equal(await page.locator('#bank-connect').isDisabled(),false,'Explicit server connect capability');
    await page.evaluate(()=>{bankAccess.user='different-user';updateBankAccess();});
    assert.equal(await page.locator('#bank-connect').isDisabled(),true,'Capability cannot cross users');
    assert.equal(await page.locator('#bank-refresh').isDisabled(),true);
    await page.evaluate(()=>{bankAccess=null;updateBankAccess();});

    await page.evaluate(()=>renderBank({items:[{id:'fixture',status:'connected',institution_name:'Banco ficticio',accounts:[{account_id:'a',name:'Cuenta ficticia',bucket:0,bucketName:'Origen de prueba',balances:{current:100,available:90,iso_currency_code:'USD'}}],transactions:[{transaction_id:'t',account_id:'a',name:'Movimiento ficticio',date:localDay(),amount:10,iso_currency_code:'USD',pending:false}]}]}));
    assert.match(await page.locator('#bank-connected-summary').textContent(),/Banco ficticio/);
    assert.match(await page.locator('#bank-connected-summary').textContent(),/1 cuentas · 1 movimientos/);
    assert.deepEqual(await page.locator('#bank-review select[name=kind] option').evaluateAll(options=>options.map(o=>o.value)),['','draft','draft-business','draft-ivu','draft-shared','draft-transfer','existing','ignore']);
    await page.evaluate(()=>{
      location.hash='banking-title';showView();setBankView('transactions');
      const item=bankData.items[0];renderBank({items:[{...item,transactions:Array.from({length:415},(_,i)=>({...item.transactions[0],transaction_id:'t'+i,name:i===414?'Unique fixture':'Fixture '+i}))}]});
    });
    assert.equal(await page.locator('#bank-review .bank-transaction').count(),10);
    assert.match(await page.locator('#bank-result-count').innerText(),/1–10 de 415/);
    await page.locator('#bank-next').click();
    assert.match(await page.locator('#bank-result-count').innerText(),/11–20 de 415/);
    await page.locator('#bank-search').fill('Unique fixture');
    assert.equal(await page.locator('#bank-review .bank-transaction').count(),1);
    await page.locator('#bank-search').fill('');
    await page.locator('#bank-page-size').selectOption('25');
    assert.equal(await page.locator('#bank-review .bank-transaction').count(),25);
    await page.locator('#bank-page-size').selectOption('10');
    await page.locator('.bank-tabs [data-bank-view=summary]').click();
    assert.equal(await page.locator('[data-bank-panel=transactions]').isHidden(),true);
    assert.equal(await page.locator('[data-bank-panel=summary]').isVisible(),true);
    await page.evaluate(()=>{const item=bankData.items[0];renderBank({items:[{...item,transactions:[{...item.transactions[0],transaction_id:'t'}]}]});setBankView('transactions');});
    page.on('dialog',d=>d.accept());
    await page.evaluate(()=>{location.hash='banking-title';showView();setBankView('transactions');el('bank-filter-details').open=true;});
    await page.evaluate(()=>{
      const form=el('bank-review').querySelector('form');
      form.elements.kind.value='draft';
      form.requestSubmit();
    });
    await page.waitForFunction(()=>bankDraftTicket!==null&&!bankBusy);
    assert.equal(await page.locator('#expense-amount').inputValue(),'10.00');
    assert.equal(await page.locator('#expense-account').inputValue(),'0');
    assert.equal(await page.locator('#bank-draft-link').isDisabled(),true);
    assert.equal(await page.evaluate(()=>state.expenses.length),0,'Draft must not post an expense');
    await page.evaluate(()=>{
      state=validate({...state,expenses:[{day:localDay(),amount:1000,account:0,note:'Fixture'}]});
      cloudPending=state;refreshBankDraft();
    });
    assert.equal(await page.locator('#bank-draft-link').isDisabled(),true,'Pending cloud write');
    await page.evaluate(()=>{cloudPending=null;refreshBankDraft();});
    assert.equal(await page.locator('#bank-draft-link').isDisabled(),false,'Unique confirmed match');
    await page.evaluate(()=>{bankDraftTicket=null;refreshBankDraft();el('expense').reset();});
    assert.equal(await page.locator('#bank-draft-status').isHidden(),true);
    for(const [anchor,button,modal,close] of [['smart-subbuckets','sub-open','sub-modal','sub-cancel'],['smart-recovery','recovery-open','recovery-modal','recovery-cancel'],['smart-debt','debt-open','debt-modal','debt-cancel'],['smart-payroll','payroll-open','payroll-modal','payroll-cancel'],['smart-business','business-open','business-modal','business-cancel'],['smart-setup-section','smart-open','smart-modal','smart-cancel']]){
     await page.evaluate(id=>{location.hash=id;showView();},anchor);
     await page.locator('#'+button).click();
     assert.equal(await page.locator('#'+modal).evaluate(e=>e.open),true,modal);
     if(modal==='smart-modal'){
      const layout=await page.locator('#smart-profiles label').first().evaluate(label=>{
       const input=label.querySelector('input').getBoundingClientRect(),text=label.querySelector('span').getBoundingClientRect();
       return input.right<=text.left+1&&input.top<text.bottom&&text.top<input.bottom;
      });
      assert.ok(layout,'Profile checkbox and label share a row');
      assert.ok(await page.locator('#smart-modal').evaluate(e=>e.scrollWidth<=e.clientWidth+2),'Smart Setup horizontal overflow');
      assert.equal(await page.locator('#smart-modal > .bucket-modal-header').evaluate(e=>getComputedStyle(e).position),'sticky');
      const saved=await page.evaluate(()=>JSON.stringify(state));
      await page.locator('#smart-jurisdiction').fill('Fixture editing only');
      for(const key of ['accounts','tax','simulation','profile']){
       await page.locator('#smart-sections button[data-smart-section="'+key+'"]').click();
       assert.equal(await page.locator('#smart-section-'+key).isVisible(),true);
       assert.equal(await page.locator('#smart-modal [data-smart-panel]:visible').count(),1);
       assert.equal(await page.locator('#smart-modal button[form=smart-form]').isVisible(),true);
      }
      assert.equal(await page.locator('#smart-jurisdiction').inputValue(),'Fixture editing only');
      assert.equal(await page.evaluate(()=>JSON.stringify(state)),saved,'Switching sections cannot save or alter data');
      await page.locator('#smart-horizon').fill('0');
      await page.locator('#smart-sections button[data-smart-section="tax"]').click();
      await page.locator('#smart-modal button[form=smart-form]').click();
      assert.equal(await page.locator('#smart-section-profile').isVisible(),true,'Invalid field reveals its section');
      assert.equal(await page.evaluate(()=>JSON.stringify(state)),saved,'Invalid save must not change data');

     }
     await page.locator('#'+close).click();
     assert.equal(await page.locator('#'+modal).evaluate(e=>e.open),false,modal);
    }
    await page.evaluate(()=>{location.hash='banking-title';showView();setBankView('transactions');el('bank-filter-details').open=true;});
    assert.ok(await page.locator('.bank-filters').evaluate(e=>[...e.querySelectorAll('input,select')].every(c=>{const b=c.getBoundingClientRect(),p=c.parentElement.getBoundingClientRect();return b.left>=p.left-2&&b.right<=p.right+2;})),'Bank filter controls fit their labels');
    await page.evaluate(()=>{state=initial();cloudUser=null;cloudLock();renderSettings();renderOpening();render();});
    assert.equal(await page.locator('#home-summary').innerText(),'');
    assert.equal(await page.locator('#sub-summary').innerText(),'');
    assert.equal(await page.locator('#bank-items').innerText(),'');
    assert.equal(await page.locator('#bank-connected-summary').textContent(),'');
    assert.equal(await page.locator('#bank-review').innerText(),'');
    assert.deepEqual(errors,[],name+' '+width+' browser errors');
    await page.close();
    console.log(name+' '+width+' smoke passed');
   }
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
