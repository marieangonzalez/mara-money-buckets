const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {configureAssets,withTestBase,loadTestPage}=require('./test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || './local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 const out=process.env.VISUAL_OUTPUT || path.join(__dirname,'visual-output');fs.mkdirSync(out,{recursive:true});
 let checks=0;const errors=[];
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});page.on('pageerror',e=>errors.push(e.message));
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
   for(const [view,hash] of [['inicio','inicio'],['cuentas','operations-title'],['reportes','tracking-title'],['configuracion','preferences-title']]){
    await page.locator('.primary-nav a[href="#'+hash+'"]').click();
    await page.waitForTimeout(80);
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
   await page.locator('.primary-nav a[href="#operations-title"]').click();await page.locator('[data-manage-bucket]').first().click();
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
