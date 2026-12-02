# MLM BILL | 19 November 2026 | Invoice Payment Summary Update

यह अपडेट पिछली 19 November New 9 source release के ऊपर लगाया गया है।

1. Normal Sale, Customer MRP Sale, Order और Purchase invoice में zero Cash/Bank payment rows hide।
2. Labels: New Cash -> Cash Received, New Bank -> Bank Received।
3. Advance Adjusted row केवल वास्तविक adjusted amount > 0 पर।
4. Invoice Preview/Print/PDF में A4 और Thermal views के लिए relevant summary rows।
5. Quotation में payment summary box नहीं; product total/points बने रहेंगे।
6. Advance receipt केवल amount-based; product table नहीं।
7. Dashboard: Total Physical Stock और Total Company Software Stock adjacent cards (purchase price basis)।
8. Advance receipt का original Print/Save Receipt option ही RETURN watermark दिखाएगा जब कोई return record हो; अलग Print Return button हटाया।
9. पुराने payment records और accounting logic नहीं बदले; केवल display और print behavior बदला गया।

Tests: `cd Franchise && node --test tests/nov19-nine-print.test.mjs tests/nov19-payment-summary.test.mjs`

Deploy: project root से `bash DEPLOY_BOTH_GITBASH.sh` (Cloudflare credentials / D1 access आवश्यक)।

IMPORTANT: इस environment में npm dependencies install और final production build complete नहीं हो पाया। Live deploy से पहले local `npm ci`, `npm run build`, और test invoices को verify करें।
