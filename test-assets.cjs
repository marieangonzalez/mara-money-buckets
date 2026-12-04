const fs=require('node:fs'),path=require('node:path');
const root=__dirname;
exports.withTestBase=html=>html.replace('<head>','<head><base href="http://smart-money.test/">');
exports.loadTestPage=async(page,html)=>{
 await page.route('http://smart-money.test/',route=>route.fulfill({body:html,contentType:'text/html; charset=utf-8'}));
 await page.goto('http://smart-money.test/',{waitUntil:'load'});
};
exports.configureAssets=async(page,{fonts=false}={})=>{
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='smart-money.test'){
   const asset=url.pathname.slice(1);
   if(asset==='academic.css' || /^images\/[a-z]+\.png$/.test(asset)){
    const file=path.join(root,asset);if(fs.existsSync(file))return route.fulfill({body:fs.readFileSync(file),contentType:asset.endsWith('.css')?'text/css':'image/png'});
   }
  }
  if(fonts && ['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.continue();
  if(fonts && url.hostname==='cdn.jsdelivr.net' && url.pathname.endsWith('.css'))return route.continue();
  return route.abort();
 });
};
