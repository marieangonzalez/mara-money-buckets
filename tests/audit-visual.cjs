'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 let checks=0;
 try{
  for(const width of [320,390,430,768,1440]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await configureAssets(page,{fonts:true});
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.evaluate(()=>{
    const data=extendAccounts(initial(),['Pagos de ejemplo','Ahorros de ejemplo']);
    data.rates=[7000,3000];data.opening=[50000,20000];
    data.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['responsibilities','savings'].map((role,account)=>({account,role,target:[80000,40000][account],protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    data.expenses=[{day:localDay(),amount:500,account:0,note:'Gasto ficticio',category:'Otros'}];
    data.bills=[{id:'visual-payment',name:'Responsabilidad de ejemplo',account:0,amount:10000,frequency:'once',due:localDay(),anchor:1,lastPaid:null}];
    state=validate(data);cloudUser={id:'visual-fixture',email:'fixture@example.invalid'};cloudUnlock();
    bankAccess={epoch:cloudEpoch,user:cloudUser.id};
    const stamp=new Date().toISOString();
    renderBank({items:[{id:'visual-bank',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[500,200].map((value,bucket)=>({bucket,bucketName:data.accounts[bucket],account_id:'visual-'+bucket,type:'depository',balances:{current:value,available:value,iso_currency_code:'USD'}})),transactions:[]}]});
   });
   await page.locator('#learning-help').click();await page.locator('#learning-toggle').click();
   await page.evaluate(()=>document.fonts.ready);
   const before=await page.evaluate(()=>JSON.stringify(state));
   assert.equal(await page.title(),'Mara Money');checks++;
   for(const route of ['inicio','account-balances','planning-tools-title','banking-title','reports-home','daily-section','income','spending','report-section','session-section','backup-section','smart-business','smart-payroll','smart-ivu-section','calendar-title']){
    await page.evaluate(route=>{location.hash=route;showView();},route);
    await page.locator('#'+route).waitFor({state:'visible'});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'viewport '+width+' '+route);checks++;
    if(route==='planning-tools-title'){
     assert.equal(await page.locator('#planner-home h3').count(),3);checks++;
    }
    if(route==='banking-title'){
     await page.locator('#bank-balance-review>summary').click();
     assert.equal(await page.locator('.bank-balance-review-row').count(),2);checks++;
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
    }
    if(route==='account-balances'){
     const card=page.locator('.bucket-card').first();
     const collapsed=await card.boundingBox();
     assert.equal(await card.locator('.bucket-reserve-mini').isVisible(),false);checks++;
     assert.equal(await card.locator('.bucket-status').first().isVisible(),true);checks++;
     await card.locator('.bucket-card-details>summary').click();
     assert.equal(await card.locator('.bucket-reserve-mini').isVisible(),true);checks++;
     assert.ok((await card.boundingBox()).height>collapsed.height+44);checks++;
     await card.locator('.bucket-card-details>summary').click();
    }
    if(route==='daily-section'){
     assert.equal(await page.locator('#expenses input, #expenses select, #expenses button').count(),0);checks++;
    }
    if(route==='income'){
     await page.locator('#source').selectOption('0');
     await page.locator('#amount').fill('100');
     assert.match(await page.locator('#preview').innerText(),/70\.00/);checks++;
    }
    if(route==='calendar-title'){
     const button=page.locator('#bill-list [data-bill-pay="visual-payment"]');
     assert.equal(await button.innerText(),'Anotar pago');
     const box=await button.boundingBox();assert.ok(box.height>=44&&box.x>=0&&box.x+box.width<=width);checks+=2;
     if(width<=430){
      const nav=await page.locator('#mobile-nav').boundingBox();
      assert.ok(box.y+box.height<=nav.y,'First payment is fully visible above mobile navigation');checks++;
     }
    }
    if(process.env.VISUAL_OUTPUT){
     fs.mkdirSync(process.env.VISUAL_OUTPUT,{recursive:true});
     await page.screenshot({path:path.join(process.env.VISUAL_OUTPUT,width+'-'+route+'.png')});
    }
   }
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'visual browsing must preserve financial state');checks++;
   assert.deepEqual(errors,[]);checks++;
   await page.close();
  }
  console.log(JSON.stringify({status:'PASS',checks,widths:[320,390,430,768,1440],data:'isolated fixtures; all external requests blocked'}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
