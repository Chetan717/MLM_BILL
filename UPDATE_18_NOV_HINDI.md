# MLM BILL — 18 November 2026 Complete Update (Admin + Franchise)

**Base:** MLM_BILL_Complete_17Nov_Updated.zip — 17 November के पिछले बदलाव बनाए रखे गए हैं।

## 18 November वाले 4 बदलाव

1. **Multiple Bank Payments / UTR:** New DP sale, edit sale, receive customer dues, create MRP bill, receive MRP dues में अलग-अलग Amount + UTR rows जोड़ें। पुराना single-bank-payment विकल्प भी काम करता है। सभी rows अलग payment history में रहती हैं, invoice total में सिर्फ एक-एक बार जुड़ती हैं। Server में duplicate UTR validation और global UTR registry check पुराने नियमों के अनुसार चलता है।
2. **Partial Point Use:** Pending Point में प्रत्येक product के लिए Use Qty। All Select बाकी पूरी pending quantity भरता है; quantity बाद में edit कर सकते हैं। शेष qty/points pending रहती है। Approval event प्रत्येक save-action के लिए अलग।
3. **Pending Point PDF/CSV:** एक invoice की सिर्फ एक row और उसी row में सभी pending product names/quantities; totals invoice-wise एक बार। PDF में product names wrap होते हैं।
4. **Company Stock (Amount):** Approved Point List के top-left में Bold Company Stock और पहले Set Stock / बाद Edit बटन। पहली बार value set होने के बाद नए point-use action की used portion amount घटती है; Purchase Order create होने पर order amount जुड़ता है (receive होने का wait नहीं)। Order edit में total difference adjust होता है। यह physical stock नहीं है। Every event stored in audit/history, and D1 operation log prevents duplicate API replay.

## ₹10,000 Example

- पहले Company Stock set: ₹10,000
- ₹2,000 का point-use action: ₹8,000
- ₹5,000 का purchase order: ₹13,000

## Tests

6 new focused tests pass, including the ₹5,000 invoice with three separate UTRs, MRP dues, DP dues, invoice editing, partial points, stock adjustments, access control, and invoice-wise exports. 12 combined focused backend/export/print tests pass. Frontend JSX syntax parsed successfully. **Complete Linux frontend Vite build इस container में verify नहीं हुआ** क्योंकि पिछली ZIP में Windows binaries थीं; deploy script सबसे पहले local `npm ci` और frontend builds चलाकर failure पर रुक जाती है।

## Deploy (Windows Git Bash)

ZIP extract करके root folder में `bash DEPLOY_BOTH_GITBASH.sh` चलाएँ। यह Admin और Franchise dependencies, focused tests, build, **remote D1 backup**, migrations और दोनों Cloudflare Workers का deployment करता है। Live database को manually overwrite करने की जरूरत नहीं है।

**Live deploy यहाँ नहीं किया गया।** D1 backup और test account में नया flow जाँचने के बाद production में उपयोग करें।
