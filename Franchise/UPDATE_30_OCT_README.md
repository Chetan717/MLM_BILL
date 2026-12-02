# MLM Franchise Billing SaaS — 30 October 2026 Requirements Update

यह ZIP **दो अलग Cloudflare Deployments** के लिए है:

- `admin-app/` — SaaS Super Admin + shared authenticated Cloudflare Worker Business API (D1/R2)
- `franchise-app/` — Customer-facing Franchise React Web App (Cloudflare Service Binding से Admin Backend)

**Admin और Web App अलग-अलग Deploy होंगे**, लेकिन वे पहले की तरह एक ही Backend / D1 Database का इस्तेमाल करते हैं। नया Database, Tenant या Customer Account न बनाएँ।

## सबसे आसान सुरक्षित Update — Git Bash

**1. LIVE Database Backup लो** (अपने पुराने Admin Project Folder में):

```bash
npx wrangler d1 export mlm-franchise-saas --remote --output=./mlm-before-30-oct-update.sql
```

**2. पुराने Admin App में** ZIP की सिर्फ यह File Replace करो:

`admin-app/worker/business.js` → आपके `MLM_SaaS_Admin_Cloudflare/worker/business.js`

**3. पुराने Franchise App में** ZIP की सिर्फ ये Files Replace करो:

- `franchise-app/src/main-app.jsx` → पुराने Franchise Folder के `src/main-app.jsx`
- `franchise-app/src/invoice-print.js` → पुराने Franchise Folder के `src/invoice-print.js`
- `franchise-app/src/style.css` → पुराने Franchise Folder के `src/style.css`

**ध्यान:** Live `wrangler.jsonc`, D1 UUID, R2 Bucket, Service Binding, Secrets, `.env`, Customer Data, Database और `node_modules` को Replace/Delete मत करना।

**4. Admin Deploy पहले** (अपने पुराने Admin Folder के Git Bash में):

```bash
npm test
npm run cf:deploy
```

**5. Franchise Deploy बाद में** (पुराने Franchise Folder के Git Bash में):

```bash
npm test
npm run cf:deploy
```

अगर पहले से npm Dependencies Install नहीं हैं, तब `npm install` पहले चलाएँ। Cloudflare के लिए Login की जरूरत हो तो `npx wrangler login` चलाएँ।

**6. Browser में Hard Refresh:** `Ctrl + Shift + R`। पुराने Session से Sign Out/Sign In भी कर सकते हैं।

## कौन से बदलाव हुए?

### Sale
- नई Franchise पर `INV-1`, `INV-2` ...; पहले से बने Invoice Numbers बदले नहीं जाएँगे।
- New Sale खोलने पर सिर्फ Sale Form; Sale List अलग है। Invoice Date के साथ Time भी है।
- Sale List में Owner के लिए Edit, Cancel, Delete। Delete वास्तव में **Soft Delete + Audit Record** है।
- Qty घटाने पर Already Delivered Excess Physical Stock में वापस आता है; Overpayment ग्राहक को मूल Cash/Bank Mode से Reverse होता है।
- Quotation Edit हो सकती है; Convert करने पर Sale List में Invoice बनता है और Quotation List से वह हट जाती है।
- एक समय एक ही Sidebar Accordion खुलता है।

### Company Purchase
- New Order Form और Order List अलग। Pending Order List में; Product details सिर्फ View Invoice में।
- Partially Received Order Purchase List में भी दिखेगा, जबकि बाकी Quantity Order List में Pending रहेगी।
- पहले Goods Receive पर `PUR-1` बनता है; बाद में उसी Order की अगली Partial Receipt **उसी Purchase Invoice** में जुड़ती है।
- Purchase Invoice में Total, Good, Leakage और Pending Quantity।
- Existing Company Name Type करने पर Saved Company Details के Suggestions आते हैं।
- Company Payment Order बनाते समय चुने हुए Cash/Bank से Deduct होता है।
- Owner के लिए Order/Purchase Edit, Cancel और Soft Delete, Stock Validation तथा Audit।
- Paid Order Cancel होने पर Supplier से Refund **वास्तव में मिल चुका है** इसकी पुष्टि जरूरी है। बिना Receipt के Cash/Bank बढ़ाना गलत होगा।

### Delivery / Returns / Payments
- Delivery में Recipient Name, Date+Time Record; Fully Delivered Product पर फिर Qty नहीं पूछा जाएगा।
- Product Delivery Name, Mobile और Invoice से Search; Sidebar में Adjust Stock।
- Used Points वाला Invoice Return नहीं होगा। `Is invoice number ka point use ho chuka hai.`
- Refund में सबसे पहले Outstanding Dues कम होंगे; बाकी बची Value ही Actual Cash/Bank Refund होगी।
- Sale List में Returned Invoice पर Return Details खुलेंगी।
- Dues Received और Daily Cash Closing Amount Auto-Fill नहीं होंगे।
- Cash और Bank Statements तथा Daily Cash Closing पर Date Filters।

### Unused Points / Dashboard
- Returned/Cancelled Invoices Unused Points से बाहर।
- Person Name, selected Product-wise Points, Used Date+Time, Select All और Selected Products Amount।
- Partial Point Use वाला Invoice बाकी Unused Points के लिए List में रहेगा।
- Most-sold Products, Current Month Points Used और Physical Stock Value Dashboard में।

## पुराना Data

यह Release पुराने Data को Delete/Reset नहीं करता और कोई नई SQL Migration नहीं मांगता।
नया Invoice क्रम **केवल नई/खाली Franchise Data** में `INV-1` से शुरू होगा। Existing `INV-00125` के बाद अगला Number 126 होगा ताकि Duplicate न हो।

**पुराने Multi-Receipt Purchase Records:** अगर पिछले Software में एक Order के लिए अलग-अलग Purchase Invoices बन चुके हैं, तो उन्हें Automatically Rewrite/Merge नहीं किया गया है; Existing Invoice References सुरक्षित रखे गए हैं। नए Receipts अब एक Invoice Update करते हैं।

## Release / Testing की सीमाएँ

- Admin: **28 Tests Passed**; Franchise: **15 Tests Passed**; React JSX Transpilation/Node Syntax passed.
- यहाँ `npm install` npm Registry DNS Error के कारण पूरा नहीं हुआ; इसलिए वास्तविक Production Vite Build और Cloudflare Live Deployment **verify नहीं हुआ**।
- Live Billing से पहले Staging में Sale Edit, Cancel Refund, Partial Delivery, Partial Purchase Receive, Return with Dues और Point Uses का मिलान करें।
- Dataset अभी Browser App को एक authenticated Workspace में Load होता है; Pagination UI-side है। बड़ी Franchises के लिए Indexed Server-side Pagination, D1 Read Optimisation, Load Test और Security Review अलग Release Gate हैं।
- Cash/Bank Cancel/Refund वास्तविक पैसा Customer/Supplier को लौटाने के बाद ही Record करें। कोई automatic Banking Transfer नहीं होता।
- एक ही Product के Multiple Lots की Cost/Stock Provenance अभी अलग Lot Ledger में नहीं है। बड़े Transaction Volume या GST Compliance के लिए Accountant Review जरूरी है।
- WhatsApp QR Official Integration पहले की तरह इस Update का हिस्सा नहीं है।

**यह Tested Source Code Update है, Live Commercial Deployment की Certificate नहीं।**
