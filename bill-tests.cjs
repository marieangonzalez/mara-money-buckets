const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i);return html.slice(i,j);}
const api=new Function(cut('const maxIncome =','function units(')+cut('const billPeriods=','function validateAccounts(')+';return {validateBills,validateBillHistory,billPaymentRecord,nextBillDue,payBill,billForecast,checkBillSchedule,billOccurrencesThrough};')();
const {validateBills,validateBillHistory,billPaymentRecord,nextBillDue,payBill,billForecast,checkBillSchedule,billOccurrencesThrough}=api;
const base={id:'bill1',name:'Prueba',amount:10000,account:0,frequency:'monthly',due:'2027-01-31',anchor:31,lastPaid:null};
assert.deepEqual(validateBills(undefined,0),[]);
assert.deepEqual(validateBills([base],1),[base]);
assert.equal(nextBillDue(base),'2027-02-28');
assert.equal(nextBillDue(base,'2027-02-28'),'2027-03-31');
assert.equal(nextBillDue({...base,due:'2028-01-31'}),'2028-02-29');
assert.equal(nextBillDue({...base,frequency:'yearly',due:'2028-02-29',anchor:29}),'2029-02-28');
assert.equal(nextBillDue({...base,frequency:'weekly'}),'2027-02-07');
assert.equal(nextBillDue({...base,frequency:'biweekly'}),'2027-02-14');
assert.equal(nextBillDue({...base,frequency:'quarterly'}),'2027-04-30');
assert.deepEqual(payBill(base,'2027-01-25').lastPaid,{due:'2027-01-31',day:'2027-01-25'});
assert.equal(payBill({...base,frequency:'once'},'2027-01-31').due,null);
assert.equal(billForecast([base],[5000],[],'2027-01-01',30).shortfall,5000);
assert.equal(billForecast([base,{...base,id:'bill2'}],[15000],[],'2027-01-01',30).shortfall,5000);
assert.equal(billForecast([base],[99999],[0],'2027-01-01',30).shortfall,10000);
assert.equal(billForecast([{...base,frequency:'weekly',due:'2027-01-01'}],[0],[],'2027-01-08',14).total,40000);
assert.equal(billForecast([base],[0],[],'2027-01-01',7).total,0);
assert.equal(billForecast([{...base,amount:2999,frequency:'yearly'}],[0],[],'2027-01-01',7).monthly,250);
assert.throws(()=>validateBills([base,base],1));
assert.throws(()=>validateBills([{...base,amount:-1}],1));
assert.throws(()=>validateBills([{...base,account:1}],1));
assert.throws(()=>validateBills([{...base,due:'2027-02-30'}],1));
assert.throws(()=>validateBills([{...base,frequency:'daily'}],1));
const categorized={...base,category:'Servicios'};
assert.equal(validateBills([categorized],1)[0].category,'Servicios');
assert.equal(validateBills([{...categorized,account:null}],0)[0].account,null);
assert.deepEqual(validateBillHistory(undefined,0),[]);
const payment=billPaymentRecord(categorized,'2027-01-30');
assert.equal(validateBillHistory([payment],1)[0].category,'Servicios');
assert.equal(validateBillHistory([payment,billPaymentRecord(payBill(categorized,'2027-01-30'),'2027-02-28')],1).length,2);
assert.throws(()=>validateBillHistory([payment,payment],1));
assert.equal(billForecast([{...base,account:null}],[50000],[],'2027-01-01',30).shortfall,10000);
assert.throws(()=>payBill({...base,due:'2027-02-30'},'2027-02-28'),/Verifica el vencimiento/);
assert.throws(()=>payBill(base,'2027-02-30'),/fecha de pago/);
assert.throws(()=>checkBillSchedule({...base,due:'2027-02-30'},[]),/fecha válida/);
assert.throws(()=>checkBillSchedule(categorized,[payment]),/posterior al último vencimiento/);
assert.throws(()=>checkBillSchedule({...base,due:'2027-01-30',lastPaid:payment},[]),/posterior al último vencimiento/);
assert.doesNotThrow(()=>checkBillSchedule(payBill(categorized,'2027-01-30'),[payment]));
assert.doesNotThrow(()=>checkBillSchedule({...base,due:null,frequency:'once'},[payment]));
const frequencies=['weekly','biweekly','monthly','quarterly','yearly','once'];
const dates=['2027-01-30','2027-01-31','2027-02-27','2027-02-28','2028-02-29','2031-05-30','2199-12-31'];
for (const frequency of frequencies) {
  const schedule={...base,frequency};
  for (const end of dates) {
    let expected=0;
    for (let cursor=schedule.due; cursor && cursor<=end; cursor=nextBillDue(schedule,cursor)) expected++;
    assert.equal(billOccurrencesThrough(schedule,end),expected,frequency+' '+end);
  }
}
console.log('78 calendar logic checks passed; no network or production data.');
