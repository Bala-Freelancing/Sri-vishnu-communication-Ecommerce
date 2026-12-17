# Sri Vishnu Communications Store — working rules

Online catalogue and WhatsApp ordering site for Sri Vishnu Communications, a multi-brand
mobile and home appliance showroom in Thuraiyur, Tiruchirappalli district, Tamil Nadu. Customers browse
products and variants, add them to a cart and send the order to the shop on WhatsApp;
they can also pre-book upcoming launches. The owner manages everything from `/admin`.
It **goes to production** on the shop's own domain, with real prices and real customer
details. Treat every change accordingly.

## Rules for every change

1. **Production-grade only.** Strict TypeScript, validated inputs on the server (zod,
   shared with the client from `shared/`), consistent error responses, migrations for
   every schema change, and automated tests for every module.
2. **Think before writing code.** Before each module, list what can fail in production
   (concurrency, partial writes, bad input, abuse of public forms, limits, time zones,
   rounding, security, SEO) and design against it. Record the reasoning in the PR description.
3. **Clear doubts first.** If a requirement is ambiguous, ask before building.
4. **Small modules.** One module per branch and pull request. Never push to `main`
   directly; the owner reviews and merges.

## Stack

- **Store (public pages):** rendered on the server by the Worker with Hono JSX
  (`worker/store/`), so search engines and WhatsApp link previews see full HTML.
  Plain progressive-enhancement JavaScript only where needed (cart).
  Pages work without JavaScript wherever possible.
- **Admin (`/admin`):** React + Vite + Tailwind single-page app (`src/`), owner only.
- **API:** Cloudflare Worker + Hono (`worker/`), JSON routes under `/api/*`.
- **Database:** Cloudflare D1 (SQLite), hand-written SQL migrations (`migrations/`),
  raw prepared statements. No ORM.
- **Photos:** Cloudflare R2 (added with the products module). Resized in the browser
  before upload.
- `shared/` holds validation schemas and API types used by both sides.
- Target: **Workers Free plan**: 100k Worker requests/day (static assets are free),
  10 ms CPU per request, 100k D1 writes/day, 5M D1 reads/day, 500 MB per database,
  50 queries per request. Design within these limits. Public pages must be cacheable.

## Look

