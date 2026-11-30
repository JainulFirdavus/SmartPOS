# Smart POS Cloud

This is a restaurant system for many restaurants (multi-tenant SaaS). It combines the **POS** and **MenuLister** apps into one web app with these parts:

- **POS & mobile POS**: table map, orders, payments, printing.
- **QR table ordering**: guests order from MenuLister's mobile menu.
- **Self-ordering kiosk**.
- **Screens**: kitchen display, order (pickup) display and customer display.
- **Restaurant Admin portal** for each restaurant.
- **Super Admin portal** for you. It runs every restaurant, their plans (Lite / Standard / Premium + add-ons, modelled on FeedMe's pricing) and billing.

Everything is web-based. Any tablet, phone, PC or TV becomes a station by opening the app and entering a 6-digit pairing code.

## Quick start (this Mac)

Requirements:
- Node 22+
- PostgreSQL 16 running locally. Homebrew `postgresql@16` is already running on this machine.

```bash
npm install
npm run setup      # creates the 6 databases, runs migrations, loads demo data (first run creates .env)
npm run dev        # starts the 7 services + the web app
```

Open http://localhost:3100.

| What | Where | Demo login (from `.env`) |
|---|---|---|
| Website & pricing | `/`, `/pricing` | — |
| Super Admin | `/login` → `/super` | `SEED_SUPERADMIN_EMAIL` / `SEED_SUPERADMIN_PASSWORD` |
| Restaurant Admin (Premium demo: Nasi Kandar Mamu Heritage, 583 dishes) | `/login` → `/admin` | `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` |
| Restaurant Admin (Lite demo: Kopi Corner) | `/login` | `owner@kopi.test` / same owner password |
| POS | `/pair` → `/pos` | Cashier PIN `SEED_CASHIER_PIN`; waiter `2468`; manager `9999` |
| Kitchen display | `/pair` → `/kds` | Kitchen PIN `SEED_KITCHEN_PIN` (screens work without a PIN) |
| Kiosk / order display / customer display | `/pair` → `/kiosk`, `/ods`, `/pos/display` | — |
| Guest QR menu | `/menu/nasi-kandar-mamu-heritage` (menu only) or a table QR `/table/<token>` | — |

**Pair a screen:**
1. In the Restaurant Admin open **Devices → Add device**, pick the type and get a code.
2. On the screen open `/pair` and type the code.

Owners and managers who are signed in can also open `/pos`, `/kds`, `/kiosk` and the other screens in their own browser for testing.

**Phones and tablets** must use this computer's Wi-Fi address, for example `http://192.168.1.20:3100`. Set `PUBLIC_WEB_URL` in `.env` to that address too. Table QR codes use the address you opened the admin with, so open the admin by IP before printing QR codes.

Other commands:
- `npm test`: unit tests (pricing, tax, rounding, plans, receipts).
- `npm run test:e2e`: full flow against the running app.
- `npm run typecheck`: type-checks everything.
- `npm run reset`: **wipes all data** and loads the demo again.

## Architecture

```
 browsers / phones / kiosks / KDS / POS
              │  http :3100                       websocket
              ▼                                       │
   apps/web  (Next.js — every portal)                 │
              │  /api/* rewrite                       │
              ▼                                       ▼
   services/gateway :8080  ── rate limits, blocks /internal, proxies /socket.io ──┐
     │ /api/identity  /api/billing  /api/catalog  /api/orders  /api/print         │
     ▼             ▼             ▼              ▼            ▼                    ▼
  identity      billing       catalog        orders     print-notify          realtime
   :4001         :4002         :4003          :4004        :4006               :4005
  rp_identity   rp_billing    rp_catalog     rp_orders    rp_print          (socket.io)
     └──────────────┴──── Postgres LISTEN/NOTIFY event bus (rp_bus.outbox) ───────┘
```

Each service owns its own database. Services call each other over HTTP with a shared internal key, and publish events on the bus. The realtime service pushes those events to the right screens.

| Service | Owns |
|---|---|
| **identity** | Restaurants (merchants), outlets, users and roles (owner, manager, cashier, waiter, kitchen, super admin), PIN sign-in, devices and pairing codes, "log in as" support sessions, audit log |
| **billing** | Plans, add-ons, feature matrix, subscriptions, 30-day trials, payments, plan-change requests, demo leads, **entitlements** (what each restaurant may use), renewal reminder emails |
| **catalog** | Menu, categories, dishes, options and modifiers, promotions, images, stock, MenuLister menu appearance and themes |
| **orders** | Tables and QR tokens; orders from POS, QR, kiosk and mobile; bills (tabs) with merge, split and move; checkout with tax, service charge and 5-sen cash rounding; invoices and voids; shifts and cash drawer; KDS and ODS; reports and Excel export; customers, loyalty and feedback |
| **print-notify** | Network ESC/POS printing (receipts, kitchen tickets, drawer kick), daily sales report email |
| **realtime** | socket.io rooms per restaurant, outlet, guest order and menu; POS ↔ customer display relay |

Plan gating is enforced on the server by `requireFeature()` / `assertLimit()` in `packages/common`, and mirrored in the UI with lock icons and upgrade prompts. The Super Admin can edit plans, prices, features and limits, and can override them per restaurant.

### Where the two original apps went

| From **POS** | Now |
|---|---|
| Price, tax, cash rounding, invoice numbers (`sales.js`) | `packages/common/src/money.ts` and `services/orders/src/core.ts` |
| RFID dine-in tabs, merge, split (`tabs.js`) | Bills on tables in `services/orders`. RFID cards can be linked to tables. |
| ESC/POS receipts and drawer kick (`printer.js`) | `packages/common/src/escpos.ts`, shared by the server and the browser |
| POS screen, payment modal, customer display | `apps/web/src/app/(app)/pos/*` |
| Reports, Excel export, daily email | `services/orders/src/reports.ts` and `services/print-notify` |

| From **MenuLister** | Now |
|---|---|
| Guest menu UI (`MenuBrowseExperience`, Classic/Aurora themes, CSS) | `apps/web/src/modules/menu/MenuExperience.tsx`, same UI plus cart and ordering |
| Restaurant appearance settings | `catalog.restaurants` and Admin → QR menu design (with live phone preview) |
| Subscriptions, payments, customer portal | `services/billing` and the Restaurant Admin portal |
| Mamu Heritage demo menu | `scripts/data/mamu-heritage-menu.json`, loaded by `npm run setup` |

## Themes

| Portal | Theme |
|---|---|
| Website / pricing | Orange & white brand |
| Restaurant Admin | Warm cream with orange |
| Super Admin | Deep navy "control" with orange accent |
| POS | Dark charcoal, high contrast. Six more presets (midnight, forest, ember, pearl, sky, sunrise) are chosen per restaurant in Settings → POS screen. |
| Kiosk | Bright, giant touch targets, uses the restaurant's brand colour |
| KDS / ODS | Black with traffic-light ticket timers |
| QR menu | MenuLister's exact look, using the restaurant's accent colour |

## Printing

All printing is web-based. You choose the mode per restaurant in Settings, and can override it on each device from the POS ⋮ menu.

- **Print dialog**: 58/80 mm receipt layout. Works in any browser.
- **Bluetooth**: Chrome on Android or desktop. This is how a mobile POS prints at the table.
- **USB**: WebUSB in Chrome or Edge.
- **Network (IP:9100)**: done by the print service, so the server must be on the restaurant's network. Kitchen tickets also print automatically when an order is accepted.

## Not built yet (needs outside accounts)

These are marked as features in the plans, but they need provider accounts before they can be wired up:
- Online payment gateway (Billplz, iPay88, Stripe…)
- Delivery-platform integrations (GrabFood, Foodpanda)
- Accounting software sync (Excel/CSV export works today)
- Malaysia e-invoice (MyInvois)

Subscription payments are recorded by the Super Admin. A restaurant's plan changes outside the trial arrive as requests for you to confirm.

## Production checklist

- Set strong `JWT_SECRET` and `INTERNAL_KEY`, the real `PUBLIC_WEB_URL` and the SMTP `MAIL_*` values in `.env`.
- Use HTTPS. Web Bluetooth, WebUSB and fullscreen kiosk mode need it on anything other than localhost.
- Run `docker compose up --build`. It starts Postgres 16 and the app, and runs migrations on start.
- Back up Postgres. Uploaded images are kept in `DATA_DIR/uploads`; move them to S3-compatible storage when you scale.
