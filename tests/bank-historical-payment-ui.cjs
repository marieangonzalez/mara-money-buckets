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
   await page.evaluate(async()=>{
    const day=localDay(),d=extendAccounts(initial(),['Negocio ejemplo','Pagos ejemplo','Ahorro ejemplo','Personal ejemplo']);
    d.rates=[10000,0,0,0];d.opening=[100000,50000,50000,10000];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','savings','personal'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    const yesterday=shiftBillDay(day,-1);
    d.bills=[{id:'phone',name:'Teléfono ejemplo',category:'Celular',amount:27000,account:1,due:yesterday,frequency:'monthly',anchor:Number(yesterday.slice(8)),lastPaid:null},
      {id:'kindle',name:'Kindle ejemplo',category:'Suscripciones',amount:1234,account:1,due:day,frequency:'monthly',anchor:Number(day.slice(8)),lastPaid:null},
      {id:'tolls',name:'AutoExpreso ejemplo',category:'Transporte',amount:3500,account:1,due:day,frequency:'monthly',anchor:Number(day.slice(8)),lastPaid:null}];
    let data=validate(d);
    data=confirmManualBillPayment(data,'phone',yesterday,yesterday,27000,'new',day);
    data=confirmManualBillPayment(data,'kindle',day,day,1234,'new',day);
    data=confirmManualBillPayment(data,'tolls',day,day,3500,'new',day);
    // Old calendar-only receipt, with no ledger expense: do not recreate it.
    data.expenses=data.expenses.filter(e=>e.billPayment.id!=='tolls');
    state=validate(data);cloudUser={id:'bank-identify-fixture',email:'fixture@example.invalid'};cloudUnlock();
    bankAccess={epoch:cloudEpoch,user:cloudUser.id,review:true,quick:true,calendarAtomic:true,transferAtomic:true};
    cloudRevision='fixture-r0';
    const stamp=new Date(Date.now()-60000).toISOString(),account=i=>({bucket:i,bucketName:d.accounts[i],account_id:'account-'+i,type:'depository',balances:{current:500,available:500,iso_currency_code:'USD'}});
    const tx=(transaction_id,account,amount,name,extra={})=>({transaction_id,account_id:'account-'+account,amount,name,date:day,iso_currency_code:'USD',pending:false,...extra});
    const doc={items:[{id:'fixture',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[account(0),account(1),account(2),account(3)],transactions:[
      tx('phone-charge',0,200,'T-Mobile',{personal_finance_category:{primary:'RENT_AND_UTILITIES'}}),
      tx('kindle-charge',1,12.34,'Kindle',{personal_finance_category:{primary:'ENTERTAINMENT'}}),
      tx('tolls-charge',1,35,'AUTOEXPRESO',{personal_finance_category:{primary:'TRANSPORTATION'}})
    ]}]};
    const helper=await import('./bank-reconciliation-draft.mjs');
    window.saves=0;window.links=0;
    window.savedDoc=null;window.savedMoney=null;
    save=next=>{state=validate(next);window.saves++;cloudRevision='fixture-r'+window.saves;return true;};
    bankRequest=async body=>{
      assertFixture(body.kind==='link_existing'&&body.action==='review');
      assertFixture(body.money_revision===cloudRevision);
      const copy=JSON.parse(JSON.stringify(bankData));const i=copy.items.find(x=>x.id===body.item_id);
      const money=JSON.parse(JSON.stringify(state));
      helper.linkBankExisting(copy,i,body,money,bankQuickPreviewIds(money));
      window.savedDoc=copy;window.savedMoney=validate(money);window.links++;
      return {...copy,money_changed:true};
    };
    function assertFixture(v){if(!v)throw Error('Unexpected mock bank operation');}
    cloudLoad=async()=>{cloudEpoch++;bankAccess={...bankAccess,epoch:cloudEpoch};state=window.savedMoney;cloudRevision='fixture-linked-'+window.links;return true;};
    renderBank(doc);history.replaceState(null,'','#bank-review');showView();
   });
   const before=await page.evaluate(()=>JSON.stringify([state,bankData]));
   const openRow=async(id,kind)=>{
    const button=page.locator('[data-tx="'+id+'"][data-bank-identify="'+kind+'"]');
    await button.waitFor({state:'attached'});
    const row=page.locator('.bank-transaction').filter({has:button});
    const group=page.locator('.bank-inbox-group').filter({has:row});
    if(await group.count()&&await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
    if(await row.getAttribute('open')===null)await row.locator(':scope > summary').click();
    await button.click();await page.locator('#bank-identify-dialog').waitFor({state:'visible'});
   };
   const original=await page.evaluate(()=>({due:state.bills.map(b=>b.due),budget:state.bills.map(b=>b.amount),history:state.billHistory.length,expenses:state.expenses.length}));
   await openRow('phone-charge','bill');
   assert.match(await page.locator('#bank-identify-bill').inputValue(),/^paid:phone/);
   assert.equal(await page.locator('#bank-identify-bill option[value="phone"]').count(),0,'next phone invoice omitted');
   assert.match(await page.locator('#bank-identify-bill-note').innerText(),/Ya pagada.*270\.00.*No se marcará la próxima factura/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   page.once('dialog',d=>d.dismiss());await page.locator('#bank-identify-submit').click();await page.waitForFunction(()=>!bankBusy);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before);
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();await page.waitForFunction(()=>!bankBusy&&window.links===1);
   assert.deepEqual(await page.evaluate(()=>({due:state.bills.map(b=>b.due),budget:state.bills.map(b=>b.amount),history:state.billHistory.length,expenses:state.expenses.length})),original,'no changes to due dates, planned amounts, or count');
   assert.deepEqual(await page.evaluate(()=>[state.expenses[0].amount,state.expenses[0].account,state.billHistory[0].amount,state.billHistory[0].account,state.expenses[0].day,state.billHistory[0].day,localDay()]),[20000,0,20000,0,...Array(3).fill(await page.evaluate(()=>localDay()))]);
   await openRow('kindle-charge','bill');
   assert.match(await page.locator('#bank-identify-bill').inputValue(),/^paid:kindle/);
   assert.equal(await page.locator('#bank-identify-settle-label').isVisible(),false);
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();await page.waitForFunction(()=>!bankBusy&&window.links===2);
   assert.deepEqual(await page.evaluate(()=>[window.saves,window.links,state.expenses.length,state.billHistory.length]),[1,2,2,3],'exact history only links, does not save a new payment');
   await openRow('tolls-charge','bill');
   assert.match(await page.locator('#bank-identify-bill').inputValue(),/^paid:tolls/);
   await page.locator('#bank-identify-submit').click();await page.waitForFunction(()=>!bankBusy&&el('bank-identify-message').textContent.includes('No lo vuelvas a registrar'));
   assert.deepEqual(await page.evaluate(()=>[window.saves,window.links,state.expenses.length,state.billHistory.length]),[1,2,2,3],'legacy receipt without expense cannot create duplicate');
   await page.locator('#bank-identify-dialog [data-simple-close]').click();
   await page.waitForFunction(()=>!el('bank-identify-summary').textContent);
   assert.equal(await page.locator('#bank-identify-bill option').count(),1);
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS '+width+'px historical bill matching, corrections, exact link without duplication, and legacy receipt safety');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
