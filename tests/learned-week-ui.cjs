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
   const model=await page.evaluate(()=>{
    const day=localDay(),d=extendAccounts(initial(),['Trabajo ejemplo','Pagos ejemplo','Personal ejemplo','Dinero ajeno','IVU ejemplo']);
    d.rates=[10000,0,0,0,0];d.opening=[0,0,0,0,0];
    d.smartFinance={version:1,profiles:['independent'],jurisdiction:'PR',horizon:30,rules:['income','responsibilities','personal','managed','ivu'].map((role,account)=>({account,role,target:null,protected:0,priority:50})),overflow:null,tax:{year:2026,income:0,social:0,medicare:0,paid:0,reserved:0,periods:12}};
    const make=(offset,amount,source=0,extra={})=>({day:shiftBillDay(day,offset),amount,source,rates:[...d.rates],parts:[amount,0,0,0,0],done:[false,false,false,false,false],...extra});
    d.entries=[make(-28,30000),make(-25,30000),make(-21,40000),make(-18,40000),make(-14,50000),make(-11,50000),make(-7,150000),make(-4,150000)];
    const historyWithoutExtras=JSON.parse(JSON.stringify(d)),before=JSON.stringify(d);
    const learned=learnedIncomeWeek(d,day);
    const extras={...d,entries:[...d.entries,make(-20,900000,0,{archived:true}),make(-19,1000000,3,{external:true}),make(-20,900000,4),make(0,900000),make(1,900000),make(-29,900000),make(-21,11500,0,{ivu:{account:4,amount:1500}})]};
    const protectedEstimate=learnedIncomeWeek(extras,day);
    const sparse=learnedIncomeWeek({...d,entries:d.entries.slice(0,4)},day);
    const unchanged=JSON.stringify(d)===before;
    state=validate(historyWithoutExtras);cloudUser={id:'learned-week-fixture',email:'fixture@example.invalid'};cloudUnlock();
    window.fixtureRequests=0;bankRequest=async()=>{window.fixtureRequests++;throw Error('No live banking in this test');};
    history.replaceState(null,'','#inicio');showView();renderSmartDashboard();
    return {learned,protectedEstimate,sparse,unchanged};
   });
   assert.equal(model.learned.status,'estimate');assert.equal(model.learned.amount,80000,'Lower median of four periods, not the exceptional week');assert.equal(model.learned.weekdays.length,2,'Days learned from at least three weeks');
   assert.equal(model.protectedEstimate.amount,90000,'Only net own income changes the estimate');
   assert.equal(model.sparse.status,'learning');assert.equal(model.unchanged,true);
   const before=await page.evaluate(()=>JSON.stringify(state));
   assert.equal(await page.locator('#simple-week-estimate').isVisible(),false,'forecast is hidden until requested');
   await page.locator('#home-summary .home-details > summary').click();
   assert.match(await page.locator('#simple-week-estimate').innerText(),/800\.00/);
   assert.match(await page.locator('#simple-week-learning').innerText(),/no dinero que tengas hoy/);
   assert.equal(await page.locator('#simple-free').innerText(),'Por verificar','Forecast cannot increase spendable cash without current bank balances');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
   await page.locator(width<701?'#mobile-more':'#desktop-more').click();
   await page.locator('#mara-assistant-open').click();
   await page.locator('.mara-more-questions summary').click();
   await page.locator('[data-mara-question="¿Cuánto podría cobrar esta semana?"]').click();
   assert.match(await page.locator('#mara-assistant-answer').innerText(),/800\.00/);
   assert.match(await page.locator('#mara-assistant-answer').innerText(),/No es dinero disponible/);
   await page.keyboard.press('Escape');
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Learning and questions cannot save or transfer money');
   await page.evaluate(()=>{
    const day=localDay(),due=shiftBillDay(day,4);
    state=validate({...state,rates:[2500,5000,2500,0,0],bills:[{id:'later',name:'Pago prueba',account:1,amount:30000,due,frequency:'once',anchor:Number(due.slice(8)),lastPaid:null}]});
    bankAccess={epoch:cloudEpoch,user:cloudUser.id};
    const stamp=new Date(Date.now()-60001).toISOString();
    renderBank({items:[{id:'example',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[0,1,2,4].map(i=>({bucket:i,bucketName:state.accounts[i],account_id:'a'+i,type:'depository',balances:{current:0,available:0,iso_currency_code:'USD'}})),transactions:[]}]});
    history.replaceState(null,'','#home-income-pace');showView();renderSmartDashboard();
   });
   assert.match(await page.locator('#pace-week-estimate').innerText(),/800\.00/);
   assert.match(await page.locator('#pace-daily-target').innerText(),/600\.00/);
   assert.match(await page.locator('#pace-result').innerText(),/Aprendido de tus últimas 4 semanas/);
   assert.match(await page.locator('#pace-result .pace-metric-grid').first().innerText(),/100\.00/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'forecast fits mobile');
   if(width===390&&process.env.PACE_PREVIEW)await page.screenshot({path:process.env.PACE_PREVIEW});
   const scenario=await page.evaluate(()=>{
    const saved=state,day=localDay(),pace=learnedIncomePace(state,day),bank=redistributionBankContext();
    const projected=incomePaceProjection(state,day,pace,bank);
    const verified=incomePaceProjection(state,day,{...pace,daily:projected.target.daily},bank);
    const timing=incomePaceProjection({...state,bills:state.bills.map(b=>({...b,due:shiftBillDay(day,3),anchor:Number(shiftBillDay(day,3).slice(8))}))},day,pace,bank);
    const allocation=incomePaceProjection({...state,rates:[7500,0,2500,0,0]},day,pace,bank);
    const debt=incomePaceProjection({...state,creditCards:[{label:'Ejemplo',opening:2000,movements:[]}]},day,pace,bank);
    const overlap=incomePaceProjection({...state,creditCards:[{label:'Ejemplo',opening:2000,movements:[]}],bills:state.bills.map(b=>({...b,name:'Tarjeta ejemplo'}))},day,pace,bank);
    return {projected,verified,timing,allocation,debt,overlap,unchanged:state===saved};
   });
   assert.equal(scenario.projected.target.status,'target');
   assert.equal(scenario.verified.projected,0,'the suggested daily target is checked by the simulator');
   assert.equal(scenario.timing.target.status,'timing','payment before same-day income cannot be cured by more later income');
   assert.equal(scenario.allocation.target.status,'allocation','zero allocation means higher earnings alone do not solve the deficit');
   assert.equal(scenario.debt.target.status,'timing','existing debt is protected now');
   assert.equal(scenario.overlap.status,'cardReview','avoid duplicate card obligations');
   assert.ok(scenario.unchanged);
   await page.evaluate(()=>{history.replaceState(null,'','#inicio');showView();});

   await page.evaluate(()=>{
    const day=localDay();
    state=validate({...state,rates:[10000,0,0,0,0],bills:[{id:'forecast-bill',name:'Pago ejemplo',account:1,amount:150000,due:day,frequency:'once',anchor:Number(day.slice(8)),lastPaid:null}]});
    bankAccess={epoch:cloudEpoch,user:cloudUser.id};
    const stamp=new Date(Date.now()-60001).toISOString();
    renderBank({items:[{id:'example',status:'connected',balance_synced_at:stamp,transactions_synced_at:stamp,accounts:[0,1,2,4].map(i=>({bucket:i,bucketName:state.accounts[i],account_id:'a'+i,type:'depository',balances:{current:0,available:0,iso_currency_code:'USD'}})),transactions:[]}]});
   });
   assert.match(await page.locator('#simple-week-warning').innerText(),/al menos.*700\.00/);
   assert.equal(await page.locator('#simple-free').innerText(),'Por verificar','Do not treat learned income as cash when bills are unpaid');
   await page.evaluate(()=>{state=validate({...state,entries:[]});renderSmartDashboard();});
   assert.equal(await page.locator('#simple-week-estimate').count(),0);
   assert.match(await page.locator('#simple-week-learning').innerText(),/Necesito|necesito más cobros/);
   assert.equal(await page.evaluate(()=>window.fixtureRequests),0);
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS: '+width+'px income history, no forecast added to cash, private assistant, and insufficient-history handling');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
