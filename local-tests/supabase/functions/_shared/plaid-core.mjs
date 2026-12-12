// Pure logic shared by the Edge Function and the deterministic tests.
export async function collectSync(call, access_token, initialCursor) {
  for (let restart=0; restart<3; restart++) {
    let cursor=initialCursor, events=[];
    try {
      for (let page=0; page<100; page++) {
        const r=await call('/transactions/sync',{access_token,cursor:cursor || undefined,count:500});
        events.push(...r.added.map(t=>({kind:'upsert',t})),...r.modified.map(t=>({kind:'upsert',t})),...r.removed.map(t=>({kind:'remove',t})));
        if (r.has_more && r.next_cursor===cursor) throw Error('Stalled cursor');
        cursor=r.next_cursor;
        if (!r.has_more) return {cursor,events};
      }
      throw Error('Pagination limit; no changes committed');
    } catch(e) { if(e.code!=='TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' || restart===2) throw e; }
  }
}
export function applySync(item,result) {
  const rows=new Map((item.transactions || []).map(t=>[t.transaction_id,t]));
  for(const {kind,t} of result.events) {
    const old=rows.get(t.transaction_id);
    if(kind==='remove') { if(old) rows.set(t.transaction_id,{...old,removed:true}); continue; }
    // Changes always return to review, without touching an already recorded movement.
    const changed=old&&['account_id','amount','date','iso_currency_code','pending'].some(k=>old[k]!==t[k]);
    const decision=old?.decision==='changed'||old?.decision==='recorded'||(changed&&['linked','existing','ignore'].includes(old?.decision))?'changed':old?.decision||'review';
    rows.set(t.transaction_id,{...t,decision,recorded:old?.recorded||false,...(old?.reconciliation?{reconciliation:old.reconciliation}:{}),...(old?.reconciliationHistory?{reconciliationHistory:old.reconciliationHistory}:{})});
    if(t.pending_transaction_id && rows.has(t.pending_transaction_id)) rows.set(t.pending_transaction_id,{...rows.get(t.pending_transaction_id),removed:true});
  }
  item.transactions=[...rows.values()]; item.cursor=result.cursor;
}
export function review(item, body, money) {
 const t=item.transactions.find(t=>t.transaction_id===body.transaction_id);
 if(body.kind==='reopen'){
   if(!t||t.recorded||(!t.reconciliation&&!['existing','ignore','changed'].includes(t.decision)))throw Error('Review cannot be reopened');
   if(t.reconciliation){
     const history=t.reconciliationHistory||[];
     if(history.length>=20)throw Error('Reconciliation history limit; operator review required');
     t.reconciliationHistory=[...history,{...t.reconciliation,reopenedAt:new Date().toISOString()}];
     delete t.reconciliation;
   }
   t.decision='review';return false;
 }
 if(!t || t.removed || t.pending || t.recorded || t.reconciliation) throw Error('Transaction unavailable for recording');
 if(['ignore','existing'].includes(body.kind)) { t.decision=body.kind; return false; }
 // The redesigned format must be changed through its validated financial forms.
 if(['smartSchema','smartFinance','business','debts','subBuckets'].some(k=>Object.hasOwn(money,k)))throw Error('Smart finance import disabled: register through financial forms and mark as existing');
 const a=item.accounts.find(a=>a.account_id===t.account_id), i=a?.bucket;
 const active=n=>Number.isInteger(n) && n>=0 && n<money.accounts.length && !money.removedAccounts?.includes(n);
 if(!active(i) || money.accounts[i]!==a.bucketName) throw Error('Relink the bucket');
 if(t.iso_currency_code!=='USD') throw Error('Only USD can be recorded');
 const amount=Math.round(Math.abs(t.amount)*100), day=t.date;
 if(!Number.isSafeInteger(amount) || amount<1 || amount>100000000 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('Invalid amount or date');
 const same=r=>!r.archived && Math.abs(Date.parse(r.day)-Date.parse(day))<=3*86400000 && r.amount===amount;
 // Conservative duplicate guard also catches manual movements and the other transfer leg.
 if(money.expenses.some(r=>same(r)&&r.account===i) || money.entries.some(r=>same(r)&&(r.source===i || r.parts?.[i]===amount)) || money.manualTransfers.some(r=>same(r)&&(r.source===i || r.destination===i))) throw Error('Possible duplicate: mark as existing');
 const note=String(t.name || 'Movimiento bancario').slice(0,120);
 if([money.expenses,money.entries,money.manualTransfers].some(rows=>rows.length>=5000))throw Error('Movement capacity reached');
 if(body.kind==='expense' && t.amount>0) money.expenses.push({day,amount,account:i,note});
 else if(body.kind==='income' && t.amount<0) {
   const rates=money.accounts.map((_,n)=>n===i?10000:0),parts=money.accounts.map((_,n)=>n===i?amount:0);
   money.entries.push({day,amount,source:i,rates,parts,done:money.accounts.map(()=>true)});
 } else if(body.kind==='transfer' && active(body.destination) && body.destination!==i) {
   money.manualTransfers.push({day,amount,source:t.amount>0?i:body.destination,destination:t.amount>0?body.destination:i,note});
 } else throw Error('Choose an explicit classification and valid destination');
 t.decision='recorded';t.recorded=true;return true;
}
