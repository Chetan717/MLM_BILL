/** Render friendly product names for the Sale List instead of internal product IDs.
 * Existing invoices store productId; the product master provides the display name.
 * Old invoice snapshots are supported if a product has since been removed.
 */
function nonCodeName(value, productId) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || text === String(productId ?? '')) return '';
  // Generated internal IDs are not customer-facing product names.
  if (/^(?:p|prod|product)[-_][a-z0-9_-]{8,}$/i.test(text)) return '';
  return text;
}
export function saleProductRows(invoice, productMaster = []) {
  const master = Array.isArray(productMaster) ? productMaster : [];
  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  return items.map(line => {
    const productId = line.productId ?? line.product_id ?? '';
    const found = master.find(p => String(p.id) === String(productId));
    const name = nonCodeName(found?.name, productId)
      || nonCodeName(line.name, productId)
      || nonCodeName(line.productName, productId)
      || nonCodeName(line.product_name, productId)
      || 'Product name unavailable';
    const qty = Math.max(0, Number(line.qty) || 0);
    const delivered = Math.min(qty, Math.max(0, Number(line.delivered) || 0));
    return { productId, name, qty, delivered, pending: qty - delivered };
  });
}
