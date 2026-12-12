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
    assert.match(await page.locator('#home-summary').innerText(),/Saldo propio registrado/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'document horizontal overflow');
    assert.equal(await page.locator('#bank-connect').isDisabled(),true);
    assert.equal(await page.locator('#bank-refresh').isDisabled(),true);
    await page.evaluate(()=>renderBank({items:[{id:'fixture',status:'connected',institution_name:'Banco ficticio',accounts:[{account_id:'a',name:'Cuenta ficticia',balances:{current:100,available:90,iso_currency_code:'USD'}}],transactions:[{transaction_id:'t',account_id:'a',name:'Movimiento ficticio',date:'2026-12-12',amount:10,iso_currency_code:'USD',pending:false}]}]}));
    assert.deepEqual(await page.locator('#bank-review select[name=kind] option').evaluateAll(options=>options.map(o=>o.value)),['','draft','draft-business','draft-ivu','draft-shared','existing','ignore']);
    for(const [anchor,button,modal,close] of [['smart-subbuckets','sub-open','sub-modal','sub-cancel'],['smart-recovery','recovery-open','recovery-modal','recovery-cancel'],['smart-debt','debt-open','debt-modal','debt-cancel'],['smart-payroll','payroll-open','payroll-modal','payroll-cancel'],['smart-business','business-open','business-modal','business-cancel'],['smart-setup-section','smart-open','smart-modal','smart-cancel']]){
     await page.evaluate(id=>{location.hash=id;showView();},anchor);
     await page.locator('#'+button).click();
     assert.equal(await page.locator('#'+modal).evaluate(e=>e.open),true,modal);
     await page.locator('#'+close).click();
     assert.equal(await page.locator('#'+modal).evaluate(e=>e.open),false,modal);
    }
    await page.evaluate(()=>{state=initial();cloudUser=null;cloudLock();renderSettings();renderOpening();render();});
    assert.equal(await page.locator('#home-summary').innerText(),'');
    assert.equal(await page.locator('#sub-summary').innerText(),'');
    assert.equal(await page.locator('#bank-items').innerText(),'');
    assert.equal(await page.locator('#bank-review').innerText(),'');
    assert.deepEqual(errors,[],name+' '+width+' browser errors');
    await page.close();
    console.log(name+' '+width+' smoke passed');
   }
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
