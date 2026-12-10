# Sri Vishnu Communications — Online Store

Website for Sri Vishnu Communications, a multi-brand mobile and home appliance showroom in
Thuraiyur (Tiruchirappalli). Customers browse phones, TVs and appliances by category or brand,
add them to a cart and send the order to the shop on WhatsApp, or pre-book an upcoming launch.
The owner manages products, prices, stock, orders and pre-bookings from `/admin`.

Runs entirely on Cloudflare (Workers + D1 + R2) and is designed to stay on the free plan.

| Part        | Technology                                                                 |
| ----------- | -------------------------------------------------------------------------- |
| Store pages | Rendered on the server by the Worker (Hono JSX, `worker/store/`) for SEO   |
| Admin       | React 19, Vite, Tailwind CSS (`src/`), served at `/admin`                  |
| API         | Cloudflare Worker with Hono (`worker/`), all under `/api/*`                |
| Database    | Cloudflare D1 (SQLite), SQL migrations in `migrations/`                    |
| Shared      | Validation rules and API types used by both sides (`shared/`)              |

Project rules for contributors (and for Claude) are in [`CLAUDE.md`](CLAUDE.md).

## Status

- [x] Foundation: owner sign-in, shop details, store shell, SEO basics
- [x] Products admin: products, variants, colours, photos, prices, stock
- [x] Store pages: Sabina-style home, category, brand and search pages, product page
- [x] Cart and WhatsApp orders (several items per order), orders admin
- [x] Pre-booking for upcoming launches, pre-bookings admin
- [x] About, Privacy, Terms and Delivery pages (owner to review the text before launch)

## Home page controls (in /admin)

- **Dashboard**: order value for today, 7 and 30 days (cancelled orders left out, India days), a daily chart,
  the top products of the last 30 days, what the home page shows now and catalogue gaps (no photo, no price,
  out of stock, running low).
