'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 try{
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await configureAssets(page);await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(async()=>{
    const day=localDay(),d=extendAccounts(initial(),['Responsabilidades ejemplo','Personal ejemplo','Negocio ejemplo']);
    d.rates=[4000,3000,3000];d.opening=[60000,50000,20000];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['responsibilities','personal','income'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:Number(day.slice(0,4)),income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    const link={itemId:'credit-item',accountId:'credit-account'};
    d.cardLedger=1;d.creditCards=[{label:'Capital One ejemplo',bank:'Capital One',opening:5000,limit:60000,apr:2500,minimum:null,due:'',lastFour:'',bankLink:link,movements:[{kind:'purchase',day,amount:2500,note:'Compra ejemplo',cardTransaction:{...link,transactionId:'purchase-linked'}}]}];
    let model=recordCardSettlement(validate(d),0,1,day,5000,'new','new','fixture-payment',day);
    cloudUser={id:'audit-fixture',email:'fixture@example.invalid'};state=model;cloudUnlock();bankAccess={epoch:cloudEpoch,user:cloudUser.id,review:true,quick:true,connect:true};
    const stamp=new Date(Date.now()-1000).toISOString(),older=new Date(Date.now()-2000).toISOString();
    const accounts=[600,450,200].map((amount,i)=>({bucket:i,bucketName:d.accounts[i],account_id:'acct'+i,type:'depository',balances:{current:amount,available:amount,iso_currency_code:'USD'}}));
    const tx={transaction_id:'cash-payment',account_id:'acct1',amount:50,date:day,name:'Capital One payment',iso_currency_code:'USD',pending:false};
    const cash={id:'cash-bank',status:'connected',balance_synced_at:older,transactions_synced_at:stamp,accounts,transactions:[tx,{transaction_id:'cash-review',account_id:'acct2',amount:12,date:day,name:'Example debit',iso_currency_code:'USD',pending:false}]};
    const credit={id:'credit-item',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[{account_id:'credit-account',name:'Tarjeta ejemplo',type:'credit',balances:{current:25,available:575,iso_currency_code:'USD'}}],transactions:[
     {transaction_id:'purchase-linked',account_id:'credit-account',amount:25,date:day,name:'Compra existente',iso_currency_code:'USD',pending:false},
     {transaction_id:'unlinked-credit',account_id:'credit-account',amount:10,date:day,name:'Compra por revisar',iso_currency_code:'USD',pending:false},
     {transaction_id:'credit-payment',account_id:'credit-account',amount:-50,date:day,name:'Pago de tarjeta',iso_currency_code:'USD',pending:false}]};
    const doc={items:[cash,credit],pilot_split_sync:true};
    const helper=await import('./bank-reconciliation-draft.mjs');model=JSON.parse(JSON.stringify(model));
    helper.linkBankExisting(doc,cash,{transaction_id:'cash-payment',match:{kind:'expense',index:0}},model,()=> '00000000-0000-4000-8000-000000000456');
    state=validate(model);window.requests=[];window.saves=0;save=()=>{window.saves++;throw Error('Audit must not write financial data');};
    bankRequest=async body=>{window.requests.push(body);if(body.action!=='sync_balance'||body.item_id!=='cash-bank')throw Error('Unexpected bank operation');const fresh=JSON.parse(JSON.stringify(bankData));fresh.items.find(x=>x.id===body.item_id).balance_synced_at=new Date().toISOString();return fresh;};
    renderBank(doc);history.replaceState(null,'','#inicio');showView();render();
   });
   const before=await page.evaluate(()=>JSON.stringify(state));
   await page.locator('#home-money-section').waitFor({state:'visible'});
   assert.equal(await page.locator('#simple-free').innerText(),'Por verificar');
   assert.match(await page.locator('#simple-money-note').innerText(),/Capital One ejemplo.*Personal ejemplo/);
   await page.locator('#home-money-section [data-card-balance-refresh="cash-bank"]').click();
   await page.waitForFunction(()=>!bankBusy&&window.requests.length===1);
   assert.deepEqual(await page.evaluate(()=>window.requests),[{action:'sync_balance',item_id:'cash-bank'}]);
   assert.match(await page.locator('#simple-free').innerText(),/425\.00/);
   assert.equal(await page.locator('#home-money-section [data-card-balance-refresh]').count(),0);
   await page.evaluate(()=>{history.replaceState(null,'','#bank-review');showView();el('bank-filter-status').value='review';renderBankTransactions();});
   await page.waitForFunction(()=>el('bank-result-count').textContent.includes('1 de 1'));
   assert.equal(await page.locator('.bank-transaction').count(),1);
   assert.match(await page.locator('.bank-transaction').innerText(),/Example debit/);
   await page.evaluate(()=>{el('bank-filter-status').value='';renderBankTransactions();});
   const linked=page.locator('.bank-transaction').filter({hasText:'Compra existente'});await linked.waitFor({state:'attached'});
   assert.match(await linked.locator('summary').innerText(),/Conciliada|Vinculada/);
   await linked.locator(':scope > summary').click();
   assert.equal(await linked.locator('form[data-bank-review]').count(),0);
   assert.equal(await linked.getByText('Ver mis tarjetas',{exact:true}).isVisible(),true);
   const unlinked=page.locator('.bank-transaction').filter({hasText:'Compra por revisar'});assert.match(await unlinked.locator('summary').innerText(),/Ver en tarjeta/);
   // Provider difference does not authorize extra spending; show the exact card/amount and guide to existing history.
   await page.evaluate(()=>{const next=JSON.parse(JSON.stringify(bankData));next.items.find(i=>i.id==='credit-item').accounts[0].balances.current=40;renderBank(next);history.replaceState(null,'','#inicio');showView();render();});
   assert.equal(await page.locator('#simple-free').innerText(),'Por verificar');
   assert.match(await page.locator('#simple-money-note').innerText(),/Capital One ejemplo.*40\.00.*25\.00.*15\.00/);
   await page.locator('#home-money-section a[href="#credit-title"]').click();
   await page.locator('#card-differences').waitFor({state:'visible'});
   assert.match(await page.locator('#card-differences').innerText(),/Capital One ejemplo.*40\.00.*25\.00.*15\.00/s);
   await page.locator('[data-card-review-index="0"]').click();
   assert.equal(await page.locator('#card-bank-panel').evaluate(e=>e.open),true);
   assert.equal(await page.locator('[data-card-bank-index="0"] details').evaluate(e=>e.open),true);
   assert.match(await page.locator('[data-card-bank-index="0"]').innerText(),/Vinculada/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
   assert.equal(await page.evaluate(()=>window.saves),0);assert.equal(errors.length,0,errors.join('\n'));
   await page.close();
  }
  console.log('PASS mobile audit: exact recent payoff, targeted fresh source balance, cash review separates credit, card difference with guided review and no financial writes');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