Sabina template layout in the luxury showroom palette of the owner's brief: white pages, ivory (#F8F6F0) bands,
light warm-grey photo tiles, charcoal (#202124) text, **royal blue (#083A53)** for the header and primary buttons,
**midnight navy (#051A2B)** for the banner band, footer accents and overlays, **champagne gold (#C5A059)** used
sparingly (active nav, selected states, fine borders, the banner's eyebrow and buttons; dark gold #947744 for rules,
#7A6238 for small gold text on white), beige for the selected version or colour, green (#1F7A3F) only for
"in stock", WhatsApp green (#25D366) only on WhatsApp buttons. Inter for text, product titles, prices and
navigation; the shop name in self-hosted Cinzel (like the logo's capitals); editorial headings (page and section
titles, banner and offer headlines, showroom tiles) in self-hosted Cormorant Garamond. The header carries the gold eagle from the
logo (`public/static/logo-eagle.png`) and "A brand is a promise"; a thin strip above it shows the shop numbers.
The first screen is the top banner, a full-width carousel on navy run from admin → Banners → Top banner
(`hero_slides`): the owner's own pictures (a wide cut and an optional phone cut, linking to a page on the site)
and products (photo, name, price and offer, filled in from the product), in the owner's order with optional
dates. While none is live, the shop's nine category banners (`public/static/banners/`) fill it. No other
product banner and no second row of category cards on the home page (owner's request). Today's offers
(admin → Daily offers, `daily_offers`, planned ahead with dates) pop up as a white card in a native `<dialog>` on any
ordinary page, once per browser session per set of offer versions (offer.js, sessionStorage); without JavaScript it
never shows. Up to three live offers (`OFFER_LIVE_MAX`, in the owner's `sort_order`, then the latest start) share the
card as slides with dots: they move on by themselves every 7 s, go round once and rest on the first; a touch, a dot or
a key stops them, a mouse over the card pauses them, and reduced motion keeps them still. The floating WhatsApp button is left off pages with forms (cart, order, pre-book, contact) and moves aside
while the top banner or the footer is in view (on phones also over product cards, showroom tiles and list controls; product pages on phones use the
sticky action bar instead). No glows, emoji icons or
decorative badges. Layout follows Sabina: 3-column header (a Shop menu of every category,
About, Contact; centred name; a search field and cart; each shop number its own call link in the top strip;
on tablets and phones the name gets its own row), the top banner first, a thin strip of the showroom's brands (Shop details), New arrivals grid (admin → New arrivals, else the newest), the "Explore the showroom" bento (10px corners;
tile photos made from the shop's own product photos by `scripts/showroom-tiles.py`; the count and name on a solid navy band; on phones
the whole photo with a compact navy label under it)
(Mobiles, Smart TVs, Home Appliances, Audio & wearables, Gadgets & others = tablets + accessories; kinds inside a
category such as Audio, Smartwatches and Air fryers are `?type=` filters from `CATEGORY_TYPES` on `products.kind`, which
the owner sets on the product form; required in Audio & wearables, `KIND_REQUIRED`), the showroom photo with the
Visit card on it, the home promo slot (admin → Banners: a launch to pre-book, else an ad photo, else nothing)
and a Carbon footer; product lists have a
compact grey title band, a sidebar of radio-style filters (category and its kinds, brand, price band, in stock; with counts;
folded into a "Filter" button on phones, beside a "Sort by" menu), a result count and sort links above the grid, removable filter chips with
Clear all, and numbered pages of 24 (Previous, page numbers, Next; all plain links, no JavaScript needed; filtering, counting, sorting and
paging run in SQL, `listProductPage`); product pages have thumbnails, version/colour pills, a
quantity stepper, an Add to cart button, "Request order" and accordions, and on phones a sticky bar with the price, Add to cart and Request order.
Corners: 6px for buttons, fields and chips, 10px for photos, cards and tiles, 14px for large panels; controls 44px tall.
Wording: customers send an "order request" ("Request order", "Send order request on WhatsApp"), never "buy" or "checkout". No banners or sliders on the store. Motion is CSS; scripts only add classes. Top banner (spotlight.js): slides crossfade in 700ms
(stacked once the script runs; without it a row you swipe), a finger swipe changes slide, the first slide is shown at once,
only the slide on show and the next one load, the words rise 10px in turn, and only the owner's own pictures and product
slides drift closer (at most 2.5%; never the nine category banners, which carry the logo in the artwork). Home sections rise
12px at most, once, cards and tiles 60ms apart, with a short dark-gold rule drawn under `.ruled` titles. Controls share one
220ms timing; lifts, tile zoom (3%), the tiles' gold inset line and arrow nudges only under (hover: hover) and (pointer: fine).
The cart tick and count pulse show only after the cart is really saved. Everything stops under reduced motion. Stock photos live in `public/static/photos/`, starter product photos in
`seed/catalogue/images/`, each with sources in a `CREDITS.md`.

## Data rules (non-negotiable)

- **Money is stored as integer paise** (₹199.50 → 19950). Never floats.
- **Timestamps are integer milliseconds UTC.** Convert to IST only for display.
- **Multi-row changes go in one `db.batch([...])`** (a single transaction).
- **Every security- or money-relevant change writes an `audit_log` row** in the same
  batch (price, stock, offer, product, booking status, order status, sign-in events).
  `audit_log` is append-only (enforced by triggers).
- **Optimistic locking** on admin edits (`updated_at` must match), so two tabs cannot
  silently overwrite each other.
- **Public submissions (pre-bookings, enquiries) carry a client-generated `uid`**
  (idempotency key), are validated and rate-limited per IP, and never trust prices or
  stock sent by the browser.
- **Bookings are never hard-deleted.** Cancel with a reason; keep history.
- **Orders are requests.** One tap sends one request (cart.js marks the form as sending; the server returns the first result
  for a repeated `uid`). Both order forms say so, say no payment is taken online, carry a privacy line,
  and ask pickup or delivery (`orders.fulfilment`, default pickup; the shop confirms any delivery charge).
- **Migrations must be backward-compatible.** The Deploy workflow applies them *before*
  the new code goes live: add tables/columns (with defaults); rename or drop only in a
  later release. Never edit a migration that has merged.
- Tables use `STRICT`; add indexes for every column used in filters or lookups.
- **Stock is only stated when the owner set it.** `product_variants.stock_checked = 0` marks the starter
  catalogue's placeholder count: the store says "Check showroom availability", leaves it out of the
  "In stock" filter and of structured data, and lets a request ask for up to the order maximum (10),
  until the owner confirms it on the Stock page or types a new count (Stock page or product form).
  Saving other product details never confirms it. Only a confirmed count limits an order.
- **A discount is only claimed from a checked MRP.** `product_variants.mrp_checked = 0` marks the starter catalogue's
  researched MRP: the store shows only the selling price (no strike-through, no "% off"; `SHOWN_MRP`) until the owner ticks
  "MRP checked" on the product form or types a new MRP or price.
- **Product addresses never break.** A changed address keeps its old one in `product_redirects` (301 to the new one).
- **Every deploy starts with a backup.** The Deploy workflow records a D1 Time Travel restore point and keeps an SQL
  export in the private R2 bucket (`backups/`) before migrating; if that fails, nothing is migrated or deployed. The
  repository is public: backups and customer data never go into logs or artifacts.

## Security

- Session cookie `__Host-store_session`: HttpOnly, Secure, SameSite=Strict. The DB
  stores only the token's SHA-256.
- State-changing requests must pass the same-origin check (`sameOriginOnly`).
- Store pages escape all output (Hono JSX does by default; never use raw HTML from data).
- Never log passwords, tokens, customer phone numbers or full request bodies.
  Never commit secrets.
- Passwords: PBKDF2-SHA256, iterations from `PASSWORD_HASH_ITERATIONS` (30000 on the
  free plan). `scripts/owner.mjs` must stay format-compatible with `worker/lib/password.ts`.

## Third parties

The store CSP allows one third-party frame: the Google map on the Contact page (`frame-src https://www.google.com`),
from the location in Shop details. Nothing else loads from outside the shop's own address.

## SEO

Every public page has a unique `<title>`, meta description, canonical URL, Open Graph
tags, and JSON-LD where it applies (LocalBusiness on every page, Product on product
pages). Clean URLs (`/products/redmi-note-14-pro-5g`), `sitemap.xml`, `robots.txt`.

## Commands

- `npm run dev` — local store + admin + API with a local D1 (no Cloudflare account needed)
- `npm run db:migrate:local` — apply migrations to the local database
- `npm run owner:create -- --local` — create the owner account locally
- `npm run check` — typecheck, lint, tests and build; must pass before every PR
