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
   const row=window.testRows[user];
   if(this.mode==='read'){
     window.testReads.push(user);
     if(window.testDeferredReads)return new Promise(resolve=>window.testReadResolvers.push({user,resolve}));
     return {data:row?structuredClone(row):null,error:null};
   }
   window.testWrites.push({user,filters:this.filters,values:structuredClone(this.values)});
   if(window.testDeferredWrites)await new Promise(resolve=>{(window.testWriteResolvers??=[]).push(resolve);});
   if(window.testWriteError)return {data:null,error:{code:'NETWORK',message:'Simulated offline'}};
   if(this.mode==='insert' && row)return {data:null,error:{code:'23505'}};
   const revision=this.filters.find(([k])=>k==='updated_at');
   if(this.mode==='update' && (!row || (revision && revision[1]!==row.updated_at)))return {data:null,error:null};
   window.testRows[user]={data:structuredClone(this.values.data),updated_at:this.values.updated_at};
   return {data:{updated_at:this.values.updated_at},error:null};
 }
};}};window.supabase={createClient(){return window.testClient;}};
</script>`);
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER?{executablePath:process.env.TEST_BROWSER}:{})});
 let passed=0;
 const makePage=async()=>{const p=await browser.newPage();await configureAssets(p);p.on('pageerror',e=>{throw e;});await loadTestPage(p,withTestBase(html));return p;};
 try{
   let p=await makePage();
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
   await p.evaluate(()=>{testRows.A.data=structuredClone(cloudInFlight);cloudFailed=false;void cloudFlush();});
   await p.waitForFunction(()=>!cloudWriting && !cloudInFlight && !cloudFailed);
   assert.deepEqual(await p.evaluate(()=>testRows.A.data.accounts),['Saved','Unsaved'],'lost success response must be safely recognized on retry');passed++;
   await p.evaluate(()=>{testWriteError=true;save(addBucket(state,'Offline'));});
   await p.waitForFunction(()=>cloudFailed && !cloudWriting);
   assert.deepEqual(await p.evaluate(()=>({saved:testRows.A.data.accounts,local:state.accounts})),{saved:['Saved','Unsaved'],local:['Saved','Unsaved','Offline']},'network failure must retain pending edits');passed++;await p.close();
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
