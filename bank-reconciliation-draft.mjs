// Read-only handoff from a reviewed bank transaction to a financial form.
// Never records a movement or changes bank review status.
export function bankDraft(item, transactionId, money) {
  if (item?.status !== 'connected') throw Error('Connection unavailable');
  const t = item.transactions?.find(row => row.transaction_id === transactionId);
  if (!t || t.pending || t.removed || t.recorded || ['existing','ignore','changed','recorded'].includes(t.decision)) throw Error('Transaction unavailable');
  if (t.iso_currency_code !== 'USD' || typeof t.amount !== 'number' || !Number.isFinite(t.amount)) throw Error('Unsupported currency or amount');
  const amount = Math.round(Math.abs(t.amount) * 100);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000 || Math.abs(Math.abs(t.amount)*100-amount)>0.000001) throw Error('Invalid amount');
  if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw Error('Invalid date');
  const date = new Date(t.date+'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==t.date) throw Error('Invalid date');
  const a = item.accounts?.find(row => row.account_id === t.account_id);
  const i = a?.bucket;
  if (!Number.isInteger(i) || i<0 || i>=money.accounts.length || money.removedAccounts?.includes(i) || money.accounts[i]!==a.bucketName) throw Error('Relink bucket');
  const same = r => !r.archived && r.amount===amount && Math.abs(Date.parse(r.day)-date.getTime())<=3*86400000;
  const possibleDuplicate = Boolean(money.expenses?.some(r=>same(r)&&r.account===i) || money.entries?.some(r=>same(r)&&(r.source===i||r.parts?.[i]===amount)) || money.manualTransfers?.some(r=>same(r)&&(r.source===i||r.destination===i)));
  return Object.freeze({itemId:item.id,transactionId:t.transaction_id,account:i,day:t.date,amount,direction:t.amount<0?'inflow':'outflow',possibleDuplicate,requiresClassification:true});
}
