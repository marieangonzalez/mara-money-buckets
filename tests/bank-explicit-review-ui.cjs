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
    d.bills=[{id:'phone',name:'Teléfono ejemplo',category:'Celular',amount:27000,account:1,due:day,frequency:'monthly',anchor:Number(day.slice(8)),lastPaid:null}];
    state=validate(d);cloudUser={id:'bank-identify-fixture',email:'fixture@example.invalid'};cloudUnlock();
    bankAccess={epoch:cloudEpoch,user:cloudUser.id,review:true,quick:true,calendarAtomic:true,transferAtomic:true};
    cloudRevision='fixture-r0';
    const stamp=new Date(Date.now()-60000).toISOString(),account=i=>({bucket:i,bucketName:d.accounts[i],account_id:'account-'+i,type:'depository',balances:{current:500,available:500,iso_currency_code:'USD'}});
    const tx=(transaction_id,account,amount,name,extra={})=>({transaction_id,account_id:'account-'+account,amount,name,date:day,iso_currency_code:'USD',pending:false,...extra});
    const doc={items:[{id:'fixture',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[account(0),account(1),account(2),account(3)],transactions:[
      tx('phone-charge',0,200,'T-Mobile',{personal_finance_category:{primary:'RENT_AND_UTILITIES'}}),
      tx('unclear-transfer',2,42,'IN PROCESS MOVIL',{personal_finance_category:{primary:'TRANSFER_OUT'}}),
      tx('other-leg',3,-42,'ATM/POS',{personal_finance_category:{primary:'OTHER'}}),
      tx('pending',0,4,'Pendiente',{pending:true})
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
   await openRow('phone-charge','bill');
   assert.match(await page.locator('#bank-identify-summary').innerText(),/200\.00.*Negocio ejemplo/);
   assert.equal(await page.locator('#bank-identify-bill').inputValue(),'phone','phone merchant suggests the appropriate invoice even if amount and source differ');
   assert.match(await page.locator('#bank-identify-bill-note').innerText(),/270\.00.*200\.00/);
   assert.match(await page.locator('#bank-identify-bill-note').innerText(),/cuenta que realmente pagó/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('#bank-identify-settle').selectOption('part');
   await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&el('bank-identify-message').textContent.includes('abono'));
   assert.deepEqual(await page.evaluate(()=>[window.saves,window.links]),[0,0]);
   await page.locator('#bank-identify-settle').selectOption('full');
   page.once('dialog',d=>d.dismiss());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy);
   assert.equal(await page.evaluate(()=>JSON.stringify([state,bankData])),before);
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&window.links===1);
   const payment=await page.evaluate(()=>({bill:state.bills[0],receipt:state.billHistory[0],expense:state.expenses[0],tx:bankData.items[0].transactions.find(t=>t.transaction_id==='phone-charge')}));
   assert.equal(payment.bill.account,1,'future scheduled account remains unchanged');
   assert.equal(payment.bill.amount,27000,'future bill budget remains unchanged');
   assert.equal(payment.receipt.account,0);assert.equal(payment.receipt.amount,20000);
   assert.equal(payment.expense.account,0);assert.equal(payment.expense.amount,20000);
   assert.equal(payment.expense.billPayment.id,'phone');assert.equal(payment.tx.decision,'linked');
   // One-leg manual identification when the exact atomic-pair method can't classify the movement.
   await openRow('unclear-transfer','transfer');
   assert.match(await page.locator('#bank-identify-other-label').innerText(),/A qué cuenta/);
   await page.locator('#bank-identify-other').selectOption('3');
   page.once('dialog',d=>d.dismiss());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy);assert.deepEqual(await page.evaluate(()=>[window.saves,window.links]),[1,1]);
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&window.links===2);
   assert.deepEqual(await page.evaluate(()=>[state.manualTransfers.length,state.manualTransfers[0].source,state.manualTransfers[0].destination,state.manualTransfers[0].amount,state.entries.length,state.expenses.length]),[1,2,3,4200,0,1]);
   // Reviewing the second leg must only link the already-created transfer.
   await openRow('other-leg','transfer');
   await page.locator('#bank-identify-other').selectOption('2');
   page.once('dialog',d=>d.accept());await page.locator('#bank-identify-submit').click();
   await page.waitForFunction(()=>!bankBusy&&window.links===3);
   assert.deepEqual(await page.evaluate(()=>[window.saves,state.manualTransfers.length,state.entries.length,state.expenses.length]),[2,1,0,1]);
   assert.deepEqual(await page.evaluate(()=>bankData.items[0].transactions.filter(t=>t.reconciliation).map(t=>t.reconciliation.kind)),['expense','transfer','transfer']);
   assert.equal(await page.locator('[data-tx="pending"][data-bank-identify]').count(),0);
   await page.waitForFunction(()=>!el('bank-identify-summary').textContent);
   assert.equal(await page.locator('#bank-identify-bill option').count(),1,'closed dialog clears account information');
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS '+width+'px explicit bill and transfer, mismatched amount/account, no duplicate, cancellation, and matching second leg');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
