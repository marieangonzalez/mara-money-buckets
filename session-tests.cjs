const fs=require('node:fs');
const assert=require('node:assert/strict');
const {configureAssets,withTestBase,loadTestPage}=require('./test-assets.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/cdn.jsdelivr.net[^>]*><\/script>/,`<script>
window.testRows={};window.testReads=[];window.testWrites=[];window.testDeferredReads=false;window.testReadResolvers=[];
window.testClient={auth:{onAuthStateChange(callback){window.testAuth=callback;},getSession(){return new Promise(resolve=>window.testSession=resolve);}},
from(table){if(table!=='mara_money_data')throw Error('unexpected table');return {
 mode:'read',filters:[],select(){return this;},eq(k,v){this.filters.push([k,v]);return this;},is(k,v){return this.eq(k,v);},
 update(values){this.mode='update';this.values=values;return this;},insert(values){this.mode='insert';this.values=values;return this;},
 async maybeSingle(){
   const user=this.filters.find(([k])=>k==='user_id')?.[1] ?? this.values?.user_id;
   if(this.mode==='read'){
     const row=window.testRows[user];
     window.testReads.push(user);
     if(window.testDeferredReads)return new Promise(resolve=>window.testReadResolvers.push({user,resolve}));
     return {data:row?structuredClone(row):null,error:null};
   }
   window.testWrites.push({user,filters:this.filters,values:structuredClone(this.values)});
   if(window.testDeferredWrites)await new Promise(resolve=>{(window.testWriteResolvers??=[]).push(resolve);});
   if(window.testWriteError)return {data:null,error:{code:'NETWORK',message:'Simulated offline'}};
   const row=window.testRows[user];
   if(this.mode==='insert' && row)return {data:null,error:{code:'23505'}};
   const revision=this.filters.find(([k])=>k==='updated_at');
   if(this.mode==='update' && (!row || (revision && revision[1]!==row.updated_at)))return {data:null,error:null};
   window.testRows[user]={data:structuredClone(this.values.data),updated_at:this.values.updated_at};
   if(window.testLoseResponse)return {data:null,error:{code:'NETWORK',message:'Lost response'}};
   return {data:{updated_at:this.values.updated_at},error:null};
 }
};}};window.supabase={createClient(){return window.testClient;}};
</script>`);
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 let passed=0;
 const makePage=async(context=browser)=>{const p=await context.newPage();await configureAssets(p);p.on('pageerror',e=>{throw e;});await loadTestPage(p,withTestBase(html));return p;};
 try{
   let p=await makePage();
   await p.evaluate(()=>testSession({data:{session:{user:{id:'new',email:'fixture@example.invalid'}}},error:null}));
   await p.waitForFunction(()=>ready&&el('welcome-modal').open);
   assert.equal(await p.evaluate(()=>testWrites.length),0,'Opening onboarding must never write');
   await p.locator('#welcome-next').click();
   assert.match(await p.locator('#welcome-message').innerText(),/Selecciona/);
   await p.locator('#welcome-profile-independent').check();
   await p.locator('#welcome-next').click();
   await p.locator('#welcome-jurisdiction').fill('Puerto Rico');
   await p.locator('#welcome-next').click();
   await p.locator('#welcome-finish').click();
   await p.waitForFunction(()=>!cloudWriting&&!cloudPending&&!!testRows.new);
   assert.deepEqual(await p.evaluate(()=>({profiles:testRows.new.data.smartFinance.profiles,accounts:testRows.new.data.accounts,entries:testRows.new.data.entries,open:el('welcome-modal').open})),{profiles:['independent'],accounts:[],entries:[],open:false},'Onboarding saves profile without creating accounts or movements by default');passed++;
   await p.evaluate(()=>testAuth('SIGNED_IN',{user:{id:'existing'}}));
   await p.waitForFunction(()=>ready&&cloudUser.id==='existing'&&el('welcome-modal').open);
   await p.locator('#welcome-skip').click();
   assert.equal(await p.evaluate(()=>testWrites.filter(w=>w.user==='existing').length),0,'Skip does not save data');passed++;
   await p.evaluate(()=>{testRows.saved={data:addBucket(initial(),'Existing bucket'),updated_at:'2026-12-01T00:00:00.000Z'};testAuth('SIGNED_IN',{user:{id:'saved'}});});
   await p.waitForFunction(()=>ready&&cloudUser.id==='saved');
   assert.equal(await p.locator('#welcome-modal').evaluate(e=>e.open),false,'Existing financial data skips onboarding');passed++;
   await p.close();
   p=await makePage();
   await p.evaluate(()=>{const user={id:'A',email:'a@example.invalid'};testAuth('SIGNED_IN',{user});testSession({data:{session:{user}},error:null});});
   await p.waitForTimeout(30);
   assert.equal(await p.evaluate(()=>testReads.length),1,'initial session and SIGNED_IN must load once');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>{testAuth('SIGNED_IN',{user:{id:'A'}});testAuth('SIGNED_OUT',null);testSession({data:{session:{user:{id:'A'}}},error:null});});
   await p.waitForTimeout(30);
   assert.deepEqual(await p.evaluate(()=>({reads:testReads.length,user:cloudUser,ready})),{reads:0,user:null,ready:false},'sign-out must invalidate queued sign-in and initial session');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>{testAuth('SIGNED_IN',{user:{id:'A'}});testAuth('SIGNED_IN',{user:{id:'B'}});testSession({data:{session:null},error:null});});
   await p.waitForTimeout(30);
   assert.deepEqual(await p.evaluate(()=>testReads),['B'],'only latest queued sign-in may load');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>{testDeferredReads=true;testAuth('SIGNED_IN',{user:{id:'A'}});});
   await p.waitForFunction(()=>testReadResolvers.length===1);
   await p.evaluate(()=>testAuth('SIGNED_IN',{user:{id:'B'}}));
   await p.waitForFunction(()=>testReadResolvers.length===2);
   await p.evaluate(()=>{testReadResolvers[1].resolve({data:{data:addBucket(initial(),'B only'),updated_at:'2026-12-01T00:00:00Z'},error:null});});
   await p.waitForFunction(()=>ready && cloudUser.id==='B');
   await p.evaluate(()=>testReadResolvers[0].resolve({data:{data:addBucket(initial(),'A private'),updated_at:'2026-12-01T00:00:00Z'},error:null}));
   await p.waitForTimeout(20);
   assert.deepEqual(await p.evaluate(()=>state.accounts),['B only'],'late previous-user response must not replace current state');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>{testRows.A={data:addBucket(initial(),'Saved'),updated_at:'2026-12-01T00:00:00.000Z'};testSession({data:{session:{user:{id:'A'}}},error:null});});
   await p.waitForFunction(()=>ready);
   await p.evaluate(()=>{cloudRevision='2026-11-01T00:00:00.000Z';save(addBucket(state,'Unsaved'));});
   await p.waitForFunction(()=>cloudFailed && !cloudWriting);
   assert.deepEqual(await p.evaluate(()=>({saved:testRows.A.data.accounts,local:state.accounts,pending:!!cloudInFlight})),{saved:['Saved'],local:['Saved','Unsaved'],pending:true},'revision conflict must preserve both cloud data and local pending edits');passed++;
   await p.evaluate(()=>{testRows.A.data={...structuredClone(cloudInFlight),syncWriteId:cloudAttempt};cloudFailed=false;void cloudFlush();});
   await p.waitForFunction(()=>!cloudWriting && !cloudInFlight && !cloudFailed);
   assert.deepEqual(await p.evaluate(()=>testRows.A.data.accounts),['Saved','Unsaved'],'lost success response must be safely recognized on retry');passed++;
   await p.evaluate(()=>{testWriteError=true;save(addBucket(state,'Offline'));});
   await p.waitForFunction(()=>cloudFailed && !cloudWriting);
   assert.deepEqual(await p.evaluate(()=>({saved:testRows.A.data.accounts,local:state.accounts})),{saved:['Saved','Unsaved'],local:['Saved','Unsaved','Offline']},'network failure must retain pending edits');passed++;
   await p.evaluate(()=>{
     save(addBucket(state,'Still offline'));
     testWriteError=false;
     window.dispatchEvent(new Event('online'));
   });
   await p.waitForFunction(()=>!cloudFailed && !cloudWriting && !cloudPending);
   assert.deepEqual(await p.evaluate(()=>testRows.A.data.accounts),['Saved','Unsaved','Offline','Still offline'],
     'reconnecting automatically synchronizes all offline edits');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>testSession({data:{session:{user:{id:'A'}}},error:null}));
   await p.waitForFunction(()=>ready);
   await p.evaluate(()=>{
     testDeferredWrites=true;
     testLoseResponse=true;
     save(addBucket(state,'Accepted without response'));
     save(addBucket(state,'Queued during request'));
     testWriteResolvers[0]();
   });
   await p.waitForFunction(()=>cloudFailed && !cloudWriting);
   const accepted=await p.evaluate(()=>testRows.A);
   await p.reload();
   await p.evaluate(row=>{
     testRows.A=row;
     testSession({data:{session:{user:{id:'B'}}},error:null});
   },accepted);
   await p.waitForFunction(()=>ready && cloudUser.id==='B');
   assert.deepEqual(await p.evaluate(()=>({accounts:state.accounts,drafts:listCloudDrafts('B').length,writes:testWrites.length})),
     {accounts:[],drafts:0,writes:0},'another account must not see or submit the draft');passed++;
   await p.evaluate(()=>testAuth('SIGNED_IN',{user:{id:'A'}}));
   await p.waitForFunction(()=>ready && cloudUser.id==='A' && el('cloud-sync-state').textContent.includes('Guardado'));
   assert.deepEqual(await p.evaluate(()=>({accounts:testRows.A.data.accounts,drafts:listCloudDrafts('A').length,attempts:testWrites.length})),
     {accounts:['Accepted without response','Queued during request'],drafts:0,attempts:2},
     'reload must recognize the acknowledged request and sync the newer draft exactly once');passed++;await p.close();

   const context=await browser.newContext();
   p=await makePage(context);
   const tab=await makePage(context);
   for (const device of [p,tab]) {
     await device.evaluate(()=>testSession({data:{session:{user:{id:'A'}}},error:null}));
     // The second tab opens before the first tab writes.
     await device.waitForFunction(()=>ready);
   }
   for (const [device,label] of [[p,'First tab'],[tab,'Second tab']]) {
     await device.evaluate(name=>{testWriteError=true;save(addBucket(state,name));},label);
     await device.waitForFunction(()=>cloudFailed && !cloudWriting);
   }
   assert.deepEqual(await p.evaluate(()=>listCloudDrafts('A')
     .map(id=>JSON.parse(localStorage.getItem(id)).inFlight.accounts[0]).sort()),['First tab','Second tab'],
     'independent tabs keep separate drafts for the same account');passed++;await context.close();

   p=await makePage();
   await p.evaluate(()=>testSession({data:{session:{user:{id:'A'}}},error:null}));
   await p.waitForFunction(()=>ready);
   await p.evaluate(()=>{
     testRows.A={data:addBucket(initial(),'Same data, different writer'),updated_at:'2026-12-01T00:00:00Z'};
     save(addBucket(state,'Same data, different writer'));
   });
   await p.waitForFunction(()=>cloudConflict);
   assert.deepEqual(await p.evaluate(()=>({visible:!el('cloud-draft-export').hidden,count:listCloudDrafts('A').length})),
     {visible:true,count:1},'identical data from another writer is still a conflict');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>testSession({data:{session:{user:{id:'A'}}},error:null}));
   await p.waitForFunction(()=>ready);
   assert.deepEqual(await p.evaluate(()=>{
     Storage.prototype.setItem=()=>{throw new DOMException('Simulated quota','QuotaExceededError');};
     const saved=save(addBucket(state,'Insufficient browser storage'));
     return {saved,accounts:state.accounts,writes:testWrites.length};
   }),{saved:false,accounts:[],writes:0},'an edit without a durable draft must not be accepted or sent');passed++;await p.close();

   p=await makePage();
   const compatibility=await p.evaluate(()=>{
     const legacy=addBucket(initial(),'Cuenta ficticia');
     delete legacy.bills;
     delete legacy.billHistory;
     const bill={id:'account-bill',name:'Internet ficticio',category:'Servicios',amount:2500,account:0,
       frequency:'monthly',due:'2027-01-31',anchor:31,lastPaid:null};
     const payment=billPaymentRecord(bill,'2027-01-30');
     const current=validate({...legacy,bills:[payBill(bill,payment.day)],billHistory:[payment]});
     const sameAccount=restoreBackup(legacy,current);
     const renamedAccount=restoreBackup({...legacy,accounts:['Otra cuenta']},current);
     let incompleteRejected=false;
     try { validate({...legacy,version:2,bills:[]}); } catch { incompleteRejected=true; }
     return {
       upgrade:current.version,
       preserved:[sameAccount.bills[0].account,sameAccount.billHistory[0].account],
       detached:[renamedAccount.bills[0].account,renamedAccount.billHistory[0].account],
       resetVersion:resetState(current,'all').version,incompleteRejected
     };
   });
   assert.deepEqual(compatibility,{upgrade:2,preserved:[0,0],detached:[null,null],resetVersion:2,incompleteRejected:true},
     'old backups preserve the calendar and the protected format');passed++;await p.close();

   p=await makePage();
   await p.evaluate(()=>{testRows.A={data:addBucket(initial(),'A saved'),updated_at:'2026-12-01T00:00:00.000Z'};testRows.B={data:addBucket(initial(),'B saved'),updated_at:'2026-12-02T00:00:00.000Z'};testSession({data:{session:{user:{id:'A'}}},error:null});});
   await p.waitForFunction(()=>ready);
   await p.evaluate(()=>{testDeferredWrites=true;save(addBucket(state,'A pending'));});
   await p.waitForFunction(()=>testWriteResolvers?.length===1);
   await p.evaluate(()=>testAuth('SIGNED_IN',{user:{id:'B'}}));
   await p.waitForFunction(()=>ready && cloudUser.id==='B');
   await p.evaluate(()=>{save(addBucket(state,'B pending'));testDeferredWrites=false;testWriteResolvers[0]();});
   await p.waitForFunction(()=>!cloudWriting && !cloudPending && !cloudInFlight);
   assert.deepEqual(await p.evaluate(()=>({user:cloudUser.id,local:state.accounts,a:testRows.A.data.accounts,b:testRows.B.data.accounts,failed:cloudFailed})),{user:'B',local:['B saved','B pending'],a:['A saved','A pending'],b:['B saved','B pending'],failed:false},'previous-user write completion must not overwrite current session or lose its pending write');passed++;await p.close();
   console.log(JSON.stringify({status:'PASS',sessionAndSyncChecks:passed,network:'blocked',backend:'in-memory simulation; not a live RLS test'},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
