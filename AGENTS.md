# AGENTS.md

## Cursor Cloud specific instructions

### Overview

Satoshi Print is a **zero-build, zero-dependency static web application** (HTML/CSS/vanilla JS) for creating, funding, printing, and redeeming Bitcoin Lightning Network vouchers. There is no `package.json`, no build step, no linter, and no test framework.

### Running the app

Serve the files with any static HTTP server from the repo root:

```
python3 -m http.server 8080 --directory /workspace
```

Then open `http://localhost:8080/index.html` in Chrome.

### Key pages

| Page | URL | Purpose |
|------|-----|---------|
| Main SPA | `/index.html` | Setup wizard, voucher creation, batch management |
| Print preview | `/print.html#<batch_id>` | Renders printable voucher cards with QR codes |
| Redeem | `/redeem.html?lightning=<lnurl>` | Recipient claim page |

### External dependencies

- **QRCode.js** loaded from CDN (`cdnjs.cloudflare.com`) — requires internet access.
- **Voucher server API** at `https://satbase.co.za` (configurable) — required for creating/funding/redeeming vouchers.
- All client state is stored in browser `localStorage` (key: `satoshiPrint`).

### Notes

- No lint, test, or build commands exist — the codebase has no tooling.
- The app works from `file://` protocol but a local HTTP server provides a more realistic environment.
- The claim URL is hardcoded to `https://sendsats.co.za/redeem.html` in `print.js` line 18.
