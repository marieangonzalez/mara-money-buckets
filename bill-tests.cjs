const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i);return html.slice(i,j);}
const api=new Function(cut('const maxIncome =','function units(')+cut('const billPeriods=','function validateAccounts(')+';return {validateBills,validateBillHistory,billPaymentRecord,nextBillDue,payBill,billForecast,checkBillSchedule,billOccurrencesThrough,billSummary,billStatus,billRows,billHistoryRows,correctBillPayment,preserveBillScheduleCutoff};')();
const {validateBills,validateBillHistory,billPaymentRecord,nextBillDue,payBill,billForecast,checkBillSchedule,billOccurrencesThrough,billSummary,billStatus,billRows,billHistoryRows,correctBillPayment,preserveBillScheduleCutoff}=api;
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

const today='2028-02-27';
const monthBills=[
  {...base,id:'weekly',frequency:'weekly',due:'2028-02-21',amount:4000},
  {...base,id:'carry',frequency:'once',due:'2028-01-31',amount:3000},
  {...base,id:'leap',frequency:'once',due:'2028-02-29',account:1,amount:2000},
  {...base,id:'soon',frequency:'once',due:'2028-03-05',account:null,amount:1500},
  {...base,id:'later',frequency:'once',due:'2028-03-06',amount:4000}
];
const history=[
  {...payment,id:'earlier',day:'2028-02-01',due:'2028-01-31',amount:1250},
  {...payment,id:'priorYear',day:'2027-02-28',due:'2027-02-28',amount:750},
  {...payment,id:'advance',day:'2028-02-26',due:'2028-03-31',amount:2500},
  {...payment,id:'previousMonth',day:'2028-01-31',due:'2028-02-01',amount:500}
];
assert.deepEqual(billSummary(monthBills,history,[5000,99999],[1],today),{
  pending:13000,paid:3750,upcoming:7500,shortfall:8000
});
assert.deepEqual(billSummary([],[],[],[],today),{pending:0,paid:0,upcoming:0,shortfall:0});
assert.equal(billSummary(monthBills,[],[-100,99999],[1],today).shortfall,13000);
assert.equal(billSummary([monthBills[3]],[],[100000],[],'2028-03-05').upcoming,1500);

const items=[
  {...base,id:'later',due:'2028-03-06',name:'Último',amount:10000,category:'Vivienda',account:1},
  {...base,id:'today',due:today,name:'Servicio de José',amount:900,category:'Suscripción'},
  {...base,id:'overdue',due:'2028-02-25',name:'Ávila',amount:600,category:'Água',account:null},
  {...base,id:'paid',due:null,frequency:'once',category:'none',account:1},
  {...base,id:'edge',due:'2028-03-05',name:'Óptica',amount:1000},
  {...base,id:'uncat',due:'2028-04-01',name:'Árbol',amount:600,category:'',account:null}
];
const ids=(filters,sort)=>billRows(items,today,filters,sort).map(bill=>bill.id);
assert.deepEqual(items.map(item=>billStatus(item,today)),['later','soon','overdue','paid','soon','later']);
assert.deepEqual(ids(),['overdue','today','edge','later','uncat','paid']);
assert.deepEqual(ids({}, {field:'due',direction:'desc'}),['uncat','later','edge','today','overdue','paid']);
assert.deepEqual(ids({}, {field:'amount',direction:'asc'}),['overdue','uncat','today','edge','later','paid']);
assert.deepEqual(ids({}, {field:'amount',direction:'desc'}),['later','paid','edge','today','overdue','uncat']);
assert.deepEqual(ids({}, {field:'category',direction:'asc'}),['edge','uncat','overdue','paid','today','later']);
assert.deepEqual(ids({}, {field:'category',direction:'desc'}),['later','today','paid','overdue','edge','uncat']);
assert.deepEqual(ids({query:'  JOSE  '}),['today']);
assert.deepEqual(ids({query:'suscripcion',status:'soon',category:'category:Suscripción',account:'0'}),['today']);
assert.deepEqual(ids({account:'none'}),['overdue','uncat']);
assert.deepEqual(ids({category:'none'}),['edge','uncat']);
assert.deepEqual(ids({category:'category:none'}),['paid']);
assert.deepEqual(ids({status:'pending'}),['overdue','today','edge','later','uncat']);
assert.deepEqual(ids({status:'paid'}),['paid']);
assert.deepEqual(ids({status:'overdue'}),['overdue']);
assert.deepEqual(ids({status:'soon'}),['today','edge']);
assert.deepEqual(ids({status:'later'}),['later','uncat']);
assert.deepEqual(ids({query:'no existe'}),[]);
assert.deepEqual(items.map(item=>item.id),['later','today','overdue','paid','edge','uncat']);

const payments=(month,year)=>billHistoryRows(history,month,year).map(record=>record.id);
assert.deepEqual(payments('',''),['advance','earlier','previousMonth','priorYear']);
assert.deepEqual(payments('2',''),['advance','earlier','priorYear']);
assert.deepEqual(payments('','2028'),['advance','earlier','previousMonth']);
assert.deepEqual(payments('2','2028'),['advance','earlier']);
assert.deepEqual(payments('1','2027'),[]);
assert.deepEqual(history.map(record=>record.id),['earlier','priorYear','advance','previousMonth']);

