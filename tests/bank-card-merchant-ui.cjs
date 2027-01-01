'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 try{
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(async()=>{
    const day=localDay(),d=extendAccounts(initial(),['Negocio ejemplo','Pagos ejemplo','Ahorro ejemplo','Personal ejemplo']);
    d.rates=[10000,0,0,0];d.opening=[100000,50000,50000,10000];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','savings','personal'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    d.bills=[{id:'phone',name:'Teléfono ejemplo',category:'Celular',amount:27000,account:1,due:day,frequency:'monthly',anchor:Number(day.slice(8)),lastPaid:null}];
    d.creditCards=[{label:'Capital One ejemplo',bank:'Capital One',opening:25000,limit:60000,apr:2500,minimum:null,due:'',lastFour:'',movements:[]},{label:'PayPal Mastercard ejemplo',bank:'Synchrony',opening:20000,limit:500000,apr:3049,minimum:null,due:'',lastFour:'',movements:[]}];
    state=validate(d);cloudUser={id:'bank-identify-fixture',email:'fixture@example.invalid'};cloudUnlock();
    bankAccess={epoch:cloudEpoch,user:cloudUser.id,review:true,quick:true,calendarAtomic:true,transferAtomic:true};
    cloudRevision='fixture-r0';
    const stamp=new Date(Date.now()-60000).toISOString(),account=i=>({bucket:i,bucketName:d.accounts[i],account_id:'account-'+i,type:'depository',balances:{current:500,available:500,iso_currency_code:'USD'}});
    const tx=(transaction_id,account,amount,name,extra={})=>({transaction_id,account_id:'account-'+account,amount,name,date:day,iso_currency_code:'USD',pending:false,...extra});
    const doc={items:[{id:'fixture',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[account(0),account(1),account(2),account(3)],transactions:[
      tx('cap-payment',1,120,'CAPITAL ONE ACH DB 000000 EXAMPLE MOBILE PMT'),
      tx('paypal-payment',1,75,'PAYPAL CREDIT AUTOPAY'),
      tx('paypal-ambiguous',1,25,'PAYPAL ACH DB EXAMPLE'),
      tx('supermarket',3,33.25,'ECONO #123'),
      tx('unknown-shop',3,29,'EXAMPLE SHOP',{merchant_name:'Example Shop',personal_finance_category:{primary:'GENERAL_MERCHANDISE'}}),
      tx('pending',1,4,'Capital One mobile pmt',{pending:true})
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

   const cap=page.locator('.bank-transaction').filter({has:page.locator('[data-tx="cap-payment"][data-bank-identify="card"]')});
   await cap.waitFor({state:'attached'});
   assert.equal(await cap.locator('[data-bank-identify="bill"],[data-bank-quick-type="expense"]').count(),0);
   await openRow('cap-payment','card');
   assert.equal(await page.locator('#bank-identify-card').inputValue(),'0');
   assert.match(await page.locator('#bank-identify-card-note').innerText(),/250\.00.*130\.00/);
   assert.match(await page.locator('#bank-identify-summary').innerText(),/120\.00.*Pagos ejemplo/);
   page.once('dialog',d=>d.dismiss());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy);assert.deepEqual(await page.evaluate(()=>[window.saves,window.links]),[0,0]);assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before);
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&window.links===1);
   const s=await page.evaluate(()=>({expenses:state.expenses,movements:state.creditCards[0].movements,other:state.creditCards[1].movements,history:state.billHistory,card:cardBalance(state.creditCards[0]),tx:bankData.items[0].transactions.find(t=>t.transaction_id==='cap-payment')}));
   assert.equal(s.expenses.length,1);assert.equal(s.expenses[0].cardSettlement,s.movements[0].settlement.id);assert.equal(s.expenses[0].amount,12000);assert.equal(s.expenses[0].account,1);assert.equal(s.card,13000);assert.equal(s.history.length,0);assert.equal(s.other.length,0);assert.equal(s.tx.decision,'linked');
   await openRow('paypal-payment','card');
   assert.equal(await page.locator('#bank-identify-card').inputValue(),'1');
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&window.links===2);
   assert.deepEqual(await page.evaluate(()=>[state.expenses.length,cardBalance(state.creditCards[0]),cardBalance(state.creditCards[1]),state.billHistory.length]),[2,13000,12500,0]);
   await openRow('paypal-ambiguous','card');assert.equal(await page.locator('#bank-identify-card').inputValue(),'1');
   await page.locator('#bank-identify-dialog [data-simple-close]').click();
   const panel=page.locator('.bank-quick-row[data-tx="supermarket"]');await panel.waitFor({state:'attached'});
   assert.equal(await panel.locator('.bank-quick-category').inputValue(),'Comida y supermercado');
   assert.equal(await panel.getAttribute('data-suggested-category'),'Comida y supermercado');
   const unknown=page.locator('.bank-quick-row[data-tx="unknown-shop"]');await unknown.waitFor({state:'attached'});
   assert.equal(await unknown.locator('.bank-quick-category').inputValue(),'Compras personales');
   assert.equal(await page.locator('[data-tx="pending"][data-bank-identify]').count(),0);
   assert.deepEqual(await page.evaluate(()=>[window.saves,window.links]),[2,2]);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(errors.length,0,errors.join('\n'));
   await page.close();
  }
  console.log('PASS mobile UI: bank inbox identifies Capital One / PayPal, explicit confirmation, correct credit and debit, no invoice duplication, merchant categories, pending disallowed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
