'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2],m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.webmanifest'),'utf8'));
assert.equal(m.display,'standalone');assert.equal(m.start_url,'./');assert.equal(m.scope,'./');assert.equal(m.id,'/');
for(const n of [180,192,512]){
 const b=fs.readFileSync(path.join(dir,'images/app-icon-'+n+'.png'));
 assert.equal(b.subarray(1,4).toString(),'PNG');assert.equal(b.readUInt32BE(16),n);assert.equal(b.readUInt32BE(20),n);
}
for(const i of m.icons)assert.ok(fs.existsSync(path.join(dir,i.src)));
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
assert.match(html,/rel="manifest" href="manifest.webmanifest"/);assert.match(html,/apple-touch-icon/);
assert.doesNotMatch(html,/serviceWorker\.register|caches\.open/);
console.log('PASS: standalone manifest, icon dimensions, packaged assets, no new offline caching');
