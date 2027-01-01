const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const api='http://127.0.0.1:54321';
const cli=path.join(__dirname,'node_modules','supabase','dist','supabase.js');
const status=spawnSync(process.execPath,[cli,'status','-o','json','--workdir',__dirname],{encoding:'utf8',windowsHide:true});
if(status.status!==0){console.error('Supabase local no está disponible. Inicia Docker y ejecuta supabase start desde local-tests.');process.exit(1);}
let config;try{config=JSON.parse(status.stdout);}catch{throw Error('No se pudo leer el estado local sin exponer claves.');}
assert.equal(config.API_URL,api,'Only the local test API is allowed');
const key=config.ANON_KEY || config.PUBLISHABLE_KEY;
assert.ok(key,'Missing local public key');
const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const sdkUrl=source.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]+)"><\/script>/)?.[1];
assert.ok(sdkUrl,'Missing Supabase SDK URL');
const sdkSource=process.env.TEST_SUPABASE_SDK ? fs.readFileSync(process.env.TEST_SUPABASE_SDK) : null;
const model={};vm.createContext(model);vm.runInContext(source.split('<script>')[1].split('const el =')[0]+';this.empty=initial();',model);
const empty=JSON.parse(JSON.stringify(model.empty));
const legacyData=data=>{
  const legacy={...data,version:1};
  delete legacy.bills;
  delete legacy.billHistory;
  return legacy;
};
let checks=0;
async function request(route,{token=key,method='GET',body,prefer}={}){
  const url=new URL(route,api);assert.equal(url.origin,api);
  const response=await fetch(url,{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body?JSON.stringify(body):undefined});
  const text=await response.text();return {ok:response.ok,status:response.status,data:text?JSON.parse(text):null};
}
async function createUser(){
  const email='test-'+randomUUID()+'@example.invalid',password=randomUUID()+'aA!7';
  const signup=await request('/auth/v1/signup',{method:'POST',body:{email,password}});
  assert.ok(signup.ok && signup.data.access_token,'Local signup must return a session');
  return {id:signup.data.user.id,token:signup.data.access_token,email,password};
}
const rows='/rest/v1/mara_money_data';
const read=async user=>{const r=await request(rows+'?user_id=eq.'+user.id+'&select=*',{token:user.token});assert.ok(r.ok);return r.data[0];};
const financialData=({syncWriteId,...data})=>data;
(async()=>{
 const a=await createUser(),b=await createUser();checks++;
 for(const [user,data] of [[a,legacyData(empty)],[b,empty]]){
   const r=await request(rows,{token:user.token,method:'POST',body:{user_id:user.id,data,updated_at:'2026-12-01T00:00:00.000Z'}});assert.ok(r.ok,'own insert');
 }checks++;
 const foreign=await request(rows+'?user_id=eq.'+a.id+'&select=*',{token:b.token});assert.deepEqual(foreign.data,[]);checks++;
 const changeOther=await request(rows+'?user_id=eq.'+a.id,{token:b.token,method:'PATCH',body:{data:{foreign:true}},prefer:'return=representation'});assert.ok(changeOther.ok);assert.deepEqual(changeOther.data,[]);assert.deepEqual((await read(a)).data,legacyData(empty));checks++;
 const hijack=await request(rows+'?user_id=eq.'+a.id,{token:a.token,method:'PATCH',body:{user_id:b.id}});assert.equal(hijack.ok,false);assert.equal(hijack.data.code,'42501');checks++;
 const anon=await request(rows+'?select=*');assert.ok(!anon.ok || anon.data.length===0);checks++;
 const saved=await read(a);
 const one=await request(rows+'?user_id=eq.'+a.id+'&updated_at=eq.'+encodeURIComponent(saved.updated_at),{token:a.token,method:'PATCH',body:{data:legacyData(empty),updated_at:'2026-12-02T00:00:00.000Z'},prefer:'return=representation'});assert.equal(one.data.length,1);
 assert.equal(one.data[0].data.version,1,'Legacy rows remain writable by old clients before upgrade');
 const stale=await request(rows+'?user_id=eq.'+a.id+'&updated_at=eq.'+encodeURIComponent(saved.updated_at),{token:a.token,method:'PATCH',body:{data:{stale:true},updated_at:'2026-12-03T00:00:00.000Z'},prefer:'return=representation'});assert.deepEqual(stale.data,[]);assert.deepEqual((await read(a)).data,legacyData(empty));checks++;
 // Serve a memory-only copy, replacing exactly the cloud endpoint and public key.
 const html=source.replace(/const cloudUrl = '[^']+';/,"const cloudUrl = '"+api+"';").replace(/const cloudPublicKey = '[^']+';/,"const cloudPublicKey = '"+key+"';");
 assert.ok(!html.includes('qkasvabnygwlfqagafqd.supabase.co'));
 const server=http.createServer((req,res)=>{
   const asset=new URL(req.url,'http://127.0.0.1').pathname.slice(1);
   const assetType=asset==='academic.css'?'text/css'
     : /^images\/[a-z]+\.png$/.test(asset)?'image/png'
     : /^fonts\/[a-z]+\.woff2$/.test(asset)?'font/woff2':null;
   if(assetType){
     res.setHeader('Content-Type',assetType);res.end(fs.readFileSync(path.join(__dirname,'..',asset)));return;
   }
   res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 let browser;
 try{
   browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
   const page=await browser.newPage();
   const errors=[];
   const app='http://127.0.0.1:'+server.address().port;
   const signIn=async(device,user)=>{
     device.on('pageerror',error=>errors.push(error.message));
     await device.route('**/*',route=>{
       const requestUrl=route.request().url();
       const url=new URL(requestUrl);
       if(sdkSource && requestUrl===sdkUrl)return route.fulfill({body:sdkSource,contentType:'text/javascript'});
       if([api,app].includes(url.origin) || requestUrl===sdkUrl)return route.continue();
       return route.abort();
     });
     await device.goto(app);
     await device.locator('#cloud-email').fill(user.email);
     await device.locator('#cloud-password').fill(user.password);
     await device.locator('#cloud-signin').click();
     try{await device.waitForFunction(()=>ready);}
     catch(error){throw Error('El inicio de sesión local no completó: '+await device.locator('#cloud-state').innerText(),{cause:error});}
   };
   const synced=(device=page)=>device.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight && !cloudFailed);
   const navigate=async(hash,device=page)=>{
     const selector='.primary-nav a[href="#'+hash+'"]';
     await device.locator(selector).click();
     await device.waitForURL(url=>url.hash==='#'+hash);
     await device.locator(selector+'[aria-current="page"]').waitFor();
   };
   const downloadText=async(button,device=page)=>{
     const pending=device.waitForEvent('download');
     await device.locator(button).click();
     return fs.readFileSync(await (await pending).path(),'utf8');
   };
   const observeMoneyWrites=()=>{
     const methods=[];
     const observe=request=>{
       const url=new URL(request.url());
       const method=request.method();
       if(url.origin===api && url.pathname===rows && !['GET','HEAD','OPTIONS'].includes(method)){
         methods.push(method);
       }
     };
     page.on('request',observe);
     return {methods,stop:()=>page.off('request',observe)};
   };
   await signIn(page,a);
   assert.equal(await page.evaluate(()=>state.accounts.length),0);checks++;
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('#bank-account-name').fill('Bucket ficticio');await page.locator('#bank-account-add').click();
   await synced();
   const accountOnly=(await read(a)).data;
   assert.equal(accountOnly.accounts[0],'Bucket ficticio');
   assert.equal(accountOnly.version,1,'A legacy account without a calendar remains writable by old clients');checks++;
   await page.locator('#bank-account-name').fill('Ahorros');await page.locator('#bank-account-add').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   await page.locator('[data-manage-bucket="1"]').click();
   assert.equal(await page.locator('#bank-choice').inputValue(),'1');
   await page.locator('#bank-new-name').fill('Ahorros de prueba');await page.locator('#bank-rate').fill('25');await page.locator('#bank-rate-target').selectOption('0');
   await page.locator('#edit-bank button[type=submit]').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   assert.deepEqual((await read(a)).data.rates,[7500,2500]);assert.equal((await read(a)).data.accounts[1],'Ahorros de prueba');checks++;
   const scheduled=(await read(a)).data;scheduled.nextRates=[7000,3000];
   const scheduledWrite=await request(rows+'?user_id=eq.'+a.id,{token:a.token,method:'PATCH',body:{data:scheduled,updated_at:new Date().toISOString()}});assert.ok(scheduledWrite.ok);
   await page.reload();await page.waitForFunction(()=>ready);await page.locator('.primary-nav a[href="#preferences-title"]').click();
   assert.equal(await page.locator('.rate').nth(0).inputValue(),'70');
   await page.locator('.rate').nth(0).fill('65');await page.locator('.rate').nth(1).fill('35');await page.locator('#save-settings').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   const configured=(await read(a)).data;assert.deepEqual(configured.rates,[7500,2500]);assert.deepEqual(configured.nextRates,[6500,3500]);checks++;
   await page.locator('#open-goal-plan').click();await page.locator('#goal-income').fill('1000');await page.locator('#goal-income-cadence').selectOption('weekly');
   await page.locator('#goal-purpose-0').fill('Hogar de ejemplo');await page.locator('#goal-amount-0').fill('440');await page.locator('#goal-cadence-0').selectOption('biweekly');
   await page.locator('.goal-external-fields').first().locator('summary').click();await page.locator('#goal-external-0').fill('400');await page.locator('#goal-external-cadence-0').selectOption('biweekly');await page.locator('#goal-budget-0').fill('800');await page.locator('#goal-budget-cadence-0').selectOption('biweekly');
   await page.locator('#goal-purpose-1').fill('Ahorro de ejemplo');await page.locator('#goal-remainder').selectOption('1');await page.locator('#goal-plan-form button[type=submit]').click();
   assert.equal((await read(a)).data.goalPlan,null,'a proposal must not write');checks++;
   await page.locator('#apply-goal-plan').click();await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   const withGoals=(await read(a)).data;assert.deepEqual(withGoals.rates,[7500,2500]);assert.deepEqual(withGoals.nextRates,[2200,7800]);assert.equal(withGoals.goalPlan.income,100000);assert.equal((await read(b)).data.goalPlan,null);checks++;
   await page.reload();await page.waitForFunction(()=>ready);await page.locator('.primary-nav a[href="#preferences-title"]').click();await page.locator('#open-goal-plan').click();
   assert.equal(await page.locator('#goal-income').inputValue(),'1000.00');assert.equal(await page.locator('#goal-external-0').inputValue(),'400.00');await page.locator('#close-goal-plan').click();checks++;
   await page.locator('.primary-nav a[href="#operations-title"]').click();
   await page.locator('#amount').fill('400');await page.locator('#source').selectOption('0');await page.locator('#income-allocation').selectOption('direct');await page.locator('#save-entry').click();await synced();
   assert.deepEqual((await read(a)).data.entries.at(-1).rates,[10000,0]);assert.equal((await read(a)).data.goalPlan.income,100000);checks++;
   await page.locator('#amount').fill('100');
   await page.locator('#source').selectOption('1');
   await page.locator('#save-entry').click();
   await synced();
   assert.deepEqual((await read(a)).data.entries.at(-1).parts,[2200,7800]);checks++;
   await page.locator('#transfers button[data-entry-index]').click();
   await synced();
   const completed=(await read(a)).data.entries.at(-1);
   assert.equal(completed.done[0],true);
   assert.match(completed.completedOn[0],/^\d{4}-\d{2}-\d{2}$/);
   assert.equal(await page.locator('#transfers button[data-entry-index]').count(),0);checks++;
   await page.locator('#expense-account').selectOption('0');
   await page.locator('#expense-amount').fill('16.25');
   await page.locator('#expense-note').fill('Compra ficticia');
   await page.locator('#expense-category').selectOption('Comida y supermercado');
   await page.locator('#save-expense').click();
   await synced();
   assert.equal((await read(a)).data.expenses[0].amount,1625);checks++;
   await page.locator('#manual-source').selectOption('0');
   await page.locator('#manual-destination').selectOption('1');
   await page.locator('#manual-amount').fill('12');
   await page.locator('#manual-note').fill('Traslado ficticio');
   await page.locator('#save-manual-transfer').click();
   await synced();
   assert.equal((await read(a)).data.manualTransfers[0].amount,1200);checks++;
   await page.locator('#couple-savings-account').selectOption('1');
   await page.locator('#couple-savings-label').fill('Fondo ficticio');
   await page.locator('#couple-savings-form button').click();
   await synced();
   assert.deepEqual((await read(a)).data.coupleSavings,{account:1,label:'Fondo ficticio'});checks++;
   for(const [kind,amount,note] of [
     ['contribution','300','Aporte ficticio'],
     ['shared','100','Gasto compartido ficticio'],
     ['deposit','40','Reserva ficticia']
   ]){
     await page.locator('#couple-kind').selectOption(kind);
     await page.locator('#couple-amount').fill(amount);
     await page.locator('#couple-note').fill(note);
     await page.locator('#couple-save').click();
     await synced();
   }
   assert.equal((await read(a)).data.coupleFinances.length,3);
   assert.match(await page.locator('#couple-balances').innerText(),/\$210\.00/);
   assert.match(await page.locator('#couple-savings-balances').innerText(),/\$40\.00/);
   assert.match(await page.locator('#couple-budget').innerText(),/Aportación de otra persona/);checks++;
   page.once('dialog',dialog=>dialog.accept('Corrección ficticia'));
   await page.locator('[data-couple-reverse="1"]').click();
   await synced();
   assert.equal((await read(a)).data.coupleFinances.at(-1).reverses,1);
   assert.match(await page.locator('#couple-balances').innerText(),/\$260\.00/);checks++;
   await navigate('tracking-title');
   await page.locator('#card-editor > summary').click();
   await page.locator('#card-form input[name=label]').fill('Tarjeta ficticia');
   await page.locator('#card-form input[name=opening]').fill('100');
   await page.locator('#card-form input[name=limit]').fill('500');
   await page.locator('#card-form button[type=submit]').click();
   await synced();
   assert.equal((await read(a)).data.creditCards[0].limit,50000);checks++;
   for(const [kind,amount] of [['purchase','30'],['payment','25']]){
     await page.locator('[data-card-kind='+kind+']').click();
     assert.equal(await page.locator('#card-movement-form select[name=kind]').inputValue(),kind);
     await page.locator('#card-movement-form input[name=amount]').fill(amount);
     await page.locator('#card-movement-form button[type=submit]').click();
     await synced();
   }
   assert.deepEqual((await read(a)).data.creditCards[0].movements.map(({kind,amount})=>[kind,amount]),[['purchase',3000],['payment',2500]]);
   assert.match(await page.locator('#card-budget-debt').innerText(),/\$105\.00/);checks++;
   assert.match(await page.locator('#projection-result').innerText(),/Bucket ficticio/);
   assert.match(await page.locator('#expenses').innerText(),/Compra ficticia/);
   await page.locator('#report-scope').selectOption('active');
   const activeCsv=await downloadText('#download-report');
   assert.match(activeCsv,/Compra ficticia/);
   assert.equal((activeCsv.match(/Traslado ficticio/g)||[]).length,1);
   assert.match(activeCsv,/Fecha en que se marcó completada/);checks++;
   await navigate('operations-title');
   await page.locator('#opening-form').evaluate(e=>{e.closest('details').open=true;});
   await page.locator('#opening-1').fill('20');await page.locator('#save-opening').click();
   await page.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   await page.locator('[data-manage-bucket="1"]').click();await page.locator('#delete-bank').click();
   await page.locator('#confirm-delete-bank').click();
   assert.match(await page.locator('#bank-modal-status').innerText(),/Retira primero el saldo reservado/);
   assert.equal((await read(a)).data.removedAccounts,undefined);checks++;
   await page.keyboard.press('Escape');
   await page.locator('#couple-kind').selectOption('withdrawal');
   await page.locator('#couple-bank').selectOption('1');
   await page.locator('#couple-amount').fill('40');
   await page.locator('#couple-note').fill('Retiro ficticio');
   await page.locator('#couple-save').click();
   await synced();
   assert.equal((await read(a)).data.coupleFinances.at(-1).kind,'withdrawal');checks++;
   await page.locator('[data-manage-bucket="1"]').click();await page.locator('#delete-bank').click();
   await page.locator('#confirm-delete-bank').click();await synced();
   const afterDelete=(await read(a)).data;assert.deepEqual(afterDelete.removedAccounts,[1]);assert.deepEqual(afterDelete.rates,[10000,0]);
   assert.equal(afterDelete.manualTransfers.at(-1).amount,11000);assert.equal(afterDelete.manualTransfers.at(-1).destination,0);assert.equal(await page.locator('[data-manage-bucket]').count(),1);checks++;
   await page.locator('#bank-account-name').fill('Ahorros de prueba');
   await page.locator('#bank-account-add').click();
   await synced();
   const reused=(await read(a)).data;
   assert.equal(reused.accounts[1],reused.accounts[2]);
   assert.deepEqual(reused.removedAccounts,[1]);
   assert.equal(await page.locator('[data-manage-bucket="2"]').count(),1);checks++;
   await page.locator('.primary-nav a[href="#tracking-title"]').click();await page.locator('#report-scope').selectOption('historical');
   const csv=await downloadText('#download-report');
   assert.match(csv,/Ahorros de prueba \(eliminada\)/);assert.match(csv,/ID cuenta origen/);checks++;
   await navigate('operations-title');
   assert.equal(await page.locator('#bill-calendar').isVisible(),false);
   await navigate('calendar-title');
   assert.equal(await page.locator('#bill-calendar').isVisible(),true);
   assert.equal(await page.locator('#account-balances').isVisible(),false);
   assert.equal(await page.locator('#bill-form').isVisible(),false);
   const addBill=async({name,category,amount,account='',frequency,due})=>{
     await page.locator('#bill-editor > summary').click();
     await page.locator('#bill-name').fill(name);
     await page.locator('#bill-category').fill(category);
     await page.locator('#bill-amount').fill(amount);
     await page.locator('#bill-account').selectOption(account);
     await page.locator('#bill-frequency').selectOption(frequency);
     await page.locator('#bill-due').fill(due);
     await page.locator('#bill-save').click();
     await synced();
   };
   const due=await page.evaluate(()=>localDay());
   await addBill({name:'Factura ficticia',category:'Servicios de prueba',amount:'100',account:'0',frequency:'biweekly',due});
   const billBefore=(await read(a)).data;
   assert.equal(billBefore.version,2,'Saving the first bill upgrades the account format');
   assert.equal(billBefore.bills[0].amount,10000);
   assert.equal(billBefore.bills[0].category,'Servicios de prueba');
   assert.equal(billBefore.bills[0].due,due);
   assert.equal(await page.locator('#bill-form').isVisible(),false);
   assert.match(await page.locator('#bill-metric-upcoming').innerText(),/\$100\.00/);
   await page.locator('#bill-funding-details > summary').click();
   assert.match(await page.locator('#bill-funding').innerText(),/Bucket ficticio/);
   assert.deepEqual((await read(b)).data.bills,[]);checks++;
   await page.reload();await page.waitForFunction(()=>ready);
   await navigate('calendar-title');
   assert.match(await page.locator('#bill-list').innerText(),/Factura ficticia/);checks++;
   const billCheckbox=id=>page.locator('input[type="checkbox"][data-bill-pay="'+id+'"]');
   const recurring=billBefore.bills[0];
   const recurringCheckbox=billCheckbox(recurring.id);
   const beforePaymentCancel=await read(a);
   const cancelledWrites=observeMoneyWrites();
   let cancelledConfirmation=false;
   page.once('dialog',dialog=>{
     cancelledConfirmation=dialog.type()==='confirm';
     return dialog.dismiss();
   });
   await recurringCheckbox.click();
   await synced();
   cancelledWrites.stop();
   assert.ok(cancelledConfirmation);
   assert.equal(await recurringCheckbox.isChecked(),false);
   assert.deepEqual(cancelledWrites.methods,[]);
   assert.deepEqual(await read(a),beforePaymentCancel);checks++;
   const paymentConfirmations=[];
   const acceptPayment=dialog=>{
     paymentConfirmations.push({type:dialog.type(),message:dialog.message()});
     return dialog.accept();
   };
   page.on('dialog',acceptPayment);
   try{
     await recurringCheckbox.dblclick();
     await synced();
   }finally{
     page.off('dialog',acceptPayment);
   }
   assert.equal(paymentConfirmations.length,1);
   assert.equal(paymentConfirmations[0].type,'confirm');
   assert.match(paymentConfirmations[0].message,/Factura ficticia/);
   assert.equal(await recurringCheckbox.isChecked(),false);
   const afterPayment=await read(a);
   const billAfter=afterPayment.data;
   assert.equal(billAfter.bills[0].lastPaid.due,due);
   assert.equal(billAfter.billHistory.length,1);
   assert.equal(billAfter.billHistory[0].category,'Servicios de prueba');
   assert.equal(billAfter.billHistory[0].due,due);
   assert.deepEqual((await read(b)).data.billHistory,[]);
   assert.equal(billAfter.bills[0].due,await page.evaluate(day=>shiftBillDay(day,14),due));
   assert.deepEqual(billAfter.expenses,billBefore.expenses);
   assert.deepEqual(billAfter.opening,billBefore.opening);
   assert.deepEqual(billAfter.manualTransfers,billBefore.manualTransfers);
   assert.deepEqual(billAfter.entries,billBefore.entries);
   assert.match(await page.locator('#bill-metric-paid').innerText(),/\$100\.00/);
   assert.match(await page.locator('#bill-metric-upcoming').innerText(),/\$0\.00/);
   assert.deepEqual((await read(b)).data.bills,[]);checks++;
   await page.reload();await page.waitForFunction(()=>ready);
   await navigate('calendar-title');
   await page.locator('#bill-history-details > summary').click();
   const historyWrites=observeMoneyWrites();
   const paymentMonth=Number(due.slice(5,7));
   await page.locator('#bill-history-year').selectOption(due.slice(0,4));
   await page.locator('#bill-history-month').selectOption(String(paymentMonth));
   const history=await page.locator('#bill-history').innerText();
   assert.match(history,/Factura ficticia/);
   assert.match(history,/Servicios de prueba/);
   assert.match(history,/\$100\.00/);
   await page.locator('#bill-history-month').selectOption(String(paymentMonth%12+1));
   assert.doesNotMatch(await page.locator('#bill-history').innerText(),/Factura ficticia/);
   await page.locator('#bill-history-month').selectOption('');
   await page.locator('#bill-history-year').selectOption('');
   assert.match(await page.locator('#bill-history').innerText(),/Factura ficticia/);
   historyWrites.stop();
   assert.deepEqual(historyWrites.methods,[]);
   assert.deepEqual(await read(a),afterPayment);checks++;
   // Correct a real payment without touching the bank ledger.
   const otherBeforeCorrections=await read(b);
   const editHistory=page.locator('[data-history-edit="'+recurring.id+'"][data-history-due="'+due+'"]');
   const earlierPaymentDay=await page.evaluate(day=>shiftBillDay(day,-1),due);
   await editHistory.click();
   await page.locator('#bill-history-edit-day').fill(earlierPaymentDay);
   await page.locator('#bill-history-edit-amount').fill('99');
   const beforeEditCancel=await read(a);
   await page.locator('#bill-history-cancel').click();
   assert.deepEqual(await read(a),beforeEditCancel);
   await editHistory.click();
   await page.locator('#bill-history-edit-day').fill(earlierPaymentDay);
   await page.locator('#bill-history-edit-amount').fill('99');
   await page.locator('#bill-history-form button[type=submit]').click();
   await synced();
   const corrected=(await read(a)).data;
   assert.deepEqual(financialData(corrected),{
     ...financialData(billAfter),
     bills:[{...billAfter.bills[0],lastPaid:{due,day:earlierPaymentDay}}],
     billHistory:[{...billAfter.billHistory[0],day:earlierPaymentDay,amount:9900}]
   });
   await editHistory.click();
   await page.locator('#bill-history-edit-day').fill(billAfter.billHistory[0].day);
   await page.locator('#bill-history-edit-amount').fill('100');
   await page.locator('#bill-history-form button[type=submit]').click();
   await synced();checks++;
   // Simulate marking the following recurrence by mistake, then undo it.
   const nextDue=billAfter.bills[0].due;
   page.once('dialog',dialog=>dialog.accept());
   await recurringCheckbox.click();await synced();
   const withAccidentalPayment=(await read(a)).data;
   assert.deepEqual(withAccidentalPayment.billHistory.map(payment=>payment.due),[due,nextDue]);
   assert.deepEqual(withAccidentalPayment.billHistory[0],billAfter.billHistory[0]);
   assert.equal(withAccidentalPayment.bills[0].due,await page.evaluate(day=>shiftBillDay(day,14),nextDue));
   const removeHistory=page.locator('[data-history-remove="'+recurring.id+'"][data-history-due="'+nextDue+'"]');
   const beforeDeleteCancel=await read(a);
   const deleteCancelledWrites=observeMoneyWrites();
   page.once('dialog',dialog=>dialog.dismiss());
   await removeHistory.click();
   await synced();
   deleteCancelledWrites.stop();
   assert.deepEqual(deleteCancelledWrites.methods,[]);
   assert.deepEqual(await read(a),beforeDeleteCancel);
   page.once('dialog',dialog=>dialog.accept());
   await removeHistory.click();await synced();
   const undone=await read(a);
   assert.notEqual(undone.updated_at,beforeDeleteCancel.updated_at);
   assert.deepEqual(financialData(undone.data),financialData(billAfter));
   assert.deepEqual(await read(b),otherBeforeCorrections);
   assert.match(await page.locator('#bill-history-status').innerText(),/pendiente nuevamente/);checks++;
   const reloadWrites=observeMoneyWrites();
   await page.reload();await page.waitForFunction(()=>ready);
   await navigate('calendar-title');
   await page.locator('#bill-history-details > summary').click();
   await editHistory.waitFor();
   assert.equal(await removeHistory.count(),0);
   assert.equal(await recurringCheckbox.getAttribute('data-bill-due'),nextDue);
   assert.equal(await recurringCheckbox.isChecked(),false);
   await synced();
   reloadWrites.stop();
   assert.deepEqual(reloadWrites.methods,[]);
   assert.deepEqual(await read(a),undone);
   assert.deepEqual(await read(b),otherBeforeCorrections);checks++;
   // A manual frequency edit can coincide with the next date under the new rule.
   await addBill({name:'Recurrencia reprogramada ficticia',category:'Servicios de prueba',amount:'14',frequency:'weekly',due});
   const replanned=(await read(a)).data.bills.find(bill=>bill.name==='Recurrencia reprogramada ficticia');
   assert.ok(replanned);
   page.once('dialog',dialog=>dialog.accept());
   await billCheckbox(replanned.id).click();await synced();
   const paidReplanned=(await read(a)).data;
   assert.equal(paidReplanned.bills.find(bill=>bill.id===replanned.id).due,await page.evaluate(day=>shiftBillDay(day,7),due));
   assert.deepEqual(paidReplanned.billHistory.find(payment=>payment.id===replanned.id).schedule,{
     frequency:'weekly',anchor:Number(due.slice(-2))
   });
   const editSchedule=page.locator('[data-bill-edit="'+replanned.id+'"]');
   await editSchedule.click();
   await page.locator('#bill-frequency').selectOption('biweekly');
   await page.locator('#bill-due').fill(nextDue);
   await page.locator('#bill-save').click();await synced();
   const manuallyMoved=await read(a);
   const savedSchedule=manuallyMoved.data.bills.find(bill=>bill.id===replanned.id);
   assert.equal(savedSchedule.frequency,'biweekly');
   assert.equal(savedSchedule.due,nextDue);
   assert.equal(savedSchedule.scheduleChangedAfter,due);
   await page.reload();await page.waitForFunction(()=>ready);
   await navigate('calendar-title');
   await page.locator('#bill-history-details > summary').click();
   const removeReplannedPayment=page.locator('[data-history-remove="'+replanned.id+'"][data-history-due="'+due+'"]');
   page.once('dialog',dialog=>dialog.accept());
   await removeReplannedPayment.click();await synced();
   const afterReplannedRemoval=await read(a);
   assert.deepEqual(financialData(afterReplannedRemoval.data),{
     ...financialData(manuallyMoved.data),
     bills:manuallyMoved.data.bills.map(bill=>bill.id===replanned.id?{...bill,lastPaid:null}:bill),
     billHistory:manuallyMoved.data.billHistory.filter(payment=>payment.id!==replanned.id)
   });
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('[data-bill-remove="'+replanned.id+'"]').click();await synced();
   assert.deepEqual(financialData((await read(a)).data),financialData(undone.data));
   assert.deepEqual(await read(b),otherBeforeCorrections);checks++;
   assert.equal(await page.locator('#bill-category-options option[value="Servicios de prueba"]').count(),1);
   await addBill({name:'Pago único ficticio',category:'servicios de prueba',amount:'25',frequency:'once',due});
   const billWithOneTime=(await read(a)).data;
   const oneTime=billWithOneTime.bills.find(bill=>bill.name==='Pago único ficticio');
   assert.equal(oneTime.category,'Servicios de prueba');
   assert.equal(await page.locator('#bill-category-options option').count(),1);checks++;
   const pastDue=await page.evaluate(day=>shiftBillDay(day,-2),due);
   await addBill({name:'Aporte vencido ficticio',category:'Aportes de prueba',amount:'180',account:'2',frequency:'once',due:pastDue});
   const overdue=(await read(a)).data.bills.find(bill=>bill.name==='Aporte vencido ficticio');
   assert.ok(overdue);
   await page.locator('[data-bill-edit="'+overdue.id+'"]').click();
   assert.equal(await page.locator('#bill-amount').inputValue(),'180.00');
   await page.locator('#bill-amount').fill('185');
   await page.locator('#bill-save').click();
   await synced();
   const beforeControls=await read(a);
   assert.equal(beforeControls.data.bills.length,3);
   assert.equal(beforeControls.data.bills.find(bill=>bill.id===overdue.id).amount,18500);checks++;
   const tableOrder=()=>page.locator('#bill-list .bill-table tbody [data-bill-edit]').evaluateAll(
     buttons=>buttons.map(button=>button.dataset.billEdit)
   );
   assert.deepEqual(await tableOrder(),[overdue.id,oneTime.id,recurring.id]);
   const controlWrites=observeMoneyWrites();
   await page.locator('#bill-search').fill('PAGO ÚNICO');
   assert.deepEqual(await tableOrder(),[oneTime.id]);
   await page.locator('#bill-search').fill('');
   await page.locator('#bill-category-filter').selectOption({label:'Aportes de prueba'});
   assert.deepEqual(await tableOrder(),[overdue.id]);
   await page.locator('#bill-account-filter').selectOption('0');
   assert.deepEqual(await tableOrder(),[]);
   await page.locator('#bill-category-filter').selectOption('');
   assert.deepEqual(await tableOrder(),[recurring.id]);
   await page.locator('#bill-account-filter').selectOption('');
   await page.locator('#bill-filter').selectOption('overdue');
   assert.deepEqual(await tableOrder(),[overdue.id]);
   await page.locator('#bill-filter').selectOption('all');
   const sort=key=>page.locator('[data-bill-sort="'+key+'"]').click();
   await sort('due');
   assert.deepEqual(await tableOrder(),[recurring.id,oneTime.id,overdue.id]);
   await sort('amount');
   assert.deepEqual(await tableOrder(),[oneTime.id,recurring.id,overdue.id]);
   await sort('amount');
   assert.deepEqual(await tableOrder(),[overdue.id,recurring.id,oneTime.id]);
   await sort('category');
   assert.equal((await tableOrder())[0],overdue.id);
   await sort('category');
   assert.equal((await tableOrder()).at(-1),overdue.id);
   await synced();
   controlWrites.stop();
   assert.deepEqual(controlWrites.methods,[]);
   assert.deepEqual(await read(a),beforeControls);checks++;
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('[data-bill-remove="'+overdue.id+'"]').click();await synced();
   const oneTimeRow=page.locator('#bill-list tr').filter({hasText:'Pago único ficticio'});
   page.once('dialog',dialog=>dialog.accept());
   await billCheckbox(oneTime.id).click();await synced();
   assert.equal((await read(a)).data.bills.find(bill=>bill.id===oneTime.id).due,null);
   await page.locator('#bill-filter').selectOption('paid');
   assert.equal(await oneTimeRow.count(),1);
   assert.equal(await oneTimeRow.locator('input[type="checkbox"]').isChecked(),true);
   assert.equal(await oneTimeRow.locator('input[type="checkbox"]').isDisabled(),true);checks++;
   page.once('dialog',dialog=>dialog.accept());
   await oneTimeRow.locator('[data-bill-remove]').click();await synced();
   const protectedRow=await read(a);
   const calendar=protectedRow.data;
   assert.deepEqual(calendar.bills,billAfter.bills);
   assert.equal(calendar.billHistory.length,2);
   assert.ok(calendar.billHistory.some(payment=>payment.id===oneTime.id));checks++;
   const oldValues={data:legacyData(calendar),updated_at:new Date().toISOString()};
   const oldUpdate=await request(rows+'?user_id=eq.'+a.id+'&updated_at=eq.'+encodeURIComponent(protectedRow.updated_at),{
     token:a.token,method:'PATCH',body:oldValues,prefer:'return=representation'
   });
   assert.equal(oldUpdate.status,400);
   assert.equal(oldUpdate.data.code,'23514');
   assert.deepEqual(await read(a),protectedRow);checks++;
   const oldUpsert=await request(rows+'?on_conflict=user_id',{
     token:a.token,method:'POST',body:{...oldValues,user_id:a.id},prefer:'resolution=merge-duplicates,return=representation'
   });
   assert.equal(oldUpsert.status,400);
   assert.equal(oldUpsert.data.code,'23514');
   assert.deepEqual(await read(a),protectedRow);checks++;
   const incompleteCalendar=legacyData(calendar);
   incompleteCalendar.version=2;
   const malformed=await request(rows+'?user_id=eq.'+a.id,{
     token:a.token,method:'PATCH',body:{data:incompleteCalendar},prefer:'return=representation'
   });
   assert.equal(malformed.status,400);
   assert.equal(malformed.data.code,'23514');
   assert.deepEqual(await read(a),protectedRow);checks++;

   const otherBeforeNavigation=await read(b);
   const navigationWrites=observeMoneyWrites();
   for(const hash of ['operations-title','tracking-title','preferences-title','inicio','calendar-title']){
     await navigate(hash);
     assert.equal(await page.locator('#bill-calendar').isVisible(),hash==='calendar-title');
   }
   await page.evaluate(()=>{location.hash='bill-calendar';});
   await page.waitForURL(url=>url.hash==='#bill-calendar');
   await page.reload();
   await page.waitForFunction(()=>ready);
   assert.equal(await page.locator('#bill-calendar').isVisible(),true);
   assert.equal(await page.locator('#account-balances').isVisible(),false);
   assert.match(await page.locator('#bill-list').innerText(),/Factura ficticia/);
   await page.locator('#bill-history-details > summary').click();
   assert.match(await page.locator('#bill-history').innerText(),/Pago único ficticio/);
   await synced();
   navigationWrites.stop();
   assert.deepEqual(navigationWrites.methods,[]);
   assert.deepEqual(await read(a),protectedRow);
   assert.deepEqual(await read(b),otherBeforeNavigation);checks++;

   assert.equal(await page.locator('#feedback-form').count(),0);checks++;
   const beforeCancel=await read(a);
   await navigate('operations-title');
   await page.locator('#reset-balances').click();
   assert.equal(await page.locator('#reset-modal').isVisible(),true);
   await page.locator('#cancel-reset').click();
   assert.equal(await page.locator('#reset-modal').isVisible(),false);
   assert.deepEqual(await read(a),beforeCancel);checks++;
   for(const mode of ['balances','movements','all']){
     if(mode==='balances'){
       await page.locator('#reset-balances').click();
     }else{
       if(mode==='movements'){
         await navigate('preferences-title');
         await page.locator('#backup-section > summary').click();
       }
       await page.locator('#open-reset').click();
     }
     await page.locator('#reset-mode').selectOption(mode);
     const before=financialData((await read(a)).data);
     if(mode==='balances'){
       assert.equal(await page.locator('#reset-confirmation').isVisible(),false);
       const backup=JSON.parse(await downloadText('#confirm-reset'));
       assert.deepEqual(backup,before);
     }else{
       const backup=JSON.parse(await downloadText('#reset-backup'));
       assert.deepEqual(backup,before);
       await page.locator('#backup-confirmed').check();
       await page.locator('#reset-confirmation').fill('REINICIAR');
       await page.locator('#confirm-reset').click();
     }
     await synced();
     const reset=(await read(a)).data;
     if(mode==='balances'){
       assert.equal(reset.entries.length,2);
       assert.ok(reset.entries.every(entry=>entry.archived));
       assert.deepEqual(reset.opening,[0,0,0]);
       assert.deepEqual(reset.coupleFinances,before.coupleFinances);
       assert.deepEqual(reset.creditCards,before.creditCards);
     }
     if(mode==='movements'){
       assert.deepEqual(reset.accounts,before.accounts);
       for(const collection of [reset.entries,reset.expenses,reset.manualTransfers,reset.coupleFinances,reset.creditCards[0].movements])assert.deepEqual(collection,[]);
     }
     assert.deepEqual(reset.bills,mode==='all'?[]:calendar.bills);
     assert.deepEqual(reset.billHistory,mode==='all'?[]:calendar.billHistory);
     assert.deepEqual((await read(b)).data,empty);checks++;
   }
   assert.deepEqual((await read(a)).data.accounts,[]);assert.deepEqual((await read(b)).data,empty);checks++;
   const login=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:a.email,password:a.password}});assert.ok(login.ok && login.data.access_token);checks++;
   await navigate('operations-title');
   const addAccount=async(device,name)=>{
     await device.locator('#bank-account-name').fill(name);
     await device.locator('#bank-account-add').click();
   };
   const savedStatus=device=>device.waitForFunction(()=>/Guardado en la nube/.test(el('cloud-sync-state').textContent));
   const restRoute=api+rows+'?**';
   let blockWrites=true;
   let releaseWrite;
   const delayedWrite=new Promise(resolve=>{releaseWrite=resolve;});
   await page.route(restRoute,async route=>{
     if(route.request().method()==='GET')return route.continue();
     await delayedWrite;
     return blockWrites ? route.abort('internetdisconnected') : route.continue();
   });
   await addAccount(page,'Pendiente tras recarga');
   try{
     assert.match(await page.locator('#cloud-sync-state').innerText(),/Pendiente de sincronización/);
     assert.deepEqual((await read(a)).data.accounts,[]);
   }finally{releaseWrite();}
   await page.waitForFunction(()=>/Error de sincronización/.test(el('cloud-sync-state').textContent));
   checks++;
   await page.reload();
   await page.waitForFunction(()=>/Error de sincronización/.test(el('cloud-sync-state').textContent));
   assert.deepEqual(await page.evaluate(()=>state.accounts),['Pendiente tras recarga']);
   assert.deepEqual((await read(a)).data.accounts,[]);
   blockWrites=false;
   await page.locator('#cloud-sync-link').click();
   await page.locator('#cloud-retry').click();
   await savedStatus(page);
   assert.deepEqual((await read(a)).data.accounts,['Pendiente tras recarga']);checks++;
   await page.unroute(restRoute);
   await navigate('operations-title');

   const otherDevice=await browser.newPage();
   await signIn(otherDevice,a);
   await navigate('operations-title',otherDevice);
   await addAccount(page,'Guardado en el primer dispositivo');
   await savedStatus(page);
   await addAccount(otherDevice,'Borrador en el segundo dispositivo');
   const waitConflict=()=>otherDevice.waitForFunction(()=>/Conflicto de sincronización/.test(el('cloud-sync-state').textContent));
   await waitConflict();
   const expectedAccounts=['Pendiente tras recarga','Guardado en el primer dispositivo'];
   assert.deepEqual((await read(a)).data.accounts,expectedAccounts);checks++;
   await otherDevice.reload();
   await waitConflict();
   assert.deepEqual((await read(a)).data.accounts,expectedAccounts);
   await otherDevice.locator('#cloud-sync-link').click();
   const localDraft=JSON.parse(await downloadText('#cloud-draft-export',otherDevice));
   assert.deepEqual(localDraft.accounts,['Pendiente tras recarga','Borrador en el segundo dispositivo']);checks++;
   otherDevice.once('dialog',dialog=>dialog.accept());
   await otherDevice.locator('#cloud-draft-discard').click();
   await savedStatus(otherDevice);
   assert.deepEqual(await otherDevice.evaluate(()=>state.accounts),expectedAccounts);
   assert.deepEqual((await read(a)).data.accounts,expectedAccounts);
   assert.deepEqual((await read(b)).data,empty);checks++;

   const previewUser=await createUser();
   const previewPlan={
     ...empty,version:1,bills:[{
       id:'preview-bill',name:'Responsabilidad de la versión de prueba',amount:1500,
       account:null,frequency:'monthly',due,anchor:Number(due.slice(-2)),lastPaid:null,
       category:'Categoría ficticia'
     }],billHistory:[
       {id:'preview-old-payment',name:'Pago de enero 2023',category:'Categoría ficticia',account:null,amount:1250,due:'2023-01-15',day:'2023-01-15'},
       {id:'preview-new-payment',name:'Pago de enero 2024',category:'Categoría ficticia',account:null,amount:1800,due:'2024-01-15',day:'2024-01-15'}
     ]
   };
   const previewInsert=await request(rows,{token:previewUser.token,method:'POST',body:{user_id:previewUser.id,data:previewPlan}});
   assert.ok(previewInsert.ok);
   const previewRow=await read(previewUser);
   const overwrittenPreview=await request(rows+'?on_conflict=user_id',{
     token:previewUser.token,method:'POST',body:{user_id:previewUser.id,data:legacyData(previewPlan)},
     prefer:'resolution=merge-duplicates,return=representation'
   });
   assert.equal(overwrittenPreview.status,400);
   assert.equal(overwrittenPreview.data.code,'23514');
   assert.deepEqual(await read(previewUser),previewRow);checks++;
   const previewPage=await browser.newPage();
   await signIn(previewPage,previewUser);
   await navigate('calendar-title',previewPage);
   assert.match(await previewPage.locator('#bill-list').innerText(),/Responsabilidad de la versión de prueba/);
   await previewPage.locator('#bill-history-details > summary').click();
   await previewPage.locator('#bill-history-month').selectOption('1');
   for(const [year,other,amount] of [['2023','2024','12.50'],['2024','2023','18.00']]){
     await previewPage.locator('#bill-history-year').selectOption(year);
     const filtered=await previewPage.locator('#bill-history').innerText();
     assert.ok(filtered.includes('Pago de enero '+year));
     assert.ok(!filtered.includes('Pago de enero '+other));
     assert.ok((await previewPage.locator('#bill-history-total').innerText()).includes('$'+amount));
   }
   await previewPage.locator('#bill-history-year').selectOption('');
   const january=await previewPage.locator('#bill-history').innerText();
   assert.match(january,/Pago de enero 2023/);
   assert.match(january,/Pago de enero 2024/);
   assert.match(await previewPage.locator('#bill-history-total').innerText(),/\$30\.50/);
   assert.deepEqual(await read(previewUser),previewRow);checks++;
   await navigate('operations-title',previewPage);
   await addAccount(previewPage,'Bucket de la versión de prueba');
   await savedStatus(previewPage);
   const upgradedPreview=(await read(previewUser)).data;
   assert.equal(upgradedPreview.version,2);
   assert.deepEqual(upgradedPreview.bills,previewPlan.bills);
   assert.deepEqual(upgradedPreview.billHistory,previewPlan.billHistory);checks++;
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
 console.log(JSON.stringify({status:'PASS',localIntegrationChecks:checks,endpoint:api,production:'never contacted'},null,2));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
