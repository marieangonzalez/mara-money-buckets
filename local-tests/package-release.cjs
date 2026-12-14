'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||'release-preview');
assert.ok(!fs.existsSync(out),'Output directory must be new');
const allowed=['index.html','manifest.webmanifest','images/app-icon.svg','images/app-icon-180.png','images/app-icon-192.png','images/app-icon-512.png','academic.css','smart-dashboard.css','smart-finance.js','bank-reconciliation-draft.mjs','smart-finance-preview.html','smart-finance-preview.js','images/ahorros.png','images/finanzas.png','images/gastos.png','images/ingresos.png','fonts/DynaPuff-OFL.txt','fonts/Quicksand-OFL.txt','fonts/dynapuff.woff2','fonts/quicksand.woff2'];
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.match(html,/const bankProductionEnabled\s*=\s*false/);
assert.doesNotMatch(html,/const bankProductionEnabled\s*=\s*true/);
assert.match(html,/bankAccess\.connect===true/);
assert.match(html,/data\.pilot_connect===true&&data\.pilot_read_only!==true/);
assert.match(html,/bankAccess\?\.user===cloudUser\.id&&bankAccess\?\.epoch===cloudEpoch/);
for(const relative of allowed){
 const source=path.join(root,relative);
 assert.ok(fs.lstatSync(source).isFile(),'Not a regular asset: '+relative);
 const dest=path.join(out,relative);
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
}
// Verify the complete output tree, not only the entries in the checksum list.
function filesIn(dir,prefix=''){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const rel=prefix+e.name;
  if(e.isDirectory())return filesIn(path.join(dir,e.name),rel+'/');
  assert.ok(e.isFile(),'Unexpected non-file asset: '+rel);
  return [rel];
 });
}
assert.deepEqual(filesIn(out).sort(),[...allowed].sort(),'Packaged files must exactly match the public allowlist');
const manifest=allowed.sort().map(name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(out,name))).digest('hex')+'  '+name);
fs.writeFileSync(path.join(out,'SHA256SUMS.txt'),manifest.join('\n')+'\n',{flag:'wx'});
assert.deepEqual(filesIn(out).sort(),[...allowed,'SHA256SUMS.txt'].sort(),'Unexpected release package contents');
console.log('PASS: '+allowed.length+' explicitly allowed static files; global banking disabled; authenticated pilot capability required. No tests, database dumps, migrations, .env or server files included.');
