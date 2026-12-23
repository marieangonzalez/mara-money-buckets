'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch({headless:true});
  try{for(const width of [320,390,430,1280]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(()=>{
    const d=extendAccounts(initial(),['Diferencia de ejemplo','Disponible distinto','Saldo anterior','Saldo incompleto','Vínculo duplicado','Saldo negativo']),day=localDay();
    d.rates=[10000,0,0,0,0,0];d.opening=[10000,20000,30000,40000,50000,0];
    d.entries=[{day,source:0,amount:5000,rates:[6000,4000,0,0,0,0],parts:[3000,2000,0,0,0,0],done:[false,false,false,false,false,false]}];
    d.expenses=[{day,account:0,amount:2500,note:'Gasto ficticio',category:'Otros'},{day,account:5,amount:10000,note:'Faltante ficticio',category:'Otros'}];
    d.manualTransfers=[{day,amount:1000,source:0,destination:1,note:'Transferencia histórica ficticia'}];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:d.accounts.map((_,account)=>({account,role:'responsibilities',target:20000,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    state=validate(d);cloudUser={id:'balance-clarity-fixture',email:'fixture@example.invalid'};cloudUnlock();bankAccess={epoch:cloudEpoch,user:cloudUser.id};
    const fresh=new Date().toISOString(),old=new Date(Date.now()-2*86400000).toISOString();
    const acct=(bucket,current,available)=>({bucket,bucketName:d.accounts[bucket],account_id:'fixture-'+bucket,type:'depository',balances:{current,available,iso_currency_code:'USD'}});
    const item=(id,stamp,accounts)=>({id,status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts,transactions:[]});
    renderBank({items:[item('fresh',fresh,[acct(0,130,120),acct(1,210,200),acct(3,400,null),acct(4,500,500)]),item('old',old,[acct(2,300,300)]),item('duplicate',fresh,[{...acct(4,500,500),account_id:'duplicate-fixture'}])]});
    window.balanceRequests=0;bankRequest=async()=>{window.balanceRequests++;throw Error('Balance consultation must not call a bank');};
   });
   await page.locator('#learning-help').click();await page.locator('#learning-toggle').click();
   const before=await page.evaluate(()=>JSON.stringify([state,bankData]));
   const balances=await page.evaluate(()=>balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers));
   await page.evaluate(()=>{history.replaceState(null,'','#banking-title');showView();});
   assert.equal(await page.locator('#bank-balance-review').isVisible(),true);
   await page.locator('#bank-balance-review>summary').click();
   const links=page.locator('.bank-balance-review-row');
   assert.deepEqual(await links.evaluateAll(rows=>rows.map(a=>a.getAttribute('href'))),['#bucket-balance-2','#bucket-balance-3','#bucket-balance-4','#bucket-balance-0','#bucket-balance-1']);
   assert.match(await links.nth(0).innerText(),/Saldo anterior/);assert.match(await links.nth(1).innerText(),/incompleto/);assert.match(await links.nth(2).innerText(),/Vínculo por revisar/);
   await links.nth(3).click();await page.locator('#bucket-balance-0').waitFor({state:'visible'});
   assert.equal(await page.locator('body').getAttribute('data-mobile-pane'),'account-balances');
   assert.equal(await page.locator('#bucket-balance-0').getAttribute('open'),'');
   const explanation=page.locator('#bucket-balance-0 .balance-explanation');
   assert.equal(await explanation.getAttribute('open'),'','The balance shortcut opens the explanation without another selection');
   const value=label=>explanation.getByText(label,{exact:true}).locator('..').locator('dd').innerText();
   assert.match(await value('Saldo actual informado'),/130\.00/);assert.match(await value('Disponible informado'),/120\.00/);
   assert.match(await value('Saldo anotado hasta hoy'),/115\.00/);assert.match(await value('Actual menos disponible'),/10\.00/);
   assert.match(await value('Transferencias pendientes de enviar'),/-\$?20\.00/);
   assert.match(await value('Si todos se completaran (estimación)'),/95\.00/);
   assert.match(await value('Banco actual menos saldo anotado'),/15\.00/);
   assert.match(await value('Saldo bancario ajustado por pendientes de salida'),/100\.00/);
   assert.match(await explanation.innerText(),/no identifica una retención ni un gasto concreto/);
   await page.evaluate(()=>renderBucketBankEvidence());
   assert.equal(await explanation.getAttribute('open'),'','Refreshing already loaded evidence preserves the open explanation');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Balance explanation fits the viewport');
   if(process.env.VISUAL_OUTPUT){fs.mkdirSync(process.env.VISUAL_OUTPUT,{recursive:true});await explanation.screenshot({path:path.join(process.env.VISUAL_OUTPUT,name+'-'+width+'-balance-explanation.png')});}
   await page.evaluate(()=>{history.replaceState(null,'','#bucket-balance-3');showView({});});
   const missing=page.locator('#bucket-balance-3 .balance-explanation');assert.equal(await missing.getAttribute('open'),'');
   assert.equal(await missing.locator('dt').filter({hasText:'Disponible informado'}).locator('..').locator('dd').innerText(),'Sin dato verificable');
   await page.evaluate(()=>{history.replaceState(null,'','#bucket-balance-5');showView({});});
   const negative=page.locator('#bucket-balance-5 .balance-explanation');assert.equal(await negative.getAttribute('open'),'');
   assert.match(await negative.innerText(),/¿Por qué el saldo anotado es negativo/);assert.match(await negative.locator('.bucket-negative-breakdown').innerText(),/-\$?100\.00/);
   assert.equal(await page.evaluate(()=>window.balanceRequests),0);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before,'Explaining balances never updates financial data or bank records');
   assert.deepEqual(await page.evaluate(()=>balancesFor(state.entries,state.expenses,state.opening,state.manualTransfers)),balances);
   await page.evaluate(()=>cloudLock());assert.equal(await page.locator('#bank-balance-review').isVisible(),false);assert.equal(await page.locator('#bank-balance-review-list').textContent(),'');
   assert.deepEqual(errors,[]);await page.close();console.log(name+' '+width+' read-only balance checks passed');
  }}finally{await browser.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
