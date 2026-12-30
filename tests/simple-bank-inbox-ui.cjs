'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 try{
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(()=>{
    const d=extendAccounts(initial(),['Ingresos ejemplo','Pagos ejemplo','Personal ejemplo','Otra cuenta ejemplo']),day=localDay();
    d.rates=[5000,2500,2500,0];d.opening=[100000,50000,50000,0];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','personal','other'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.bills=[{id:'example-bill',name:'Renta ejemplo',amount:1000,account:1,due:day,frequency:'once',anchor:Number(day.slice(8)),lastPaid:null}];
    state=validate(d);cloudUser={id:'simple-inbox-fixture',email:'fixture@example.invalid'};cloudUnlock();
    bankAccess={epoch:cloudEpoch,user:cloudUser.id,review:true,quick:true,calendarAtomic:true,transferAtomic:true};
    const stamp=new Date(Date.now()-60000).toISOString(),old=new Date(Date.now()-2*86400000).toISOString();
    const a=(i)=>({bucket:i,bucketName:d.accounts[i],account_id:'acct'+i,type:'depository',balances:{current:500,available:500,iso_currency_code:'USD'}});
    const tx=(transaction_id,account,amount,name,extra={})=>({transaction_id,account_id:'acct'+account,amount,name,date:day,iso_currency_code:'USD',pending:false,...extra});
    const item={id:'fixture',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[a(0),a(1),a(2)],transactions:[
     tx('ath',0,-50,'ATH MOVIL BUSINESS'),tx('gloss',0,-65,'GlossGenius'),
     tx('bill',1,10,'Renta ejemplo'),tx('transfer-out',0,75,'Transferencia',{personal_finance_category:{primary:'TRANSFER_OUT'}}),tx('transfer-in',2,-75,'Transferencia',{personal_finance_category:{primary:'TRANSFER_IN'}}),
     tx('ambiguous',0,-40,'ATM/POS'),tx('unknown',2,15,'Compra desconocida'),tx('pending',2,6,'Pendiente',{pending:true}),tx('old',2,9,'Anterior',{date:shiftBillDay(day,-8)}),tx('recorded',2,2,'Ya anotado',{recorded:true})
    ]};
    const stale={id:'stale',status:'connected',balance_synced_at:old,transactions_synced_at:old,accounts:[a(3)],transactions:[tx('stale',3,-75.37,'GlossGenius')]};
    window.fixtureCalls=0;bankRequest=async()=>{window.fixtureCalls++;throw Error('test must not send a bank request');};
    renderBank({items:[item,stale]});history.replaceState(null,'','#inicio');showView();
   });
   const before=await page.evaluate(()=>JSON.stringify([state,bankData]));
   assert.match(await page.locator('.home-bank-compact').innerText(),/8 movimientos pendientes/);
   await page.locator('.home-bank-compact a').click();
   await page.waitForFunction(()=>document.querySelector('[data-inbox-group="suggestions"] summary')?.textContent.includes('(2)'));
   const questions=page.locator('[data-inbox-group="questions"]'),matches=page.locator('[data-inbox-group="matches"]'),suggestions=page.locator('[data-inbox-group="suggestions"]');
   assert.match(await questions.locator('summary').first().innerText(),/\(3\)/);
   assert.match(await matches.locator('summary').first().innerText(),/\(3\)/);
   assert.equal(await questions.getAttribute('open'),'');
   assert.equal(await matches.getAttribute('open'),null);
   assert.equal(await suggestions.getAttribute('open'),null);
   assert.equal(await questions.locator('.bank-transaction').count(),3,'unknown, ambiguous, and stale remain visible');
   const unknown=questions.locator('.bank-transaction').filter({has:page.locator('.bank-quick-row[data-tx="unknown"]')});
   await unknown.locator(':scope > summary').click();
   const types=unknown.locator('.bank-classification-grid');
   assert.equal(await types.count(),1,'one simple classification group');
   assert.deepEqual((await types.locator('button').allTextContents()).sort(),['Gasto personal','Pago de factura','Transferencia'].sort());
   assert.equal(await unknown.locator('.bank-quick-kind').isHidden(),true,'no technical dropdown');
   assert.equal(await unknown.locator('.bank-quick-actions').isHidden(),true);
   assert.equal(await unknown.locator('.bank-extra-actions').getAttribute('open'),null,'advanced options remain collapsed');
   const expense=types.locator('[data-bank-quick-type="expense"]');
   await expense.click();assert.equal(await expense.getAttribute('aria-pressed'),'true');
   assert.equal(await unknown.locator('.bank-quick-category').isVisible(),true);
   assert.equal(await unknown.locator('.bank-quick-single').isEnabled(),true);
   assert.match(await page.locator('#bank-quick-count').innerText(),/1 movimiento seleccionado/);
   await expense.click();assert.equal(await expense.getAttribute('aria-pressed'),'false');
   assert.equal(await unknown.locator('.bank-quick-actions').isHidden(),true);
   await expense.click();await types.locator('[data-bank-identify="transfer"]').click();
   assert.equal(await expense.getAttribute('aria-pressed'),'false','changing classification clears only the previous choice');
   await page.locator('#bank-identify-dialog').waitFor({state:'visible'});
   await page.locator('#bank-identify-dialog [data-simple-close]').click();
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'choosing or cancelling a type never writes');
   await unknown.locator(':scope > summary').click();
   assert.equal(await questions.locator('.bank-quick-row[data-tx="ambiguous"]').count(),0);
   assert.equal(await questions.locator('.bank-quick-row[data-tx="stale"]').count(),1,'stale is still individually reviewable');
   assert.match(await questions.locator('.bank-transaction').filter({has:page.locator('.bank-quick-row[data-tx="stale"]')}).locator('.bank-row-intent').innerText(),/Movimientos por actualizar/);
   assert.equal(await matches.locator('[data-bank-transfer]').count(),2);
   assert.equal(await matches.locator('[data-bank-calendar]').count(),1);
   await matches.locator('summary').first().click();
   const transfer=matches.locator('[data-bank-transfer="transfer-out"]');
   await matches.locator('.bank-transaction').filter({has:page.locator('[data-bank-transfer="transfer-out"]')}).locator(':scope > summary').click();
   page.once('dialog',d=>{assert.match(d.message(),/misma transferencia de dinero propio/);return d.dismiss();});
   await transfer.click();
   await page.waitForFunction(()=>!bankBusy&&el('bank-message').textContent.includes('cancelada'));
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'cancelling a matched transfer never writes');
   await matches.locator('summary').first().click();
   assert.equal(await page.locator('#bank-simple-batch').innerText(),'Revisar 2 sugerencias juntas');
   assert.equal(await page.locator('#bank-quick-business').isHidden(),true);
   assert.equal(await page.locator('#bank-quick-suggested').isHidden(),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'triage is read-only');
   page.once('dialog',d=>{assert.match(d.message(),/2 movimientos/);assert.match(d.message(),/115\.00/);assert.doesNotMatch(d.message(),/75\.37/);return d.dismiss();});
   await page.locator('#bank-simple-batch').click();
   await page.waitForFunction(()=>!bankBusy&&el('bank-message').textContent.includes('cancelado'));
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'cancel never changes records');
   assert.match(await page.locator('#bank-quick-count').innerText(),/2 movimientos seleccionados/);
   await page.locator('#bank-quick-clear').click();
   await page.locator('#bank-assistance-settings summary').click();
   await page.locator('#bank-quick-learning').uncheck();
   assert.equal(await page.locator('#bank-simple-batch').isHidden(),true);
   assert.equal(await suggestions.isHidden(),true);
   assert.match(await questions.locator('summary').first().innerText(),/\(5\)/);
   await page.locator('#bank-quick-learning').check();
   await page.locator('#bank-review-history').click();
   assert.equal(await page.locator('.bank-inbox-group').count(),0,'history retains existing full view');
   await page.locator('#bank-review-recent').click();
   await page.waitForFunction(()=>document.querySelector('[data-inbox-group="suggestions"] summary')?.textContent.includes('(2)'));
   await page.evaluate(()=>{bankAccess={...bankAccess,user:'another-user'};renderBank(bankData);});
   assert.equal(await page.locator('#bank-simple-batch').isHidden(),true);
   assert.equal(await page.locator('.bank-inbox-group').count(),0,'no grouping or quick review without current permission');
   assert.equal(await page.evaluate(()=>window.fixtureCalls),0);
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS: '+width+'px recent inbox, safe classification, matches, uncertainty, cancellation and access isolation');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
