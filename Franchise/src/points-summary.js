/** Shared invoice point summary used by list, modal and printed invoice.
 * Amount is the billed line amount, not the customer's current cash due.
 * A line is excluded once its points have been marked used, even if the
 * invoice remains partially unused. Non-point products never count.
 */
export function unusedPointTotals(items = [], invoiceUsed = false) {
  return items.reduce((sum, item) => {
    const kind = String(item.pointType || '').toUpperCase();
    const eligible = ['SP','BV','PV'].includes(kind) && Number(item.pointValue) > 0;
    const unused = eligible && !invoiceUsed && !item.pointUsed && Number(item.qty)>Number(item.pointUsedQty||0);
    if (!unused) return sum;
    const qty = Math.max(0, (Number(item.qty) || 0) - (Number(item.pointUsedQty) || 0));
    return {
      amount: Math.round((sum.amount + (Number(item.price) || 0) * qty) * 100) / 100,
      points: sum.points + (Number(item.pointValue) || 0) * qty,
      count: sum.count + 1
    };
  }, { amount: 0, points: 0, count: 0 });
}