- **Banners → Moving banner** (top of the home page): add published products, each with an optional
  Show from / Until (India time). Up to 6 take turns, earliest start first. With none showing, the 4 newest
  published products that have a photo fill it. (The same dates are also in each product's form.)
- **Banners → New launch**: a pre-book ad under the showroom photo. Switch it on when a launch is coming and
  off when it is over; while one is on it replaces the ad photo.
- **Banners → Ad photo for normal days**: your own ad photo in the same place when no launch is on. With
  nothing switched on, the space is hidden.
- **New arrivals**: pick up to 6 published products and their order. With none picked, the 6 newest show.
- **Brands in the showroom** (Shop details): the thin moving brand strip under the banner, separated by commas.

## Starter catalogue

`seed/catalogue/` holds 46 popular phones and appliances, about 2 or more per category (names,
specifications, free-licence photos and one version each with MRP and price). Load them into the live
shop from GitHub: **Actions → Starter catalogue → Run workflow** and type `add products`. Run it after a
Deploy with picture storage (R2) switched on.

Every product goes live with **typical online prices researched in December 2026 and stock 5**; check
them in **/admin → Products** and **/admin → Stock**. Running it again adds nothing twice and never
changes products you have edited, priced or published; starter drafts from an earlier run that you have
not touched get their price and go live. Locally: `node scripts/seed-catalogue.mjs --local`.

## Run it on your computer

No Cloudflare account is needed for local development — the database runs locally.

**Requirements:** Node.js 22.12 or newer, Git.

```bash
npm ci                                   # install exact locked versions
npm run db:migrate:local                 # create the local database tables
npm run owner:create -- --local --username owner --name "Shop Owner"
npm run dev                              # store: http://localhost:5173, admin: http://localhost:5173/admin
```

`owner:create` asks for the password at a hidden prompt (12+ characters; a short
phrase such as `blue phone shop since 1998` is easiest to remember).

Use Chrome or Edge locally. Safari refuses the secure session cookie on
`http://localhost`, so sign-in only works there once deployed on HTTPS.

> Adding or upgrading packages: use `npx npm@11 install <pkg>`. npm 10 has a bug
> resolving this dependency tree from scratch. Plain `npm ci` works on both.

### Useful commands

| Command                                   | What it does                                     |
| ----------------------------------------- | ------------------------------------------------ |
| `npm run dev`                             | App + API with hot reload and a local database   |
| `npm run check`                           | Type-check, lint, tests and build (run before PRs) |
| `npm test`                                | Automated tests only                             |
| `npm run owner:reset-password -- --local --username owner` | Set a new owner password locally |

## Automatic deployment (GitHub Actions)

Every merge to `main` runs the **Deploy** workflow: checks → database migrations →
deploy → health check. The live link appears on the run page and under
**Environments → production** on the repo home page. Until the secrets below exist,
the workflow finishes green with a "Deploy skipped" notice.

**One-time setup (about 10 minutes, all in the browser):**

1. **Create a free Cloudflare account** at dash.cloudflare.com. Open
   **Workers & Pages** once and choose a `workers.dev` subdomain when asked. Your
   site will live at `sri-vishnu-store.<subdomain>.workers.dev`.
2. **Copy your Account ID**: Workers & Pages overview → right-hand side → *Account ID*.
3. **Create an API token**: profile icon → **My Profile → API Tokens → Create Token →
   Create Custom Token**. Name it `github-deploy` and add exactly these permissions:

   | Scope   | Permission       | Access |
   | ------- | ---------------- | ------ |
   | Account | Workers Scripts  | Edit   |
   | Account | D1               | Edit   |
   | Account | Workers R2 Storage | Edit |
   | Account | Account Settings | Read   |

   Account Resources: *Include → your account*. Create, then copy the token. It's only shown once.

   The R2 permission is for banner and product pictures. R2 must also be switched on once
   in the dashboard (**R2 Object Storage → Get started**; it asks for a card, and the free
   10 GB is more than a shop needs). The Deploy workflow then creates the bucket itself.

   R2 is optional to start with: until it is switched on (and the token has the permission),
   Deploy still succeeds, shows "Picture storage is OFF" in its summary, and the site runs
   without picture uploads. Enable R2 later and re-run **Deploy**; nothing else changes.
4. **Add three repository secrets** in GitHub: repo **Settings → Secrets and variables →
   Actions → New repository secret**:

   | Name                    | Value                                                     |
   | ----------------------- | --------------------------------------------------------- |
   | `CLOUDFLARE_API_TOKEN`  | the token from step 3                                     |
   | `CLOUDFLARE_ACCOUNT_ID` | the Account ID from step 2                                |
   | `OWNER_PASSWORD`        | the owner's first password (12+ characters)               |

5. **Deploy**: Actions → **Deploy** → *Run workflow* (or merge any PR). The first
   run creates the production database in the Asia-Pacific region automatically.
6. **Create the owner account**: Actions → **Owner account** → *Run workflow* →
   action `create`, username `owner`.
7. Open the live link with `/admin` at the end, sign in, then **change the password on the Account page**
   and delete the `OWNER_PASSWORD` secret. To reset a forgotten owner password
   later, add the secret again and run **Owner account** with `reset-password`.

After the first deploy, the run summary shows the production database id. Commit
it into `wrangler.jsonc` (replacing the `00000000-…` placeholder) so terminal
commands with `--remote` reach the same database.

## Manual deployment (from a terminal)

1. Create a free Cloudflare account, then sign in from the terminal:
   ```bash
   npx wrangler login
   ```
2. Create the production database and copy the `database_id` it prints into
   `wrangler.jsonc` (replace the `00000000-…` placeholder):
   ```bash
   npx wrangler d1 create sri-vishnu-store-db
   ```
3. Deploy (runs all checks, applies migrations to the production database, then deploys):
   ```bash
   npm run deploy
   ```
4. Create the owner account on the production database:
   ```bash
   npm run owner:create -- --remote --username owner --name "Shop Owner"
   ```
5. Open the `*.workers.dev` address that the deploy printed with `/admin` at the end, and sign in.

### Recommended Cloudflare settings (free)

- **Rate limiting rule** (Security → WAF → Rate limiting rules): limit
  `/api/auth/login` to about 20 requests per minute per IP. The app already
  throttles failed logins; this stops floods before they reach the Worker.
- **Custom domain**: Workers → `sri-vishnu-store` → Settings → Domains & Routes → add
  the shop's domain. Then set `SITE_URL` in `wrangler.jsonc` to that address (for
  example `https://www.srivishnucommunications.in`) and merge. Canonical links and the
  sitemap then point at the real domain, and the `workers.dev` copy is hidden from
  search engines.

## Forgotten owner password

There is intentionally no "forgot password" link — the reset needs access to the
Cloudflare account, so no website visitor can trigger it.

```bash
npm run owner:reset-password -- --remote --username owner
```

This sets a new password and signs out every device.

## Backups

D1 keeps point-in-time history automatically (7 days on the free plan). To restore,
see `npx wrangler d1 time-travel --help`. A scheduled off-site export will be added
before go-live.

## Security design

- Passwords: PBKDF2-SHA256 with a per-user salt. The work factor
  (`PASSWORD_HASH_ITERATIONS`, default 30 000) is sized for the free plan's 10 ms CPU
  limit. On Workers Paid, raise it to 100 000; hashes upgrade on next sign-in.
- Sessions: random 256-bit token in an `HttpOnly`, `Secure`, `SameSite=Strict`
  `__Host-` cookie. The database stores only the token's SHA-256. Sessions end after
  30 days without use, on sign-out, on "sign out of all devices", or on password change.
- Brute force: 10 failed attempts per IP within 15 minutes blocks that IP for the rest
  of the window. Not per username, so nobody can lock the owner out remotely.
- CSRF: `SameSite=Strict` cookie plus a same-origin check on every state-changing request.
- Every sign-in, failure, sign-out and password change is recorded in an append-only
  `audit_log` table.
- Security headers (CSP, HSTS, frame blocking) on every page and API response. The
  store loads nothing from other sites (fonts are self-hosted), so its CSP is `'self'` only.
- Shop details typed in the admin are escaped on every store page, including inside
  the JSON-LD block for search engines.
- A daily scheduled job removes expired sessions and stale login-failure records.
