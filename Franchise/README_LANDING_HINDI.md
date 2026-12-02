# MLM BILL SOFTWARE — Red/White Landing Page (12 November 2026)

यह **Franchise Web App** का updated code है; Super Admin code और Cloudflare D1 Database में कोई बदलाव नहीं है। Public landing page, existing customer login और existing secure invoice links अलग routes पर चलते हैं।

## कहाँ क्या खुलेगा?

- `/` — public sales landing page (red/white branded theme)
- `/login` — existing customer login; no public registration
- `/app` — logged-in franchise billing dashboard (login required)
- `/invoice/<secure-token>` — existing shareable invoice view, unchanged

### WhatsApp enquiries

Support/Enquiry: **+91 8789703395**. Form में Name, 10-digit Mobile, Business Name और Message भरने पर WhatsApp new message खुलेगा; visitor को WhatsApp में **Send** स्वयं दबाना होगा। Form कोई जानकारी database में store नहीं करता और account auto-create नहीं होता। Account Admin से manually create करके login credentials customer को share करनी होंगी।

### Setup / Deploy (Existing Cloudflare Franchise Website)

1. Existing Franchise Project और `wrangler.jsonc` का backup लें। कोई D1 migration जरूरी नहीं है।
2. Git Bash में project folder खोलें, `npm install`, `npm test`, `npm run build` चलाएँ।
3. उसके बाद `npm run cf:deploy` से **सिर्फ Franchise Web** deploy करें।
4. Landing (`/`), Login (`/login`), `/app` और existing `/invoice/…` verify करें।
5. Mobile/desktop से WhatsApp form fill करके देखें कि सही number पर expected message खुलता है।

### Branding and customization

- Logo: `public/mlm-bill-logo.png` (provided asset, background removed for use on white)
- Favicon: `public/favicon.png`
- Main public page: `src/LandingPage.jsx`
- Public styles: `src/landing.css`
- Existing app red theme: `src/brand.css`
- Routing + login: `src/Franchise.jsx`

**Important:** Demo figures inside the public mock dashboard are illustrative, not live user data. No payment gateway, public signup or API for enquiries has been added. Do not claim unverified GST compliance or live integration based on the marketing design. This is a frontend branding/release update, not a security audit of the billing SaaS.
