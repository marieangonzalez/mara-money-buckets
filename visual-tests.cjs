const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || './local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 const out=process.env.VISUAL_OUTPUT || path.join(__dirname,'visual-output');fs.mkdirSync(out,{recursive:true});
 let checks=0;const errors=[];
 try{
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const host=new URL(route.request().url()).hostname;return ['fonts.googleapis.com','fonts.gstatic.com'].includes(host)?route.continue():route.abort();});
  await page.setContent(fs.readFileSync('index.html','utf8'),{waitUntil:'load'});
  assert.equal(await page.locator('.skip-link').getAttribute('href'),'#cloud-title');checks++;
  await page.evaluate(()=>{
   let data=addBucket(addBucket(addBucket(initial(),'Cuenta principal de ejemplo'),'Ahorros para emergencias'),'Gastos del hogar');
   data.rates=[5000,3000,2000];data.opening=[185050,65000,32025];
   data.entries=[{day:localDay(),amount:100000,source:0,rates:[5000,3000,2000],parts:[50000,30000,20000],done:[false,true,false]}];
   data.expenses=[{day:localDay(),account:2,amount:2350,note:'Compra de supermercado de ejemplo',category:'Comida y supermercado'}];
   state=validate(data);ready=true;cloudUser={id:'visual-test',email:'ejemplo@example.invalid'};cloudUnlock();
  });
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('.skip-link').getAttribute('href'),'#inicio');checks++;
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   for(const [view,hash] of [['inicio','inicio'],['cuentas','operations-title'],['reportes','tracking-title'],['configuracion','preferences-title']]){
    await page.locator('.primary-nav a[href="#'+hash+'"]').click();
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width+' '+view);checks++;
    assert.equal(await page.locator('.primary-nav a[aria-current="page"]').count(),1);checks++;
    assert.equal(await page.locator('#'+hash).evaluate(e=>document.activeElement===e),true,'keyboard focus '+view);
    checks++;
    await page.screenshot({path:path.join(out,width+'-'+view+'.png'),fullPage:width===1440});
   }
   await page.locator('.primary-nav a[href="#operations-title"]').click();await page.locator('#open-buckets').click();
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.open),true);checks++;
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.getBoundingClientRect().left>=0 && e.getBoundingClientRect().right<=innerWidth),true);checks++;
   await page.screenshot({path:path.join(out,width+'-modal.png')});
   for(let i=0;i<20;i++)await page.keyboard.press('Tab');
   assert.equal(await page.locator('#bucket-modal').evaluate(e=>e.contains(document.activeElement)),true,'modal keyboard containment');checks++;
   await page.keyboard.press('Escape');assert.equal(await page.locator('#open-buckets').evaluate(e=>document.activeElement===e),true);checks++;
   await page.locator('.primary-nav a[href="#preferences-title"]').click();
   await page.locator('#backup-section').evaluate(e=>{e.open=true;});await page.locator('#open-reset').click();
   assert.equal(await page.locator('#reset-modal').evaluate(e=>e.open && e.getBoundingClientRect().left>=0 && e.getBoundingClientRect().right<=innerWidth),true);checks++;
   await page.locator('#reset-mode').selectOption('all');assert.match(await page.locator('#reset-description').innerText(),/Conserva tu acceso y contraseña/);checks++;
   await page.locator('#reset-mode').selectOption('balances');assert.match(await page.locator('#reset-description').innerText(),/no cambia tarjetas/);checks++;
   await page.screenshot({path:path.join(out,width+'-reinicio.png')});
   await page.keyboard.press('Escape');assert.equal(await page.locator('#open-reset').evaluate(e=>document.activeElement===e),true);checks++;
  }
  assert.deepEqual(errors,[]);checks++;
  console.log(JSON.stringify({status:'PASS',visualLayoutChecks:checks,widths:[320,390,768,1440],screenshots:out,production:'blocked'},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
