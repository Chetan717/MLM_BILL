MLM BILL | 17 November 2026 Update

- MRP Customer auto-suggest reuses saved customer details.
- Sale menu reordered to New sale, Sale list, New sale Mrp, Mrp sale list, Quotation, Customer history.
- Partial MRP dues: receive payment before conversion and show actual received less DP refund. Conversion no longer blocks merely due to outstanding MRP dues; paid must cover DP. Uncollected MRP dues are recorded in conversion history but are not cash receipts.
- Approved Point List removes Entry ID and Products column, including CSV/PDF export.
- Logout bottom of sidebar; support WhatsApp icon; live license remaining days on top bar.
- Authorised signature upload (R2) with preview/remove in profile, printed in A4 and thermal.
- Mandatory complete franchise profile before DP/MRP invoices, enforced in UI and backend. GSTIN format and 10-digit Indian mobile checked.

No D1 schema migration is needed (profile is stored in workspace JSON). R2 FILES binding is needed for signature uploads. Deploy Admin Worker and Franchise frontend. Test customer payment, dues and refund accounting before production rollout.
