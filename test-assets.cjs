const fs=require('node:fs'),path=require('node:path');
const root=__dirname;
const testOrigin=secure=>(secure?'https':'http')+'://smart-money.test/';
exports.withTestBase=(html,secure=false)=>html.replace('<head>','<head><base href="'+testOrigin(secure)+'">');
exports.loadTestPage=async(page,html,secure=false)=>{
 const url=testOrigin(secure);
 await page.route(url,route=>route.fulfill({body:html,contentType:'text/html; charset=utf-8'}));
 await page.goto(url,{waitUntil:'load'});
};
exports.configureAssets=async(page,{fonts=false}={})=>{
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='smart-money.test'){
   const asset=url.pathname.slice(1);
   const type=['academic.css','smart-dashboard.css'].includes(asset)?'text/css'
    : ['smart-finance.js','bank-reconciliation-draft.mjs'].includes(asset)?'application/javascript'
    : /^images\/[a-z]+\.png$/.test(asset)?'image/png'
    : /^fonts\/(dynapuff|quicksand)\.woff2$/.test(asset)?'font/woff2':null;
   if(type){
    const file=path.join(root,asset);if(fs.existsSync(file))return route.fulfill({body:fs.readFileSync(file),contentType:type});
   }
  }
  // Tests never contact production or any CDN.
  return route.abort();
 });
};
