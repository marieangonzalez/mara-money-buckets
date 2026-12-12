'use strict';
(() => {
const $=id=>document.getElementById(id);
const money=c=>new Intl.NumberFormat('es-PR',{style:'currency',currency:'USD'}).format(c/100);
function cents(el,allowNegative=false){if(el.value.trim()===''||!el.checkValidity())throw Error('Revisa los importes y fechas.');const n=Number(el.value);if(!Number.isFinite(n)||(!allowNegative&&n<0))throw Error('Importe inválido.');return Math.round(n*100);}
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function field(label,type,value,options={}){const l=node('label',label),e=document.createElement('input');e.type=type;e.value=value;Object.assign(e,options);l.append(e);return {label:l,input:e};}
let next=0;const accounts=[],bills=[];
const profiles={employee:'Prioriza vencimientos según los días de cobro y retenciones.',independent:'Anticipa días de bajos ingresos, gastos y contribuciones por cuenta propia.',business:'Separa gastos operacionales, reservas y retiros del propietario.',company:'Incluye nómina, proveedores y obligaciones patronales en tus compromisos.',mixed:'Organiza fuentes de ingreso distintas y evita contar transferencias como ingresos.',family:'Separa fondos propios, responsabilidades compartidas y aportaciones de terceros.'};
function profile(){ $('profile-note').textContent=profiles[$('profile').value];}
$('profile').addEventListener('change',profile);profile();
function syncOptions(){for(const id of ['overflow','bill-account']){const e=$(id),old=e.value;e.replaceChildren();if(id==='overflow'){const o=node('option','Preguntar / mantener sin distribuir');o.value='';e.append(o);}for(const a of accounts.filter(a=>!a.managed.checked)){const o=node('option',a.name.value.trim()||'Cuenta');o.value=a.id;e.append(o);}if([...e.options].some(o=>o.value===old))e.value=old;}}
function addAccount(name='',rate=0,balance=0,target='',managed=false){
if(accounts.length>=100)return;const id='a'+(++next),card=node('article',undefined,'account'),title=node('h3','Cuenta '+next),grid=node('div',undefined,'grid');card.append(title,grid);
const n=field('Nombre','text',name,{maxLength:100,required:true}),r=field('Porcentaje (%)','number',rate,{min:0,max:100,step:'.01',required:true}),b=field('Balance confirmado ($)','number',balance,{min:-1000000,max:1000000,step:'.01',required:true}),t=field('Meta ($), vacío = sin límite','number',target,{min:0,max:1000000,step:'.01'}),q=field('Reserva protegida adicional ($)','number',0,{min:0,max:1000000,step:'.01',required:true}),pr=field('Prioridad (mayor = primero)','number',1,{min:0,max:100,step:1,required:true}),m=field('Fondos de terceros','checkbox','');m.input.checked=managed;
for(const f of [n,r,b,t,q,pr,m])grid.append(f.label);
const record={id,name:n.input,rate:r.input,balance:b.input,target:t.input,required:q.input,priority:pr.input,managed:m.input,card};accounts.push(record);
n.input.addEventListener('input',()=>{title.textContent=n.input.value||'Cuenta';syncOptions();renderBills();});title.textContent=name||'Cuenta';
m.input.addEventListener('change',()=>{if(m.input.checked){r.input.value=0;q.input.value=0;}r.input.disabled=q.input.disabled=m.input.checked;syncOptions();renderBills();});
r.input.disabled=q.input.disabled=managed;$('accounts').append(card);syncOptions();
}
function renderBills(){const list=$('bill-list');list.replaceChildren();for(const bill of bills){const li=node('li'),a=accounts.find(a=>a.id===bill.account);li.append(node('span',bill.name+' · '+bill.category+' · '+money(bill.amount)+' · '+bill.due+' · '+bill.frequency+' · '+(a?.name.value||'Cuenta no disponible')+(a?.managed.checked?' (excluida del cálculo propio)':'')));const del=node('button','Eliminar','secondary');del.type='button';del.addEventListener('click',()=>{bills.splice(bills.indexOf(bill),1);renderBills();});li.append(' ',del);list.append(li);}}
const localISO=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');const today=new Date();$('bill-date').value=localISO(today);const horizon=new Date(today);horizon.setDate(horizon.getDate()+30);$('horizon').value=localISO(horizon);
$('bill-form').addEventListener('submit',e=>{e.preventDefault();try{const account=$('bill-account').value;if(!accounts.some(a=>a.id===account&&!a.managed.checked))throw Error('Elige una cuenta propia.');bills.push({name:$('bill-name').value,category:$('bill-category').value,amount:cents($('bill-amount')),due:$('bill-date').value,frequency:$('bill-frequency').value,account});renderBills();$('bill-name').value='';$('bill-amount').value='';$('error').textContent='';}catch(e){$('error').textContent=e.message;}});
function tax(){try{const result=SmartFinance.reserveEstimate({annual:['tax','ss','med'].reduce((s,id)=>s+cents($(id)),0),paid:cents($('paid')),reserved:cents($('reserved')),periods:Number($('periods').value)});$('tax-result').textContent='Pendiente de reservar: '+money(result.needed)+' · Por periodo: '+money(result.perPeriod);}catch(e){$('tax-result').textContent=e.message;}}
for(const id of ['tax','ss','med','paid','reserved','periods'])$(id).addEventListener('input',tax);
function calculate(){const out=$('result');out.replaceChildren();$('error').textContent='';try{
if(!$('horizon').value||!$('horizon').checkValidity())throw Error('Selecciona un horizonte válido.');
const input=accounts.map(a=>({id:a.id,rate:cents(a.rate),balance:cents(a.balance,true),target:a.target.value===''?null:cents(a.target),required:a.managed.checked?0:cents(a.required)+bills.filter(b=>b.account===a.id&&b.due<=$('horizon').value).reduce((s,b)=>s+b.amount,0),priority:Number(a.priority.value),managed:a.managed.checked}));
const result=SmartFinance.proposeAllocation({income:cents($('income')),accounts:input,overflowId:$('overflow').value||null});
for(const r of result.rows){const a=accounts.find(a=>a.id===r.id),box=node('article',undefined,'account');box.append(node('h3',a.name.value||'Cuenta'),node('p',r.managed?'Fondos de terceros: excluidos.':'Asignación propuesta: '+money(r.allocated),'result'),node('p','Balance proyectado: '+money(r.projected)+(r.effectiveTarget===null?'':' · Meta efectiva: '+money(r.effectiveTarget)),'muted'));if(r.urgentShortfall)box.append(node('p','Faltante en compromisos: '+money(r.urgentShortfall),'error'));out.append(box);}
out.append(node('p','Excedente antes de redistribuir: '+money(result.overflowBefore)),node('p','Sin distribuir: '+money(result.retained),'result'),node('p','Propuesta solamente. No registra ingresos ni genera transferencias reales.','muted'));
}catch(e){$('error').textContent=e.message;}}
$('add-account').addEventListener('click',()=>addAccount());$('calculate').addEventListener('click',calculate);
addAccount('Responsabilidades',60,3200,3250);addAccount('Gastos personales',25,0,1000);addAccount('Ahorros',15,0,3000);addAccount('Fondos administrados',0,0,'',true);tax();calculate();
})();