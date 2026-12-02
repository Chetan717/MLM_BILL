# MLM Billing SaaS — 01 November 2026 update

आपके पहले से चल रहे Cloudflare Admin और Franchise दो अलग Deployments हैं। इस ZIP में दोनों अलग Projects दिए गए हैं। किसी नए Database या Schema Migration की जरूरत नहीं है।

## इस Update में

1. Sale List में Product Name / Products Column नहीं है; Invoice खोलने पर सभी Product Details रहती हैं। (31 Oct के Product Name Add वाले बदलाव को 01 Nov PDF के अनुसार वापस हटाया।)
2. Edit Company Order: Updated Total, Previously Paid, Remaining Payment साथ दिखाई देंगे। अतिरिक्त Due खुद Payment Box में भरता है। Original Paid दोबारा Debit नहीं होता। नया Payment अलग Company Payment History में जुड़ता है।
3. Sale List, Order List, Purchase List, Quotation, Product Delivery, Pending Product Delivery, Customer Dues, Company Dues, Leakage Claim, Return और Unused Invoice Points में आखिरी Column में WhatsApp PDF Icon। Row PDF का Preview/Confirm और Phone पर PDF Share Sheet; Desktop पर PDF Download + Chat Open, फिर PDF Attach करें। Official automatic sending / WhatsApp Business onboarding नहीं है।
4. Super Admin, Franchise Owner और Staff Login में Show/Hide Password (default hidden)। Authentication या DB Password Hash में बदलाव नहीं है।
5. Invoice के Points Item Column से `(USED)` हटाया गया। Point Usage History वैसी ही रहती है।
6. Unused Point के लिए सिर्फ अभी Unused Point Products का Amount तथा Remaining Points का Bold Total; List/Mark Points/Invoice PDF के लिए एक ही Calculation।

## Recommended: Safe Upgrade Patch

1. Admin Project के Git Bash में D1 Backup लें:

   `npx wrangler d1 export mlm-franchise-saas --remote --output=./backup-before-01nov.sql`

2. `MLM_Billing_01Nov_Safe_Upgrade_Patch.zip` Extract करें। Git Bash से चलाएँ:

   `bash APPLY_PATCH_GITBASH.sh "/d/downloas/MLM_SaaS_Admin_Cloudflare" "/d/downloas/MLM_SaaS_Franchise_Web_Cloudflare"`

   अपने असली Paths दें। Script पिछला Code Version Check करती है। Unknown Version पर कोई File Replace नहीं करती। पुराने Code की Copy `backup-...` Folder में रखती है।

3. Admin Project में:

   `npm install`
   `npm test`
   `npm run cf:deploy`

4. Franchise Project में:

   `npm install`
   `npm test`
   `npm run cf:deploy`

5. Deploy के बाद दो अलग Invoices के साथ Sale List, Purchase Order Edit, WhatsApp PDF, Login Eye और Unused Point Totals Verify करें।

**महत्वपूर्ण:** `wrangler.jsonc`, D1 UUID, R2 Settings, `.env`, Secrets और `migrations/` को Replace न करें। Patch इन्हें नहीं छूती। Cloudflare Account/Data पर यहाँ से कोई बदलाव नहीं हुआ है।

## यदि Patch Version Match न हो

आपका Live Code दिए गए पुराने ZIP से अलग है। Blind Replace नहीं करें; मौजूदा Project का Updated ZIP लेकर Changes Merge/Test करें। Full source ZIP सीधे नए Deploy के लिए है; इसे पुरानी Live Config के ऊपर बिना Compare किए न डालें।

## Verification / सीमाएँ

- Automated Node Tests: 67/67 Passed (Admin + Franchise)।
- Source JSX: TypeScript Transpiler Syntax Check Passed।
- Client PDF: Chromium से बनाया और PDF Reader में खोलकर A4 Page Verify किया।
- npm Registry Timeout के कारण Vite `npm run build` यहाँ Verify नहीं हो पाया। Deploy से पहले अपने Computer/Vercel/Cloudflare पर जरूर चलाएँ।
- Live D1 Financial Reconciliation, Multi-tenant Security, WhatsApp Send Confirmation और End-to-End Cloudflare Test करना बाकी है।
- Browser Share Sheet का PDF attachment Device/Browser Support पर निर्भर है। Desktop पर PDF Download होकर WhatsApp Chat खुलेगी; PDF आपको स्वयं Attach करना होगा।
