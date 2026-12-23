# Basilan MSME Hub (prototype)

A mobile-first, installable web app that shows how a hub for Basilan's micro, small and medium enterprises could work. It covers Lamitan City and Basilan's 11 municipalities, with a pilot in Lamitan and Maluso.

**Every enterprise, price, number, certificate and halal badge in it is a sample.** There are no accounts and no server. What a visitor types stays in their own browser.

The hub does not certify halal products, lend money or hold payments. Recognised certifiers, banks and marketplaces keep those roles.

Address: https://basilan-msme-hub.mtit-barmm.com

## What it does

| View | Screens |
| --- | --- |
| Enterprise | Buyer inquiries, permits, halal checklist, stock, group selling, facility booking, shared cargo, sales records |
| Negosyo Center officer | Assisted enrollment, halal certificate and permit checks, pilot progress |
| Buyer | Product directory, inquiries, Yakan tennun |

- Opens and saves work without signal, then sends it when signal returns.
- Installs from the browser on Android, iPhone and computers.
- English and draft Filipino, and a bright screen for outdoor use.
- A halal badge needs a certificate number, issuer and expiry date, and hides itself after expiry.

## Files

| Path | Purpose |
| --- | --- |
| `src/store.js` | Sample data and rules |
| `src/app.js`, `src/app.css` | Screens and styles |
| `src/text.js` | Filipino text and the feature list by stage |
| `src/sw.js`, `src/manifest.webmanifest` | Offline use and installation |
| `scripts/build.mjs` | Copies `src/` to `dist/` and lists the files to keep offline |
| `vercel.json` | Vercel build and security headers |
| `archive/prototype-v1.html` | The first prototype, not published |

There is nothing to install. With Node.js 20.12 or later:

```bash
npm test
npm run build
```

## Deployment

Vercel builds `main` and publishes `dist/`. Each pull request gets its own preview. The settings are in `vercel.json`, so the Vercel project needs no environment variables.

Search engines are asked not to list the site, because its enterprises are not real. Remove `X-Robots-Tag` in `vercel.json` and the `robots` tag in `src/index.html` when real data replaces the samples.

The fonts, Cinzel and DM Sans, are under the SIL Open Font License in `src/fonts/OFL.txt`.