const bankruptcy={...base,id:'quiebra',name:'Quiebra',due:'2026-12-09',anchor:9,amount:39000};
const dec= billPaymentRecord(bankruptcy,'2026-12-09');
const janBill=payBill(bankruptcy,'2026-12-09');
const jan= billPaymentRecord(janBill,'2026-12-09');
const febBill=payBill(janBill,'2026-12-09');
const fixture={bills:[febBill],billHistory:[dec,jan],opening:[100000],entries:[],expenses:[{amount:39000}],manualTransfers:[]};
const reverted=correctBillPayment(fixture,'quiebra','2027-01-09');
assert.equal(reverted.restored,true);
assert.deepEqual(reverted.next.bills,[janBill]);
assert.deepEqual(reverted.next.billHistory,[dec]);
assert.equal(billSummary(reverted.next.bills,reverted.next.billHistory,[61000],[],'2026-12-09').paid,39000);
assert.deepEqual(reverted.next.opening,fixture.opening);
assert.deepEqual(reverted.next.expenses,fixture.expenses);
assert.deepEqual(reverted.next.entries,fixture.entries);
assert.deepEqual(reverted.next.manualTransfers,fixture.manualTransfers);
assert.deepEqual(fixture.billHistory,[dec,jan]);
assert.deepEqual(fixture.bills,[febBill]);
const edited=correctBillPayment(fixture,'quiebra','2027-01-09',{day:'2026-12-08',amount:38000});
assert.equal(edited.billHistory[1].amount,38000);
assert.deepEqual(edited.billHistory[1].schedule,jan.schedule);
assert.equal(edited.bills[0].lastPaid.day,'2026-12-08');
assert.equal(edited.bills[0].amount,39000);
assert.equal(edited.bills[0].due,'2027-02-09');
assert.deepEqual(edited.billHistory[0],dec);
assert.throws(()=>correctBillPayment(fixture,'quiebra','2027-01-09',{day:'2026-02-30',amount:38000}));
assert.throws(()=>correctBillPayment(fixture,'quiebra','2027-01-09',{day:'2026-12-09',amount:0}));
assert.throws(()=>correctBillPayment(fixture,'quiebra','2027-03-09'));
const older=correctBillPayment(fixture,'quiebra','2026-12-09');
assert.equal(older.restored,false);
assert.deepEqual(older.next.bills,[febBill]);
assert.deepEqual(older.next.billHistory,[jan]);
const changedSchedule={...fixture,bills:[{...febBill,due:'2027-02-15',anchor:15}]};
const changedResult=correctBillPayment(changedSchedule,'quiebra','2027-01-09');
assert.equal(changedResult.restored,false);
assert.equal(changedResult.next.bills[0].due,'2027-02-15');
assert.equal(changedResult.next.bills[0].lastPaid.due,'2026-12-09');

const quarterly={...febBill,frequency:'quarterly',due:'2027-04-09'};
assert.equal(nextBillDue(quarterly,jan.due),quarterly.due);
const misaligned=correctBillPayment({...fixture,bills:[quarterly]},'quiebra',jan.due);
assert.equal(misaligned.restored,false);
assert.equal(misaligned.next.bills[0].due,quarterly.due);
assert.deepEqual(validateBillHistory([jan],1)[0].schedule,{frequency:'monthly',anchor:9});
assert.throws(()=>validateBillHistory([{...jan,schedule:{frequency:'daily',anchor:9}}],1));
assert.throws(()=>validateBillHistory([{...jan,schedule:{frequency:'monthly',anchor:32}}],1));

const legacyJan={...jan};
delete legacyJan.schedule;
assert.deepEqual(validateBillHistory([legacyJan],1),[legacyJan]);
const legacyFixture={...fixture,billHistory:[dec,legacyJan]};
assert.equal(correctBillPayment(legacyFixture,'quiebra',jan.due).restored,true);
const changedLegacy=preserveBillScheduleCutoff(quarterly,febBill);
assert.equal(changedLegacy.scheduleChangedAfter,jan.due);
assert.deepEqual(validateBills([changedLegacy],1),[changedLegacy]);
assert.throws(()=>validateBills([{...changedLegacy,scheduleChangedAfter:'2027-02-30'}],1));
assert.equal(preserveBillScheduleCutoff({...quarterly,name:'Nombre corregido'},changedLegacy).scheduleChangedAfter,jan.due);
assert.equal(preserveBillScheduleCutoff({...febBill,name:'Nombre corregido'},febBill).scheduleChangedAfter,undefined);
const blockedLegacy=correctBillPayment({...legacyFixture,bills:[changedLegacy]},'quiebra',jan.due);
assert.equal(blockedLegacy.restored,false);
assert.equal(blockedLegacy.next.bills[0].due,quarterly.due);
assert.equal(blockedLegacy.next.bills[0].lastPaid.due,dec.due);
const quarterPayment=billPaymentRecord(changedLegacy,'2027-04-09');
const paidQuarterly=payBill(changedLegacy,quarterPayment.day);
const undoneQuarterly=correctBillPayment({...legacyFixture,bills:[paidQuarterly],billHistory:[...legacyFixture.billHistory,quarterPayment]},'quiebra',quarterPayment.due);
assert.deepEqual(undoneQuarterly.next.bills,[changedLegacy]);
assert.equal(correctBillPayment(undoneQuarterly.next,'quiebra',jan.due).restored,false);

const once={...bankruptcy,id:'once',frequency:'once'};
const onceRecord=billPaymentRecord(once,'2026-12-09');
const reopened=correctBillPayment({bills:[payBill(once,'2026-12-09')],billHistory:[onceRecord]},'once',once.due);
assert.equal(reopened.restored,true);
assert.deepEqual(reopened.next.bills,[once]);
assert.deepEqual(reopened.next.billHistory,[]);
const deleted=correctBillPayment({bills:[],billHistory:[dec]},'quiebra',dec.due);
assert.equal(deleted.restored,false);
assert.deepEqual(deleted.next.bills,[]);
assert.deepEqual(deleted.next.billHistory,[]);
assert.throws(()=>correctBillPayment(reverted.next,'quiebra','2027-01-09'));
console.log('Calendar logic checks passed, including payment history corrections; no network or production data.');
