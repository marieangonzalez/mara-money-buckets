const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {configureAssets,withTestBase,loadTestPage}=require('./test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || './local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 const out=process.env.VISUAL_OUTPUT || path.join(__dirname,'visual-output');fs.mkdirSync(out,{recursive:true});
 let checks=0;const errors=[];
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(2026,11,9,12));
  await configureAssets(page,{fonts:true});
  await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
  assert.equal(await page.locator('.skip-link').getAttribute('href'),'#cloud-title');checks++;
  assert.equal(await page.locator('#feedback-section, .assessment-tip').count(),0);checks++;
  assert.doesNotMatch(await page.locator('main, footer').allTextContents().then(parts=>parts.join(' ')),/proyecto académico|cómo funciona el sistema de buckets|consejo financiero/i);checks++;
  await page.locator('.assessment-card a[href="#income"]').click();
  assert.equal(await page.evaluate(()=>location.hash),'#cloud-title');checks++;
  assert.equal(await page.locator('#cloud-title').evaluate(e=>document.activeElement===e),true);checks++;
  await page.evaluate(()=>{
   let data=addBucket(addBucket(addBucket(initial(),'Cuenta principal de ejemplo'),'Ahorros para emergencias'),'Gastos del hogar');
   data.rates=[5000,3000,2000];data.opening=[185050,65000,32025];
   data.entries=[{day:localDay(),amount:100000,source:0,rates:[5000,3000,2000],parts:[50000,30000,20000],done:[false,true,false]}];
   data.expenses=[{day:localDay(),account:2,amount:2350,note:'Compra de supermercado de ejemplo',category:'Comida y supermercado'}];
   const today=localDay();
   const bill=(id,name,category,days,frequency='once')=>{
    const due=shiftBillDay(today,days);
    return {id,name,category,amount:1250,account:2,frequency,due,anchor:Number(due.slice(-2)),lastPaid:null};
   };
   const paid=bill('paid','Inscripción de ejemplo','Estudios',0);
   const earlier=bill('earlier','Revisión de ejemplo','Hogar',-40);
   const lastYear=String(Number(today.slice(0,4))-1)+today.slice(4,7)+'-01';
   const previousYear={...earlier,id:'lastYear',name:'Pago de otro año',due:lastYear};
   data.bills=[
    {...bill('overdue','Factura vencida de ejemplo','Servicios',-2),account:0,amount:2100},
    {...bill('soon','Internet de ejemplo','Servicios',3,'monthly'),amount:1025},
    {...bill('later','Pago futuro de ejemplo','Hogar',18),account:null,amount:1575},
    payBill(paid,today)
   ];
   data.billHistory=[billPaymentRecord(paid,today),billPaymentRecord(earlier,earlier.due),billPaymentRecord(previousYear,lastYear)];
   state=validate(data);ready=true;cloudUser={id:'visual-test',email:'ejemplo@example.invalid'};cloudUnlock();
  });
  await page.evaluate(()=>document.fonts.ready);
  for(const [heading,font] of [['h1','DynaPuff'],['p','Quicksand']]){
   assert.equal(await page.locator('header '+heading).evaluate((e,family)=>{
    return getComputedStyle(e).fontFamily.includes(family)
      && [...document.fonts].some(face=>face.family===family && face.status==='loaded');
   },font),true,font+' se carga y se aplica');checks++;
  }
  assert.equal(await page.locator('#inicio img').evaluateAll(async images=>{await Promise.all(images.map(image=>{image.loading='eager';return image.decode().catch(()=>{});}));return images.length===5 && images.every(image=>image.naturalWidth>0);}),true,'all reference illustrations load');checks++;
  assert.equal(await page.locator('.skip-link').getAttribute('href'),'#inicio');checks++;
  for(const [label,target] of [['Ver mis buckets','account-balances'],['Registrar ingreso','income'],['Registrar gasto','spending'],['Planear metas','goal-plan-section']]){
   await page.locator('.primary-nav a[href="#inicio"]').click();
   await page.getByRole('link',{name:label,exact:true}).click();
   await page.locator('#'+target).waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>location.hash),'#'+target);checks++;
  }
  await page.locator('.primary-nav a[href="#inicio"]').click();
  await page.locator('.bucket-start-button').click();
  await page.waitForFunction(()=>document.activeElement?.id==='bank-account-name');
  assert.equal(await page.locator('#bank-account-name').evaluate(e=>e.tabIndex),0);checks++;
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   await page.locator('.primary-nav a[href="#inicio"]').click();
   await page.locator('.hero-image').waitFor({state:'visible'});
   assert.equal(await page.locator('.hero-image').isVisible(),true,'reference wallet illustration '+width);checks++;
   assert.equal(await page.locator('.hero-image').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth;}),true,'wallet illustration bounds '+width);checks++;
   await page.locator('header').screenshot({path:path.join(out,width+'-header.png')});
   for(const [view,hash] of [['inicio','inicio'],['cuentas','operations-title'],['calendario','calendar-title'],['reportes','tracking-title'],['configuracion','preferences-title']]){
    await page.locator('.primary-nav a[href="#'+hash+'"]').click();
    await page.waitForFunction(id=>document.activeElement?.id===id,hash);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width+' '+view);checks++;
    assert.equal(await page.locator('.primary-nav a[aria-current="page"]').count(),1);checks++;
    assert.equal(await page.locator('.nav-bar nav').count(),1,'single navigation '+width+' '+view);checks++;
    assert.equal(await page.locator('#quick-menu').count(),0);checks++;
    assert.equal(await page.locator('#cloud-status-bar').isVisible(),true);checks++;
    assert.equal(await page.locator('#'+hash).evaluate(e=>document.activeElement===e),true,'keyboard focus '+view);
    checks++;
    await page.screenshot({path:path.join(out,width+'-'+view+'.png'),fullPage:width===1440});
   }
   await page.locator('.primary-nav a[href="#tracking-title"]').click();
   await page.waitForFunction(()=>document.activeElement?.id==='tracking-title');
   await page.keyboard.press('Tab');
   assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('href')),'#credit-cards','credit cards reachable from Reports by keyboard '+width);checks++;
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.activeElement?.id==='credit-cards');
   assert.equal(await page.locator('.primary-nav a[aria-current="page"]').getAttribute('href'),'#tracking-title');checks++;
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('#account-balances').waitFor();
   assert.equal(await page.locator('#bill-calendar').isVisible(),false,'calendar hidden from accounts '+width);checks++;
   await page.locator('.primary-nav a[href="#calendar-title"]').click();
   await page.locator('#bill-calendar').waitFor();checks++;
   assert.equal(await page.locator('#account-balances').isVisible(),false,'accounts hidden from calendar '+width);checks++;
   for(const [metric,amount] of Object.entries({pending:'$47.00',paid:'$12.50',upcoming:'$10.25',shortfall:'$15.75'})){
    assert.equal(await page.locator('#bill-metric-'+metric).innerText(),amount,metric+' metric');checks++;
   }
   const billNames=()=>page.locator('#bill-list tbody .bill-name-text').allTextContents();
   const calendarTop=page.locator('#bill-list .bill-scroll');
   assert.equal(await calendarTop.evaluate(e=>e.tabIndex),0,'calendar table accessible by keyboard');checks++;
   await calendarTop.evaluate(e=>e.scrollTo({left:0,behavior:'instant'}));
   assert.equal(await calendarTop.evaluate(e=>{
    const r=e.getBoundingClientRect();
    return r.left>=0 && r.right<=innerWidth && e.querySelector('thead').getBoundingClientRect().height>1;
   }),true,'calendar table stays within viewport and retains its headings '+width);checks++;
   assert.equal(await calendarTop.evaluate(e=>{
    const name=e.querySelector('thead .bill-name-cell').getBoundingClientRect();
    const category=e.querySelector('thead th:nth-child(3)').getBoundingClientRect();
    return e.scrollLeft===0 && Math.abs(name.right-category.left)<=1;
   }),true,'category begins after the pinned name before scrolling '+width);checks++;
   if(width===320||width===1440)await calendarTop.screenshot({path:path.join(out,width+'-tabla-calendario.png')});
   if(width<=768){
    assert.equal(await calendarTop.evaluate(e=>e.scrollWidth>e.clientWidth),true,'table scrolls inside its wrapper '+width);checks++;
    await calendarTop.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(()=>document.querySelector('#bill-list .bill-scroll').scrollLeft>0);
    assert.equal(await calendarTop.evaluate(e=>{
     const left=e.getBoundingClientRect().left;
     const checkbox=e.querySelector('tbody .bill-check-cell').getBoundingClientRect();
     const name=e.querySelector('tbody .bill-name-cell').getBoundingClientRect();
     return Math.abs(checkbox.left-left)<=2 && Math.abs(name.left-checkbox.right)<=2;
    }),true,'checkbox and name stay pinned while scrolling '+width);checks++;
    await calendarTop.evaluate(e=>e.scrollTo({left:0,behavior:'instant'}));
   }
   assert.equal(await page.locator('#bill-list [data-bill-pay="paid"]').isChecked(),true);checks++;
   assert.equal(await page.locator('#bill-list [data-bill-pay="paid"]').isDisabled(),true);checks++;
   assert.equal(await page.locator('#bill-list [data-bill-pay="soon"]').isChecked(),false);checks++;
   const billSearch=page.locator('#bill-search');
   await billSearch.fill('Internet');
   assert.deepEqual(await billNames(),['Internet de ejemplo']);checks++;
   await billSearch.fill('inscripcion');
   assert.deepEqual(await billNames(),['Inscripción de ejemplo']);checks++;
   await billSearch.fill('Sin coincidencias de prueba');
   assert.equal(await page.locator('#bill-list .bill-empty').isVisible(),true);checks++;
   await billSearch.fill('');
   const categoryFilter=page.locator('#bill-category-filter');
   const accountFilter=page.locator('#bill-account-filter');
   const defaultCategory=await categoryFilter.inputValue(),defaultAccount=await accountFilter.inputValue();
   await categoryFilter.selectOption({label:'Servicios'});
   assert.deepEqual(await billNames(),['Factura vencida de ejemplo','Internet de ejemplo']);checks++;
   await accountFilter.selectOption({label:'Gastos del hogar'});
   assert.deepEqual(await billNames(),['Internet de ejemplo'],'category and account work together');checks++;
   await categoryFilter.selectOption(defaultCategory);
   await accountFilter.selectOption(defaultAccount);
   const sortByAmount=page.locator('[data-bill-sort="amount"]');
   await sortByAmount.click();
   assert.equal(await sortByAmount.locator('..').getAttribute('aria-sort'),'ascending');checks++;
   assert.deepEqual(await billNames(),['Internet de ejemplo','Inscripción de ejemplo','Pago futuro de ejemplo','Factura vencida de ejemplo']);checks++;
   await sortByAmount.click();
   assert.equal(await sortByAmount.locator('..').getAttribute('aria-sort'),'descending');checks++;
   assert.deepEqual(await billNames(),['Factura vencida de ejemplo','Pago futuro de ejemplo','Inscripción de ejemplo','Internet de ejemplo']);checks++;
   await page.locator('[data-bill-sort="due"]').click();
   await calendarTop.evaluate(e=>{e.scrollLeft=0;});
   const billEditor=page.locator('#bill-editor');
   assert.equal(await billEditor.evaluate(e=>e.open),false,'calendar form starts collapsed '+width);checks++;
   const editorSummary=page.locator('#bill-editor-title');
   await editorSummary.click();
   assert.equal(await page.locator('#bill-category').isVisible(),true);checks++;
   assert.deepEqual(await page.locator('#bill-category-options option').evaluateAll(options=>options.map(o=>o.value).sort()),['Estudios','Hogar','Servicios']);checks++;
   await page.locator('#bill-name').fill('Responsabilidad sin guardar');
   await page.locator('#bill-category').fill('Categoría personalizada');
   assert.equal(await page.locator('#bill-category').inputValue(),'Categoría personalizada');checks++;
   assert.equal(await page.locator('#bill-form').evaluate(e=>{
    const r=e.getBoundingClientRect();
    return r.left>=0 && r.right<=innerWidth && e.scrollWidth<=e.clientWidth+1;
   }),true,'calendar form bounds '+width);checks++;
   if(width===320||width===1440)await billEditor.screenshot({path:path.join(out,width+'-editor-calendario.png')});
   await page.locator('#bill-cancel').click();
   assert.equal(await billEditor.evaluate(e=>!e.open && e.querySelector('summary')===document.activeElement),true);checks++;
   assert.equal(await page.locator('#bill-name').inputValue(),'');checks++;
   await page.locator('[data-bill-edit="soon"]').click();
   assert.equal(await editorSummary.innerText(),'Editar responsabilidad económica');checks++;
   assert.equal(await page.locator('#bill-name').inputValue(),'Internet de ejemplo');checks++;
   await page.locator('#bill-cancel').click();
   const billFilter=page.locator('#bill-filter');
   for(const [filter,names] of [
    ['overdue',['Factura vencida de ejemplo']],['soon',['Internet de ejemplo']],['later',['Pago futuro de ejemplo']],
    ['pending',['Factura vencida de ejemplo','Internet de ejemplo','Pago futuro de ejemplo']],
    ['paid',['Inscripción de ejemplo']]
   ]){
    await billFilter.selectOption(filter);
    assert.deepEqual(await billNames(),names,'calendar filter '+filter);checks++;
   }
   await billFilter.selectOption('all');
   const billFunding=page.locator('#bill-funding-details');
   assert.equal(await billFunding.evaluate(e=>e.open),false);checks++;
   await billFunding.locator('summary').click();
   const shortHorizon=await page.locator('#bill-summary').innerText();
   await page.locator('#bill-horizon').selectOption('7');
   assert.notEqual(await page.locator('#bill-summary').innerText(),shortHorizon);checks++;
   await page.locator('#bill-horizon').selectOption('30');
   await billFunding.locator('summary').click();
   const billHistory=page.locator('#bill-history-details');
   assert.equal(await billHistory.evaluate(e=>e.open),false);checks++;
   const historyMonth=page.locator('#bill-history-month'),historyYear=page.locator('#bill-history-year');
   await billHistory.locator('summary').click();
   const today=await page.evaluate(()=>localDay());
   const monthNumber=Number(today.slice(5,7)),year=today.slice(0,4);
   const defaultMonth=await historyMonth.inputValue(),defaultYear=await historyYear.inputValue();
   await historyMonth.selectOption(String(monthNumber));
   await historyYear.selectOption(year);
   assert.match(await page.locator('#bill-history').innerText(),/Total pagado:\s*\$12\.50/);checks++;
   assert.match(await page.locator('#bill-history').innerText(),/Inscripción de ejemplo/);checks++;
   assert.doesNotMatch(await page.locator('#bill-history').innerText(),/Revisión de ejemplo/);checks++;
   assert.doesNotMatch(await page.locator('#bill-history').innerText(),/Pago de otro año/);checks++;
   const paymentEdit=page.getByRole('button',{name:`Editar pago de Inscripción de ejemplo con vencimiento ${today}`});
   const paymentRemove=page.getByRole('button',{name:`Eliminar pago de Inscripción de ejemplo con vencimiento ${today}`});
   const paymentModal=page.getByRole('dialog',{name:'Editar pago realizado'});
   const paymentDay=page.locator('#bill-history-edit-day');
   const paymentAmount=page.locator('#bill-history-edit-amount');
   const beforePaymentEdit=await page.evaluate(()=>JSON.stringify(state));
   await paymentEdit.press('Enter');
   await paymentModal.waitFor();
   assert.equal(await paymentDay.evaluate(e=>e===document.activeElement),true,'payment edit receives focus '+width);checks++;
   assert.equal(await paymentDay.inputValue(),today);checks++;
   assert.equal(await paymentAmount.inputValue(),'12.50');checks++;
   assert.match(await page.locator('#bill-history-edit-context').innerText(),/Inscripción de ejemplo.*Vencimiento/);checks++;
   assert.equal(await paymentModal.evaluate(e=>{
    const {left,right,top,bottom}=e.getBoundingClientRect();
    return left>=0 && right<=innerWidth && top>=0 && bottom<=innerHeight && e.scrollWidth<=e.clientWidth+1;
   }),true,'payment edit dialog fits the viewport '+width);checks++;
   if(width===320||width===1440)await paymentModal.screenshot({path:path.join(out,width+'-editar-pago.png')});
   await paymentAmount.fill('13.75');
   await page.keyboard.press('Tab');
   assert.equal(await paymentModal.evaluate(e=>e.contains(document.activeElement)),true,'Tab stays in payment editor '+width);checks++;
   await page.locator('#bill-history-cancel').press('Enter');
   await paymentModal.waitFor({state:'hidden'});
   assert.equal(await paymentEdit.evaluate(e=>e===document.activeElement),true,'cancel restores history row focus '+width);checks++;
   await paymentEdit.press('Enter');
   await paymentModal.waitFor();
   assert.equal(await paymentAmount.inputValue(),'12.50','reopening discards the cancelled amount');checks++;
   await page.keyboard.press('Escape');
   await paymentModal.waitFor({state:'hidden'});
   assert.equal(await paymentEdit.evaluate(e=>e===document.activeElement),true,'Escape restores history row focus '+width);checks++;
   const deletion=page.waitForEvent('dialog').then(async dialog=>{
    const confirmation={type:dialog.type(),message:dialog.message()};
    await dialog.dismiss();
    return confirmation;
   });
   await paymentRemove.press('Enter');
   const confirmation=await deletion;
   assert.equal(confirmation.type,'confirm');checks++;
   assert.match(confirmation.message,/Eliminar el pago de Inscripción de ejemplo.*\$12\.50.*pendiente/);checks++;
   assert.equal(await paymentRemove.evaluate(e=>e===document.activeElement),true,'dismissing deletion keeps row focus '+width);checks++;
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforePaymentEdit,'cancel actions preserve payment and balances '+width);checks++;
   if(width===320){
    await paymentEdit.press('Enter');
    await paymentModal.waitFor();
    await page.goBack();
    await page.locator('#account-balances').waitFor();
    assert.equal(await page.locator('#bill-history-modal').evaluate(e=>e.open),false,'browser Back closes the calendar modal');checks++;
    await page.locator('#bank-account-name').focus();
    assert.equal(await page.locator('#bank-account-name').evaluate(e=>e===document.activeElement),true,'accounts is interactive after browser Back');checks++;
    await page.goForward();
    await billHistory.waitFor();
    assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforePaymentEdit,'browser navigation preserves the payment');checks++;
   }
   await historyYear.selectOption(String(Number(year)-1));
   assert.match(await page.locator('#bill-history').innerText(),/Pago de otro año/);checks++;
   assert.doesNotMatch(await page.locator('#bill-history').innerText(),/Inscripción de ejemplo/);checks++;
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'calendar history bounds '+width);checks++;
   await historyMonth.selectOption(defaultMonth);
   await historyYear.selectOption(defaultYear);
   await billHistory.locator('summary').click();
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('[data-manage-bucket]').first().click();
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.open),true);checks++;
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.getBoundingClientRect().left>=0 && e.getBoundingClientRect().right<=innerWidth),true);checks++;
   await page.screenshot({path:path.join(out,width+'-modal.png')});
   for(let i=0;i<20;i++)await page.keyboard.press('Tab');
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.contains(document.activeElement)),true,'modal keyboard containment');checks++;
   await page.keyboard.press('Escape');assert.equal(await page.locator('[data-manage-bucket]').first().evaluate(e=>document.activeElement===e),true);checks++;
   // Regression: the reset dialog must be usable outside the settings view, even if backup is collapsed.
   await page.locator('#backup-section').evaluate(e=>{e.open=false;});
   const beforeReset=await page.evaluate(()=>JSON.stringify(state));
   await page.locator('#reset-balances').click();
   assert.equal(await page.locator('#reset-modal').isVisible(),true,'reset dialog visible from accounts '+width);checks++;
   assert.equal(await page.locator('#reset-mode').inputValue(),'balances');checks++;
   assert.equal(await page.locator('#reset-confirmation').isVisible(),false);checks++;
   assert.equal(await page.locator('#confirm-reset').innerText(),'Respaldar y poner balances en $0');checks++;
   await page.locator('#cancel-reset').click();
   assert.equal(await page.locator('#reset-modal').evaluate(e=>e.open),false);checks++;
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforeReset,'cancel leaves data unchanged');checks++;
   assert.equal(await page.locator('#reset-balances').evaluate(e=>document.activeElement===e),true);checks++;
   await page.locator('#reset-balances').click();await page.keyboard.press('Escape');
   assert.equal(await page.locator('#reset-modal').evaluate(e=>e.open),false);checks++;
   await page.locator('.primary-nav a[href="#preferences-title"]').click();
   await page.waitForFunction(()=>document.activeElement?.id==='preferences-title');
   assert.equal(await page.locator('.primary-nav a[href="#preferences-title"]').getAttribute('aria-current'),'page');checks++;
   await page.locator('#backup-section').evaluate(e=>{e.open=true;});await page.locator('#open-reset').click();
   assert.equal(await page.locator('#reset-modal').evaluate(e=>e.open && e.getBoundingClientRect().left>=0 && e.getBoundingClientRect().right<=innerWidth),true);checks++;
   await page.locator('#reset-mode').selectOption('all');assert.match(await page.locator('#reset-description').innerText(),/Conserva tu acceso y contraseña/);checks++;
   assert.equal(await page.locator('#reset-confirmation').isVisible(),true);checks++;
   assert.equal(await page.locator('#reset-confirmation').getAttribute('placeholder'),'REINICIAR');checks++;
   await page.locator('#reset-mode').selectOption('balances');assert.match(await page.locator('#reset-description').innerText(),/no cambia tarjetas/);checks++;
   await page.screenshot({path:path.join(out,width+'-reinicio.png')});
   await page.keyboard.press('Escape');assert.equal(await page.locator('#open-reset').evaluate(e=>document.activeElement===e),true);checks++;
   await page.locator('#open-goal-plan').click();
   await page.locator('#goal-income').fill('1000');await page.locator('#goal-income-cadence').selectOption('weekly');
   await page.locator('#goal-amount-0').fill('200');await page.locator('#goal-kind-1').selectOption('goal');await page.locator('#goal-amount-1').fill('500');await page.locator('#goal-months-1').fill('5');await page.locator('#goal-remainder').selectOption('2');
   await page.locator('#goal-plan-form button[type=submit]').click();
   assert.equal(await page.locator('#goal-plan-modal').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && e.scrollWidth<=e.clientWidth+1;}),true,'goal planner viewport');checks++;
   assert.equal(await page.locator('#apply-goal-plan').isEnabled(),true);checks++;
   await page.screenshot({path:path.join(out,width+'-metas.png')});
   await page.keyboard.press('Escape');assert.equal(await page.locator('#open-goal-plan').evaluate(e=>document.activeElement===e),true);checks++;
  }
  assert.deepEqual(errors,[]);checks++;
  console.log(JSON.stringify({status:'PASS',visualLayoutChecks:checks,widths:[320,390,768,1440],screenshots:out,production:'blocked'},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
