'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {configureAssets,withTestBase,loadTestPage}=require('../test-assets.cjs');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'../local-tests/node_modules/playwright');
(async()=>{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch({headless:true});
  try{for(const width of [320,390,430,1280]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await configureAssets(page);
   await loadTestPage(page,withTestBase(fs.readFileSync('index.html','utf8')));
   await page.locator('#cloud-form').waitFor({state:'visible'});
   assert.equal(await page.locator('#cloud-email').getAttribute('type'),'email');
   assert.equal(await page.locator('#cloud-password').getAttribute('type'),'password');
   for(const id of ['cloud-signin','cloud-signup']){assert.equal(await page.locator('#'+id).isVisible(),true);assert.ok((await page.locator('#'+id).boundingBox()).height>=44);}
   assert.equal(await page.locator('#mobile-nav').isHidden(),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'login fits the viewport');
   await page.evaluate(()=>{
    const d=extendAccounts(initial(),['Cuenta ficticia','Reserva ficticia']);d.rates=[7000,3000];d.opening=[50000,20000];
    d.expenses=[{day:localDay(),amount:500,account:0,note:'Gasto ficticio',category:'Otros'}];
    state=validate(d);cloudUser={id:'session-help-fixture',email:'fixture@example.invalid'};cloudUnlock();
    window.exports=[];window.signouts=[];window.bankRequests=0;
    downloadFile=(contents,type,filename)=>window.exports.push({contents,type,filename});
    cloudClient={auth:{signOut:async options=>{window.signouts.push(options.scope);return {error:null};}}};
    bankRequest=async()=>{window.bankRequests++;throw Error('Read-only session UI must not call the bank');};
   });
   const before=await page.evaluate(()=>JSON.stringify(state)),prefBefore=await page.evaluate(()=>localStorage.getItem(learningKey(cloudUser.id)));
   assert.equal(await page.locator('#learning-tip').isVisible(),false);
   for(const route of ['income','spending','calendar-title','session-section','backup-section']){
    await page.evaluate(route=>{history.replaceState(null,'','#'+route);showView({});},route);
    assert.equal(await page.locator('#learning-tip').isVisible(),false,'Navigation never opens the help overlay');
   }
   assert.equal(await page.evaluate(()=>localStorage.getItem(learningKey(cloudUser.id))),prefBefore,'Passive help notices do not rewrite preferences');
   assert.equal(await page.locator('#backup-section #cloud-signout, #session-section #backup, #session-section #open-reset').count(),0);
   assert.equal(await page.locator('#backup').isVisible(),false);assert.equal(await page.locator('#open-reset').isVisible(),false);
   await page.locator('#export').click();
   assert.deepEqual(await page.evaluate(()=>JSON.parse(window.exports[0].contents)),JSON.parse(before));
   await page.locator('#backup-restore>summary').click();assert.equal(await page.locator('#backup').isVisible(),true);
   page.once('dialog',async dialog=>{assert.match(dialog.message(),/Reemplazar los registros/);await dialog.dismiss();});
   await page.locator('#backup').setInputFiles({name:'fixture-backup.json',mimeType:'application/json',buffer:Buffer.from(before)});
   await page.waitForFunction(()=>el('backup').value==='');
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before,'Cancelling restore preserves records');
   await page.locator('#backup-maintenance>summary').click();await page.locator('#open-reset').click();
   assert.equal(await page.locator('#reset-modal').isVisible(),true);await page.locator('#cancel-reset').click();
   assert.equal(await page.evaluate(()=>window.exports.length),1,'Opening or cancelling reset does not download or reset');
   await page.locator('#settings-subnav a[href="#session-section"]').click();
   await page.locator('#session-section').waitFor({state:'visible'});
   assert.equal(await page.locator('#cloud-user').isVisible(),true);assert.equal(await page.locator('#cloud-signout').isVisible(),true);
   await page.locator('#learning-help').click();assert.equal(await page.locator('#learning-tip').isVisible(),true);
   await page.keyboard.press('Escape');assert.equal(await page.locator('#learning-tip').isVisible(),false);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'learning-help');
   await page.evaluate(()=>{history.replaceState(null,'','#income');showView({});});
   assert.equal(await page.locator('#learning-tip').isVisible(),false);await page.locator('#learning-help').click();
   await page.locator('#amount').fill('23');assert.equal(await page.locator('#learning-tip').isVisible(),false);assert.equal(await page.locator('#amount').inputValue(),'23');
   await page.locator('#learning-help').click();await page.locator('#learning-toggle').click();
   assert.equal(await page.evaluate(()=>learningPrefs.enabled),false);assert.equal(await page.locator('#learning-tip').isVisible(),false);
   await page.evaluate(()=>{history.replaceState(null,'','#spending');showView({});});
   assert.equal(await page.locator('#learning-help').getAttribute('data-tip-available'),'false');
   await page.locator('#learning-help').click();assert.equal(await page.locator('#learning-tip').isVisible(),true,'Help remains available when notices are silent');
   await page.locator('#learning-close').click();
   await page.evaluate(()=>{
    cloudPending=structuredClone(state);cloudFailed=true;persistCloudDraft(null,cloudPending);
    el('cloud-draft-export').hidden=false;el('cloud-draft-discard').hidden=false;el('cloud-retry').hidden=false;
    cloudMessage('Error de sincronización',true,'Borrador ficticio conservado.');
   });
   await page.locator('#cloud-sync-link').click();assert.equal(await page.evaluate(()=>location.hash),'#session-section');
   await page.locator('#session-section').waitFor({state:'visible'});
   assert.equal(await page.locator('#cloud-draft-export').isVisible(),true);
   page.once('dialog',async dialog=>{assert.match(dialog.message(),/Descartar este borrador/);await dialog.dismiss();});await page.locator('#cloud-draft-discard').click();
   assert.equal(await page.evaluate(()=>listCloudDrafts(cloudUser.id).length),1,'Cancelling discard preserves the draft');
   page.once('dialog',async dialog=>{assert.match(dialog.message(),/cambios pendientes/);await dialog.dismiss();});await page.locator('#cloud-signout').click();
   assert.deepEqual(await page.evaluate(()=>window.signouts),[],'Pending-data sign-out still requires confirmation');
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
   await page.evaluate(()=>{cloudPending=null;cloudFailed=false;});await page.locator('#cloud-signout').click();
   assert.deepEqual(await page.evaluate(()=>window.signouts),['local'],'Sign-out remains limited to the current browser');
   assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);assert.equal(await page.evaluate(()=>window.bankRequests),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.evaluate(()=>cloudLock());assert.equal(await page.locator('#cloud-user').textContent(),'');assert.equal(await page.locator('#learning-tip').isVisible(),false);assert.equal(await page.locator('#backup-maintenance').getAttribute('open'),null);
   assert.deepEqual(errors,[]);await page.close();console.log(name+' '+width+' session, backup and quiet-help checks passed');
  }}finally{await browser.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
