# Invoice Printing Update (30 Oct 2026)

## What changed
- New professional A4 Sales Invoice with franchise profile/logo (when available), actual invoice date and invoice number, customer name/mobile/address, product names, quantities, prices, points, line totals, delivery status, payment received and pending balance.
- Print / Save as PDF opens a **separate isolated document** which contains ONLY invoice details. SaaS header, Sign Out, Dashboard, page URL, buttons and surrounding modal do not enter the invoice DOM.
- Browser Save as PDF suggests a descriptive filename based on invoice ID, customer name, products and invoice date. Browser print-dialog behavior may override this on some devices.
- A newly created Sale Invoice opens its own Invoice Details automatically for quick print.
- Server-side Cloudflare D1 payments / delivery / SaaS admin untouched.
- Date and customer/product names are derived from the saved invoice and matching workspace records.

## Deployment
This ZIP is **Franchise Web App only**. Do not deploy it to Super Admin.

```bash
npm install
npm test
npm run build
npm run cf:deploy
```

Settings: Chrome/Edge Print > Destination **Save as PDF** > Paper **A4**. To suppress the browser's automatic date, document title, URL and extra page numbers, uncheck **Headers and footers** (browser-controlled setting; web code cannot force it off).

## Security and limits
- This is a print-UI update only; financial records stay server-side.
- If custom uploaded logos are not publicly accessible in the print popup they may be omitted. All other invoice details print normally.
- Avoid using a blocked popup; allow pop-ups for the Franchise website.
- Use real customer details from Sale List (no fake demo receipt text).
