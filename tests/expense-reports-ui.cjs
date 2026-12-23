'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch({headless:true});
  try{
   for(const width of [320,390,430,1280]){
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
    await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
    await page.evaluate(()=>{
     const d=extendAccounts(initial(),['Cuenta ficticia','Reserva ficticia']),day=localDay();
     d.rates=[7000,3000];d.opening=[50000,20000];
     d.entries=[{day,amount:10000,source:0,rates:[7000,3000],parts:[7000,3000],done:[false,false]}];
     d.expenses=[{day,amount:2500,account:0,note:'Café <prueba>',category:'Otros'}];
     d.manualTransfers=[{day,amount:500,source:0,destination:1,note:'Transferencia anterior ficticia'}];
     d.budgetSchema=1;d.budgets=[{id:'budget-fixture',name:'Comida ficticia',account:0,amount:50000,frequency:'monthly',start:day.slice(0,7)+'-01'}];
     state=validate(d);cloudUser={id:'expense-report-fixture',email:'fixture@example.invalid'};cloudUnlock();
     window.downloads=[];downloadFile=(contents,type,filename)=>window.downloads.push({contents,type,filename});
     writeCloudState=async()=>new Date().toISOString();
    });
    await page.locator('#learning-help').click();await page.locator('#learning-toggle').click();
    const before=await page.evaluate(()=>JSON.stringify(state));
    const balancesBefore=await page.evaluate(()=>balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers));
    assert.equal(await page.locator('#accounts-subnav a[href="#moves"], #mobile-record-links a[href="#transfers"], #mobile-record-links a[href="#manual-transfer"]').count(),0);
    for(const route of ['moves','transfers','manual-transfer']){
     await page.evaluate(route=>{history.replaceState(null,'','#'+route);showView();},route);
     assert.equal(await page.evaluate(()=>location.hash),'#history-section');
     assert.equal(await page.locator('#moves').isVisible(),false);
    }
    assert.equal(await page.locator('#history button[data-entry-index]').count(),0);
    assert.match(await page.locator('#manual-history').innerText(),/Transferencia anterior ficticia/);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
    assert.deepEqual(await page.evaluate(()=>balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers)),balancesBefore);
    await page.evaluate(()=>el('manual-transfer').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Retired manual submit handler cannot create a transfer');
    await page.evaluate(()=>{history.replaceState(null,'','#spending');showView();});
    assert.equal(await page.locator('#expense-options').getAttribute('open'),null);
    await page.locator('#expense-amount').fill('15');await page.locator('#expense-account').selectOption('0');await page.locator('#expense-note').fill('Almuerzo ficticio <seguro>');
    assert.match(await page.locator('#expense-preview').innerText(),/15\.00/);
    assert.match(await page.locator('#expense-preview').innerText(),/Almuerzo ficticio <seguro>/);
    assert.equal(await page.locator('#expense-preview seguro').count(),0);
    await page.locator('#expense-options>summary').click();
    await page.locator('#expense-budget').selectOption('budget-fixture');
    assert.match(await page.locator('#expense-preview').innerText(),/Comida ficticia/);
    await page.locator('#expense-day').fill('');await page.locator('#expense-options>summary').click();
    assert.equal(await page.evaluate(()=>el('expense').reportValidity()),false);
    assert.equal(await page.locator('#expense-options').getAttribute('open'),'');
    await page.locator('#expense-day').fill(await page.evaluate(()=>localDay()));
    await page.locator('#expense-budget').selectOption('budget-fixture');
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Typing and previewing never saves a financial record');
    await page.evaluate(()=>{history.replaceState(null,'','#tracking-title');showView();});
    assert.equal(await page.locator('#reports-home').isVisible(),true);
    assert.match(await page.locator('#reports-home-result').innerText(),/100\.00/);
    assert.match(await page.locator('#reports-home-result').innerText(),/25\.00/);
    assert.match(await page.locator('#reports-home-result').innerText(),/75\.00/);
    await page.locator('#reports-home a[href="#report-section"]').click();
    assert.equal(await page.locator('#download-report').isDisabled(),true);
    await page.locator('#report-preview-open').click();
    assert.equal(await page.locator('#download-report').isEnabled(),true);
    assert.equal(await page.evaluate(()=>window.downloads.length),0,'Preview does not download or share');
    await page.locator('#download-report').click();
    assert.match(await page.evaluate(()=>window.downloads[0].filename),/^Mara-Money-resumen-/);
    await page.locator('#report-kind').selectOption('detail');
    assert.equal(await page.locator('#download-report').isDisabled(),true);
    await page.locator('#report-detail-options>summary').click();await page.locator('#report-type').selectOption('Gasto');
    await page.locator('#report-preview-open').click();assert.match(await page.locator('#report-preview').innerText(),/1 movimientos/);
    assert.match(await page.locator('#report-preview').innerText(),/Café <prueba>/);
    await page.locator('#download-report').click();
    assert.match(await page.evaluate(()=>window.downloads[1].contents),/25\.00/);
    await page.locator('#report-type').selectOption('Pago IVU');await page.locator('#report-preview-open').click();
    assert.match(await page.locator('#report-preview').innerText(),/No hay movimientos/);assert.equal(await page.locator('#download-report').isDisabled(),true);
    await page.locator('#report-type').selectOption('Gasto');await page.locator('#report-preview-open').click();
    await page.evaluate(()=>{state={...state};});await page.locator('#download-report').click();
    assert.equal(await page.evaluate(()=>window.downloads.length),2,'A changed data revision invalidates the reviewed snapshot');
    assert.match(await page.locator('#report-preview').innerText(),/Los datos o filtros cambiaron/);
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Browsing reports and exporting preserves every financial record');
    await page.evaluate(()=>{history.replaceState(null,'','#spending');showView();});
    await page.locator('#save-expense').click();
    await page.waitForFunction(()=>state.expenses.length===2);
    const saved=await page.evaluate(()=>state.expenses.at(-1));assert.equal(saved.amount,1500);assert.equal(saved.budgetId,'budget-fixture');
    assert.deepEqual(await page.evaluate(()=>state.manualTransfers),JSON.parse(before).manualTransfers);
    assert.deepEqual(await page.evaluate(()=>state.entries),JSON.parse(before).entries);
    assert.equal(await page.locator('#expense-preview').isVisible(),false);
    await page.evaluate(()=>cloudLock());assert.equal(await page.locator('#reports-home-result').textContent(),'');assert.equal(await page.locator('#report-preview').textContent(),'');
    assert.deepEqual(errors,[]);await page.close();console.log(name+' '+width+' expense and report checks passed');
   }
  }finally{await browser.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
