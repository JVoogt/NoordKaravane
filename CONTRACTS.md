# Shop contracts (backend <-> storefront <-> infra)

The Noord Karavane shop copies Soft Rebellion's architecture (Astro SSR storefront + Medusa v2 + Postgres/Redis on DockPi).
Phase 2 built `backend/`, `infra/`, `catalogue/`, `config/`. Phase 3 (storefront) must build against this file.
Anything here that the storefront has to enforce is marked **STOREFRONT MUST**.

## Hard rules
- The live landing page is the nginx container `noordkaravane` (port 8260, Traefik file `noordkaravane.yml`, dir `/home/voogiepi/docker/noordkaravane`). **The shop never touches it.** Shop stack: compose project `nkshop`, dir `/home/voogiepi/docker/nkshop`, Traefik file `nkshop.yml`, containers/images `nkshop-*`.
- Ports (UNVERIFIED on the Pi, check `ss -ltn` first): storefront 8550, medusa 8551, staging 8552/8553.
- Do not copy from Soft Rebellion: `infra/.env`, the WeTransfer zips, `source-assets/`, its `business.json` (holds a real person's bank details), its Cloudflare automation.
- Payments: **EFT only** (`pp_eft_eft`). Payfast provider is scaffolded and off (`PAYFAST_ENABLED=false`, untested).

## URL scheme (storefront is served under `https://noordkaravane.co.za/shop`)
Astro `base: "/shop"`. Only `/shop*` is routed to Astro; every other path on the apex is the static landing page.
| Page | Path |
|---|---|
| shop home / catalogue | `/shop/` |
| category | `/shop/category/<handle>/` (parent categories include their children) |
| product | `/shop/<handle>/`  (feeds and the Cloudflare purge already assume this) |
| cart / checkout | `/shop/cart`, `/shop/checkout` |
| order confirmed | `/shop/order/confirmed/<order id>`  (where checkout lands; NK emails do not link it) |
| sitemap | `/shop/sitemap.xml`  (the root `site/sitemap.xml` must reference it; root `robots.txt` too) |
Because `/shop/<handle>/` is a catch-all, reserved first segments are `cart`, `checkout`, `order`, `category`, `search`, `sitemap.xml`, `products` (images). No product handle may equal one of them (validate in phase 3).
Backend code must build storefront links with `shopUrl()` (`backend/src/lib/business.ts`), never bare `siteUrl()`.
Hostnames: `api.noordkaravane.co.za` (Medusa store API, `/feeds`, `/hooks`), `admin.noordkaravane.co.za` (`/app`, behind Cloudflare Access).

## Commerce model
- Region "South Africa", currency `zar`, prices tax-inclusive, amounts in major units (`1550` = R1,550). Sales channel "Webshop". Storefront uses the publishable key printed by the seed.
- Product handle = Woo slug. Categories (not collections) mirror Woo (`catalogue/categories.json`, 5 top-level, 12 children). `product.categories[].name` is the nav source.
- 53 products / 203 variants / 256 unique SKUs. Simple products carry one option `Default` = `Default` (hide it in the UI). Real options: `Colour`, `Size`, `T-shirt size`, `Jacket size`, `Capacity`, `Model`, `Flow rate`, `Flavour`, `Reflective gear`. Starter packs have two options (T-shirt size x Jacket size, 36 variants).
- `manage_inventory: false` everywhere: Woo exposes no stock counts. Every product is in stock until the owner says otherwise.
- Product `metadata`: `source_id`, `source_url` (old Woo page), `ship_tier` (`small|medium|bulky`), `tags`, `description_html` (rich Woo description; render it sanitised, `description` is the plain fallback), `dropship_supplier` (`the-first-responders` or null).
- Images: `/shop/products/<handle>-<n>.<ext>` (files in `storefront/public/products/`, to be converted to webp). The seed builds image URLs as `${IMAGE_BASE_URL or SITE_URL/shop}<src>`.

## Shipping (backend `modules/sa-courier`, rates in `config/business.json` `shipping`)
- Fulfilment provider `sa-courier` -> `fp_sa-courier_sa-courier`. Option ids (in `data.id`): `pudo-locker`, `tcg-door`, `workshop-collect`. Names: "Pudo Locker (locker-to-locker)", "The Courier Guy (door-to-door)", "Collect from the workshop (Pretoria North)".
- Priced by **total parcel weight in grams** (`variant.weight` x qty). Until real weights exist each variant carries its tier weight: small 500 g, medium 3000 g, bulky 15000 g. Pudo R99 (confirmed by the owner 2026-11-06); the other rates are still PLACEHOLDERS:  (<=1 kg), TCG R85 (<=1 kg) / R130 (<=5 kg) / R350 (heavier), collection free, free shipping over R2,500 for parcels up to 5 kg (never for bulky freight).
- **STOREFRONT MUST hide `pudo-locker` when the cart weight exceeds `pudo_max_weight_g` (1000 g).** The backend still lists it, priced at the TCG rate, because `calculatePrice` cannot throw (a throw breaks the whole shipping list). `validateFulfillmentData` rejects it with an error when someone selects it anyway.
- **STOREFRONT MUST clear/re-select the shipping method whenever cart contents change.** Medusa re-prices but does not re-validate a method after items are added, so a Pudo choice could survive a cart that became too heavy.
- **STOREFRONT MUST promise free delivery only on the courier's own terms**: post-discount total at or over `free_shipping_threshold_zar` AND total order weight (all lines, not per item) within `free_shipping_max_weight_g`. Rule and tests: `storefront/src/lib/free-delivery.ts`; it must match `shippingPrice` in the backend.
- Cart metadata set before completing (unchanged from SR): `pudo_locker` (required for Pudo), `marketing_consent`, `analytics_consent`, `meta_event_id`, `fbp`, `fbc`.
- Collection orders ship nothing: there is no "ready for collection" email yet (TODO). Use the manual fulfil flow for now.

## Orders, payments, emails
- Order reference prefix **`NK`** (`NK1042`), used as the EFT payment reference. EFT window `eft_payment_window_hours` (customer copy reads whole-day windows of 72 h or more as days), reminder after `eft_reminder_after_hours`, unpaid EFT orders auto-cancel (job `eft-unpaid-orders`). An order a code takes to R0 completes with no payment: it gets the `order-placed-free` email, the staff alert says "nothing to pay", and the job never touches it.
- Emails (SMTP provider, NK palette): `order-placed-eft`, `eft-reminder`, `payment-received`, `order-shipped`, `order-canceled`, `password-reset`, `dropship-supplier`, plus staff alerts `staff-new-order`, `staff-order-paid`, `staff-payment-no-order`.
- **Staff alerts**: `business.json` `staff_order_alerts` (a list; a single string also works) lists the staff addresses that get an email for every new order, every paid order and any payment captured with no order. If it holds no valid address (unset, empty, placeholders or typos), alerts go to `email_orders`; if neither is valid, nothing is sent and the backend logs an error. Real addresses go only in the Pi's gitignored `business.json`, never in `config/business.example.json`. The config is read once and cached at startup, so restart both the Medusa server and the worker after editing it.
- **Dropship**: variants whose SKU starts with a prefix in `business.json` `dropship_suppliers` (`TFR-` = The First Responders) trigger a `dropship-supplier` email to that supplier **on `payment.captured`**, not on order placement (EFT orders are unpaid at placement). If the supplier email is unusable (blank, a placeholder such as `{{TFR_SUPPLIER_EMAIL}}` / `REPLACE_ME`, or no @), the supplier is NOT emailed: the backend logs a warning (placeholder) or an error (typo) naming the supplier, prefix, SKUs and order, and the staff paid alert lists those lines as not notified, for staff to order or pack themselves.
- Feeds: `https://api.noordkaravane.co.za/feeds/meta.xml` and `/feeds/google.xml`; `custom_label_0` = first category.

## Owner inputs still open (blockers before launch)
- Every `{{PLACEHOLDER}}` in `config/business.json` (legal name/status, registration, VAT, emails, Information Officer, **bank details**, socials, `TFR_SUPPLIER_EMAIL`), then `cp config/business.json backend/src/config/business.json`.
- Real weights (or confirm tiers) and real courier prices; `catalogue/GAPS.md` lists the 52 products on tier weights and the 27 with generated SKUs. Override per product in `catalogue/overrides.json` (`{handle: {ship_tier, sku}}`), then re-run `catalogue/scripts/normalise_kampi.py`.
- Policies/legal copy (phase 3, adapt SR's `_LAWYER_REVIEW` approach), food-product labelling for the BoskampKos items, `store.kampi.co.za` (decided: it becomes the Kampi Store on this stack, with redirects from the old Woo URLs; see "Kampi storefront" below).

## Storefront as built (phase 3)
- `storefront/`: Astro 5 SSR (`@astrojs/node`, `base: "/shop"`), Preact islands, Tailwind 4, `@medusajs/js-sdk`. Dark NK theme (ink/paper/orange `#e95e1d`, Bebas Neue + Barlow) matching the landing page. Token names are kept from the shared structure but values flipped for dark (`paper*` = dark grounds, `ink*` = light foreground, `wine*` = orange accent).
- Every storefront link goes through `u()` (`src/lib/url.ts`); the landing page is linked raw (`LANDING = "/"`).
- Data: `src/lib/products.ts` reads Medusa (`PUBLIC_MEDUSA_URL`) or, when unset, `catalogue/products.json` + `categories.json` (offline preview; checkout disabled). Generic options/variants, nothing is T-shirt specific.
- Pudo rule enforced in `islands/Checkout.tsx`: Pudo hidden when cart weight (`variant.weight` x qty) > `pudo_max_weight_g`; a Pudo method left over from an earlier cart is dropped on load so the customer must re-pick. Collection (`workshop-collect`) skips the address fields and submits the workshop address.
- Product descriptions: Woo HTML from `metadata.description_html`, passed through `src/lib/sanitize.ts` (allow-list, all attributes dropped except safe `a[href]`).
- Content: `src/content/{pages,legal}/*.md`, placeholders filled from `config/business.json` at render time. Legal text is ADAPTED from Soft Rebellion's drafts and is **not lawyer reviewed**.
- Reserved first path segments (never product handles): see `RESERVED_HANDLES` in `src/lib/format.ts`.
- Discount codes: `islands/PromoCode.tsx` (logic in `src/lib/promo.ts`) renders once in Cart (order summary, under the totals) and once in Checkout (main column, directly above Place order; never inside the summary, which renders twice). Input is trimmed, whitespace removed and uppercased before sending; Enter in the field applies the code and never submits the checkout form. One code per order is pre-checked before any request (automatic promotions not counted), and the backend refusal is matched with `/one discount code/i`. Every failure shows one inline message (a 400 is matched on Medusa's message: `/is invalid/i` invalid, `/one discount code/i` one code, `/already completed/i` "This order was already placed. Refresh the page.", any other 400 generic; only a fetch `TypeError` is the network message). Re-entering the code already on the cart says "That code is already applied to this order." Subtotal and line amounts show the pre-discount values (`original_item_total`, line `original_total`), and so does Delivery (`original_shipping_total`, the summary and the selected option label read the same `shipping_methods[0]`), so a code that discounts shipping is subtracted once; free-delivery progress stays on `item_total`. While a code request runs, quantity, Remove, delivery choice and Place order are locked, and the code field is locked while the cart changes elsewhere (placing, choosing delivery, a quantity change), so responses never land out of order. After a code changes the Checkout cart, the delivery option prices are calculated again. A code dropped by a delivery change is announced once in the code field. The cart cookie is cleared only when Medusa answers 404 or the cart is completed; an outage keeps the cookie and Cart and Checkout show the network message. `place()` re-reads the cart after its update and stops before payment when a shown code dropped out ("Your discount code no longer applies...") or the total moved from the one shown ("Your total changed..."); a second click places the order at the shown total.
- Not done yet (go-live checklist): link the shop from the landing page nav, add `Sitemap: https://noordkaravane.co.za/shop/sitemap.xml` **and the `/shop/...` Disallow lines** (cart, checkout, order, api, filter params) to the ROOT `site/robots.txt` (crawlers ignore `/shop/robots.txt`), add the shop to the root sitemap, Cloudflare rules for `/shop*`, and a first run against a real Medusa + Postgres (seed, EFT order, emails, dropship, Pudo weight guard with real cart data).

## Vouchers (single-use discount codes issued by a signed hook)
Code: `backend/src/lib/vouchers/*` (logic), `backend/src/api/hooks/vouchers/` (routes), `backend/src/workflows/hooks/vouchers.ts` (order lifecycle), `backend/src/scripts/import-vouchers.ts`, `backend/src/scripts/voucher-probe.ts`. Real terms, caps and the secret live only on the Pi (`config/business.json`, `infra/.env`), never in git.

### Endpoints
- `POST /hooks/vouchers`: issue. Body (JSON, strict, unknown keys rejected): `{"program": "<name>", "ref": "<ref>", "email": "<email>"}`. `program` matches `^[a-z0-9-]{1,40}$`, `ref` matches `^[A-Za-z0-9-]{1,40}$` (no underscore), `email` is a valid address of at most 254 chars. The body can never carry terms.
- `GET /hooks/vouchers/report?program=<name>&month=<YYYY-MM>`: report. The program does not need to be in config (so `import-woo` works).
- Both answer **404** while `VOUCHER_HOOK_SECRET` is unset or empty.
- Auth headers: `x-nk-timestamp` (unix seconds, decimal string) and `x-nk-signature` (lowercase hex HMAC-SHA256, 64 chars, key `VOUCHER_HOOK_SECRET`).
  - Signing string for POST: `${timestamp}.${rawBody}` (the exact bytes sent).
  - Signing string for GET: `${timestamp}.${originalUrl}` (path plus query exactly as sent, for example `/hooks/vouchers/report?program=kampi-review&month=2031-07`; never rebuilt).
  - Window: plus or minus 300 s. A replay inside the window is harmless (issuing is idempotent, the report is read-only).

| Status | Body | When |
|---|---|---|
| 201 | `{code, expires_at, value, min_spend, currency: "zar", used}` | created |
| 200 | the same shape | the code already exists for this `(program, ref)` (including a concurrent request that won) |
| 400 | `{"message": ..., "type": "invalid_data"}` | **pre-route**: malformed JSON sent as `application/json` is answered by Medusa's own body parser before the route runs, before the signature check and even with the secret unset. Callers must not expect `{error}` for it. Nothing is written |
| 400 | `{"error": "invalid_body"}` | a correctly signed raw body that is not JSON (for example `text/plain` or `application/x-www-form-urlencoded`), or a body that fails the strict schema |
| 400 | `{"error": "unknown_program"}` | program missing, disabled or invalid in config |
| 400 | `{"error": "program_ended"}` | the program itself ended: a fixed `ends_at` program whose end is not later than now. Nothing is created |
| 400 | `{"error": "campaign_ended"}` | the program is live but a new code's cohort campaign (this SAST month) already ended, for example after its end was edited in admin. Logged at **warn** with the campaign identifier (staff must act). Nothing is created and the campaign is never extended by the hook (that would move every issued code's expiry); to reopen the month, move the campaign's end in admin |
| 401 | `{"error": "unauthorized"}` | missing headers, malformed, bad or stale signature (the reason is logged, never returned) |
| 415 | `{"error": "unsupported_content_type"}` | no raw body to verify: a content type the body parser does not keep (anything but JSON, text or urlencoded, for example `application/octet-stream` or multipart) or an empty body. Checked before the signature. A urlencoded body keeps its raw bytes, so it is not a 415: it gets 401 unless correctly signed, then 400 `invalid_body`. Nothing is written |
| 409 | `{"error": "revoked"}` | the derived code exists but was deleted in admin or is not `active`. Deleting or deactivating a code revokes it; it is never re-minted |
| 429 | `{"error": "cap_reached"}` | the program's cohort campaign already holds `monthly_cap` codes |
| 500 | `{"error": "expiry_unknown"}` | the code's campaign is missing or has no `ends_at`, so no `expires_at` can be given (never an empty string). Logged at error level with program and ref; nothing is created. Fix the campaign in admin |
| 500 | `{"error": "internal"}` | anything else (logged with program and ref, never the email) |
| report 200 | `{issued, redeemed, discount_value_zar, unreadable_orders}` | `unreadable_orders` counts redeeming orders whose originating cart could not be read: they are left out of `redeemed` and `discount_value_zar` (also logged at warn as `vouchers.report cart not found, orders not counted`). Non-zero means the report undercounts; check those orders in admin |
| report 400 / 401 | `{"error": "invalid_query"}` / `{"error": "unauthorized"}` | |

- `expires_at` is the cohort campaign's `ends_at`; `value` and `min_spend` are the terms stored at issue time; `used` is `promotion.used >= limit`.
- Logging: `vouchers.issue {"program","ref","result"}` with result `created | existing | cap | revoked | ended | campaign_ended | expiry_unknown | error | invalid_body | unknown_program`; `campaign_ended` is logged at warn and adds `"campaign": "<campaign_identifier>"`. For `invalid_body`, `program` and `ref` are logged only when each matches its own pattern, else `null`. Auth failures log `vouchers.auth rejected: <reason>` with reason `missing_headers | malformed | stale_timestamp | bad_signature` (`malformed`: a non-decimal timestamp or a signature that is not 64 lowercase hex chars; `stale_timestamp`: outside the window, so check the caller's clock); the signature and the secret are never logged. A missing raw body logs `vouchers.issue rejected: unsupported_content_type`. The body and the email are never logged; the promotion stores only `metadata.email_hash` (sha256 of the trimmed, lowercased email).

### Config (`business.json` -> `voucher_programs`)
`{ "<name>": { value_zar, min_spend_zar, validity_days | ends_at, code_prefix, monthly_cap, enabled } }`. Name `^[a-z0-9-]{1,40}$`; `value_zar` and `min_spend_zar` positive integers (rand, VAT inclusive); exactly one of `validity_days` (integer 1 to 365) or `ends_at` (ISO datetime **with offset**); `code_prefix` `^[A-Z0-9]{1,8}$`; `monthly_cap` integer of at least 1; `enabled` boolean. An invalid entry is dropped and logged once per process, on the first issue request after boot, whatever program it names (`[vouchers] voucher_programs entry dropped, program "<name>" is OFF until fixed (fix business.json, then restart the server and the worker): <reason>`); it never takes the shop down. Keys starting with `_` are ignored. `config/business.example.json` holds disabled placeholders only. The config is cached per process: **restart the Medusa server and the worker after editing `voucher_programs`**.

### Codes, campaigns, promotions
- Code: `${code_prefix}-${REF}-${S}`, all uppercase. `REF` is the ref uppercased; `S` is the first 7 Crockford base32 chars (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`) of `HMAC-SHA256(VOUCHER_HOOK_SECRET, program + ":" + ref)`, with the ref's case kept inside the HMAC (`abc` and `ABC` give different codes). Every code matches `^[A-Z0-9-]+$`.
- Cohort campaign per program and **issue month in Africa/Johannesburg time** (UTC+2, no DST): identifier and name `${program}-${YYYY-MM}`, `starts_at` null, `ends_at` = the fixed program `ends_at` if set, else the first instant of the next SAST month plus `validity_days` days minus 1 ms. So every code lives at least `validity_days`.
- Promotion: `type standard`, `status active`, `is_automatic false`, `is_tax_inclusive true`, `limit 1`, a fixed `order`-level discount (`allocation across`, `currency_code zar`) of `value_zar`, one rule `MIN_SPEND_ATTRIBUTE gte min_spend_zar`, and `metadata {program, ref, email_hash, value_zar, min_spend_zar, source: "hook" | "import"}`. The hook and the import share one creator.
- **`MIN_SPEND_ATTRIBUTE = "original_item_total"`**, measured on Medusa 2.22.2 + Postgres by the probe: it is the VAT-inclusive, pre-discount shelf total, with or without a tax region, and it survives cart refreshes. `item_total` is post-discount (a minimum on it cancels itself on the next refresh); `item_subtotal` and `original_item_subtotal` are ex VAT once a tax rate exists (a cart exactly at the minimum would fail).
- Staff minting a code in admin (for example a competition prize) must type it in **UPPERCASE**: Medusa matches codes exactly and the storefront uppercases what the shopper types.

### Report semantics
- Campaigns are selected by identifier **prefix** `${program}-${month}`, so for `import-woo` campaigns (`import-woo-YYYY-MM-DD`) the month is the **expiry** month.
- `issued` = promotions in those campaigns (deleted ones excluded).
- A redemption is one `order_promotion` link from one of those promotions (deleted ones **included**, so deleting a code after it was redeemed does not erase the redemption) to an order whose `status` is not `canceled`, that is not a draft order (`status` `draft` or `is_draft_order` true), that has an `order_cart` link (so a converted draft order never counts), **and** whose originating cart carried a line-item or shipping-method adjustment with that code at completion (the same source as the cancel revert; a code added to the order later, by an order edit, never counts). `redeemed` counts redemptions; `discount_value_zar` sums `metadata.value_zar` (fallback `application_method.value`). `promotion.used` is never read, so a cancelled order never counts and a redeem, cancel, redeem sequence counts once. An order linked to a cart that cannot be read is not counted; the report logs `vouchers.report cart not found, orders not counted {"program","month","missing"}` once at warn.

### Store behaviour (measured, Medusa 2.22.2)
- Unknown code on `POST /store/carts/:id/promotions`: `400 {"type": "invalid_data", "message": "The promotion code <CODE> is invalid"}`.
- An existing code that does not apply (below the minimum, campaign ended, already used): **200**, and the code is simply **absent** from `cart.promotions` (discount 0). Medusa does not say why. A code present in `cart.promotions` with no adjustment ("inactive") was not observed but is handled.
- Totals with a code applied: `original_item_total` and line `original_total` are pre-discount; `item_total` and line `total` are **post-discount**; `subtotal` and line `subtotal` are pre-discount (ex VAT once a tax rate exists). **STOREFRONT MUST** show the pre-discount amount as the subtotal before subtracting `discount_total`, never `item_total`, or the discount is counted twice.
- Two carts holding the same unused code that complete concurrently: one order is created, the other completion fails with `Promotion usage exceeds the limit.`.
- A cart update that refreshes the cart (the checkout's `cart.update` with email and addresses) keeps the code but **re-prices shipping**: the courier's free-shipping basis is `item_total`, which is post-discount, so a discount that takes it below the free-shipping threshold turns free delivery into paid delivery and the total goes up. **STOREFRONT MUST** compare the total after that update with the total the shopper saw and stop before payment when it moved.

### Order lifecycle (workflow hooks in `backend/src/workflows/hooks/vouchers.ts`)
- **A cancel gives the code back, for cart orders only, and only what checkout used up.** Only `completeCartWorkflow` registers promotion usage: from the **cart's** line-item and shipping-method adjustments, with the cart's customer and email, and in the same step it links the order to its cart (`order_cart`). A completed cart's adjustments are frozen (Medusa 2.22.2 refuses every cart workflow that touches items, shipping or promotions once `completed_at` is set), so they stay what usage was registered for. Its customer and email are not frozen (`transferCartCustomerWorkflow` has no completed check), which matters only for per-attribute campaign budgets keyed on customer or email; vouchers use none. So `cancelOrderWorkflow.hooks.orderCanceled` reverts only when the cancelled order has an `order_cart` link, and then reverts exactly the codes that carried an adjustment on that **originating cart** at completion (hook-issued, imported or admin-minted), deduplicated, amounts summed, one action per code, with the cart's customer context. A code that appears only on the order's adjustments (added later by an order edit, claim or exchange with `carry_over_promotions`) registered no usage and is never reverted; neither is a code linked to the order without an adjustment. An order without that link (a draft order, converted or not) registered no usage: nothing is reverted and it logs `vouchers.revert skipped (not a cart order) {"order_id","codes"}` (the order's own codes). A link to a cart that cannot be read logs `vouchers.revert skipped (cart not found) {"order_id","cart_id","codes"}` (the order's own codes) at warn and reverts nothing. A cart order whose cart carried no code at completion reverts nothing and, when the order itself carries codes (added later), logs `vouchers.revert skipped (no cart adjustments) {"order_id","codes"}` at info. Medusa 2.22.2 does not revert usage on cancel by itself. Covers the EFT unpaid auto-cancel job, admin cancels and scripts.
  - Logs `vouchers.revert {"order_id","reverted","skipped"}`: `reverted` are the codes whose `used` went down, `skipped` the rest (Medusa reverts only active promotions in a running campaign; a cancel after the campaign ended or after the code was revoked changes nothing, and the report still excludes the order). An unknown order id logs `vouchers.revert skipped (order not found) {"order_id"}` at warn. A failure before or during the revert (including a failed `order_cart` read) logs `vouchers.revert failed {...}` at error level and never fails the cancel. When the revert went through but the read that tells `reverted` from `skipped` fails, it logs `vouchers.revert done, verification read failed {"order_id","codes","message"}` at warn instead.
  - **Staff:** do not apply a customer's code to a draft order (it does not use up the code, so the customer can still redeem it once). On an order edit, claim or exchange of a shop order, **do not carry promotions over or add a code**. This is defence in depth, no longer the only guard: the cancel revert reads the originating cart, so a code added by an edit is never given back. Measured on Medusa 2.22.2: `carry_over_promotions` refuses any fixed promotion whose allocation is not `each`, so an order holding a hook or import code (fixed, `across`) cannot carry promotions over at all.
- **One code per order.** A cart holds at most one non-automatic code. Message, verbatim: `Only one discount code can be used per order.` (HTTP 400, `type invalid_data`).
  - The `updateCartPromotionsWorkflow` validate hook refuses a change that would grow the count past one, on all three store routes that accept `promo_codes`: `POST /store/carts/:id/promotions`, `POST /store/carts/:id` and `POST /store/carts` (measured: all three answer 400 with the message, and no two-code cart is created). Refreshes (add item, quantity, the checkout update) and removals are never refused; re-adding the same code passes.
  - Backstop: the `completeCartWorkflow` validate hook refuses to complete a cart holding more than one non-automatic code (measured with a forged second link: refused, no order, no usage).
  - **STOREFRONT MUST** uppercase codes, derive promo state from `cart.promotions` on every cart object, allow at most one code (automatic promotions, `is_automatic: true`, are not counted) and match the backend refusal with `/one discount code/i`.
- **One handler per hook.** Each Medusa workflow hook takes exactly one handler; a second one anywhere throws `Cannot define multiple hook handlers for the <name> hook` at boot. Any later logic on `cancelOrderWorkflow.hooks.orderCanceled`, the `updateCartPromotionsWorkflow` validate hook or the `completeCartWorkflow` validate hook goes in `backend/src/workflows/hooks/vouchers.ts`.
- **Upgrade check.** After any Medusa upgrade, `grep -n "revertUsage\|promotion" backend/node_modules/@medusajs/core-flows/dist/order/workflows/cancel-order.js` must still print nothing. If Medusa starts reverting usage on cancel itself, remove our revert hook (probe Part A can no longer tell, because our hook is loaded). Then rerun the probe. The revert and the report also rely on two Medusa 2.22.2 behaviours: a completed cart's adjustments are frozen (they stay what usage was registered for), and `carry_over_promotions` refuses a fixed promotion with `across` allocation. After an upgrade, probe Part B S-B14.2b and S-B14.10 to S-B14.12 must still pass.

### Import (cutover, `import-vouchers.ts`)
- `VOUCHERS_IMPORT_FILE=<rows.json> [VOUCHERS_IMPORT_DRY_RUN=1] npx medusa exec ./src/scripts/import-vouchers.ts`. The dry run prints the plan, rejections and campaign extensions and writes nothing. Prints `VOUCHERS_IMPORT_SUMMARY {dry_run, created, planned, skipped_existing, skipped_expired, campaigns_extended, campaigns_open_ended}`. Never commit an import file.
- Rows (a JSON array), prepared from the Woo REST coupon export: `amount` -> `value_zar`, `minimum_amount` -> `min_spend_zar`, `date_expires_gmt` + `Z` -> `ends_at`, plus `program` (for example `import-woo`); keep `code`, `discount_type`, `usage_limit`, `usage_limit_per_user`, `usage_count`, `product_ids`, `excluded_product_ids`, `product_categories`, `excluded_product_categories`, `email_restrictions`, `free_shipping`, `exclude_sale_items`, `maximum_amount`, `limit_usage_to_x_items` under their Woo names. Keep **only** these keys (any other key rejects the row). Copy `amount`, `minimum_amount` and `maximum_amount` **as exported** (decimal strings such as `"50.00"` and `"0.00"` are fine) and keep **every** row, used and expired ones included: the importer decides.
- Fixed order per row: (1) a missing code, or an `ends_at` that is missing, unparseable or without an offset, is rejected; (2) a used coupon (`usage_count` not the integer 0) is rejected **whatever its expiry**; (3) an expired row is skipped (logged) and no other check runs on it; (4) every live row must be a single-use fixed-cart coupon with a minimum spend: `discount_type` `fixed_cart`, `usage_limit` 1, `usage_limit_per_user` null or 1, a whole-rand `value_zar` of at least 1 and `min_spend_zar` of at least 1 (an integer or a zero-fraction decimal string; `"50.50"` is rejected), no product, category or email restriction, `free_shipping` and `exclude_sale_items` false, `maximum_amount` no cap, `limit_usage_to_x_items` null or 0. Duplicate live codes (after uppercasing) are rejected.
- Any rejected row aborts the run: every rejection is printed with its index and reason, the exit code is non-zero and **nothing is written**. A write failure after the plan passed (for example the DB going away mid-run) logs `vouchers.import failed {created, planned, failed_campaign, failed_code, campaigns_extended, campaigns_open_ended, message}` and exits non-zero; the codes before it stay created, and a rerun skips them. Rows are never coerced (a percentage, multi-use or per-product coupon is not translated).
- Codes are uppercased. Codes that already exist (including deleted ones) are skipped, so a rerun is safe. One campaign per program and **SAST date** of `ends_at` (`import-woo-YYYY-MM-DD`), ending at the latest row `ends_at` in that group; a rerun extends an existing campaign's end to a later row, never shortens it, and never touches an existing campaign without an end (open-ended stays open-ended, in the dry run and the real run alike). Dated rows that join such a campaign never expire, so the run warns `vouchers.import warning: dated rows join an open-ended campaign, so they never expire {"campaign","rows_ends_at","codes"}` and lists the campaign in `campaigns_open_ended`; give the campaign an end in admin if that is not intended.

### Accepted drawbacks
- Cap overshoot: counting then creating is not atomic, so concurrent issues at the cap can overshoot by at most (concurrent requests - 1).
- Secret rotation changes every derived code: a repeat `(program, ref)` after a rotation creates a second promotion (it counts against the cap). **Kampi v2 MUST store the codes it was issued and MUST NOT re-request them after a rotation.**

### Probe (real Medusa check; rerun after any Medusa upgrade)
Never against production. It refuses to run unless `VOUCHER_PROBE=1` and the `DATABASE_URL` database name contains `probe` or `staging`. On a throwaway stack (fresh DB, `npx medusa db:migrate && npm run seed`, `BUSINESS_CONFIG_PATH` pointing at a scratch config with enabled test programs `kampi-review` and `probe-cap2` with `monthly_cap` 2):
- Part A (before the hooks file exists, or knowing it records with hooks loaded): `VOUCHER_PROBE=1 VOUCHER_PROBE_PART=attributes VOUCHER_PROBE_MIN=<min> VOUCHER_PROBE_VALUE=<value> npx medusa exec ./src/scripts/voucher-probe.ts`. Needs a fresh DB; deletes the tax region it creates.
- Part B: `VOUCHER_PROBE_PART=service` (service, report, cancel revert including a converted draft order that must give nothing back and an order edit with `carry_over_promotions` whose added code must not be given back, completion backstop).
- Part C, last: `VOUCHER_PROBE_PART=lifecycle` with a scratch config whose `eft_payment_window_hours` and `eft_reminder_after_hours` are 0, passed only to that process (it runs the EFT job, which cancels every unpaid EFT order in the DB).
- Each part prints `VOUCHER_PROBE_SUMMARY {json}` and exits non-zero when a check fails.

## Kampi storefront
The Kampi Store (`store.kampi.co.za`, on this stack) is the same storefront code built with `BRAND=kampi`, selling NK's catalogue through its own sales channel. NK is the seller of record on every Kampi order. Real ids, keys and Kampi display values live only on the Pi (`config/business.json` copies, `infra/.env`), never in git.

### Sales channel, key and auto-link (backend)
- `backend/src/lib/channels.ts`: `KAMPI_CHANNEL_NAME = "Kampi"` (description `store.kampi.co.za`) and `KAMPI_KEY_TITLE = "Kampi"` (a publishable key).
- `make -C infra kampi-channel` runs `backend/src/scripts/setup-kampi-channel.ts` (compiled `./src/scripts/setup-kampi-channel.js`). Idempotent: it finds or creates the channel and the key, links the key to **exactly one channel** (the Kampi one; any other channel is removed from that key, and the script fails if it cannot), links the channel to the stock location `Noord Karavane Workshop` (so shipping options list for Kampi carts), links every product, re-reads and asserts all of it, and prints `KAMPI_SALES_CHANNEL_ID=...`, `KAMPI_PUBLISHABLE_KEY=...` and `kampi-channel {"channel_created","key_created","location_linked","products_linked","products_total"}`.
- Subscriber `backend/src/subscribers/product-channel-link.ts` (`product.created`): a new product is linked to the store's default channel plus every id in `brands.kampi.sales_channel_ids` that exists in this database (staging and production share one config, so the other database's ids are dropped).
- New workflow hooks (cart, order, promotion) go in `backend/src/workflows/hooks/vouchers.ts`: each Medusa hook takes exactly one handler (see Vouchers, Order lifecycle).

### Config: `business.json` -> `brands.kampi`
```json
"brands": { "kampi": {
  "sales_channel_ids": ["sc_..."],
  "name": "Kampi Store",
  "shop_url": "https://store.kampi.co.za",
  "logo_url": "https://store.kampi.co.za/kampi/logo-email.png",
  "palette": { "ink": "#2c2c2c", "paper": "#fcf6e3", "accent": "#5f6f3a", "muted": "#5a5034" },
  "from_name": "Kampi Store",
  "tagline": "...", "whatsapp": "...", "instagram": "...", "facebook": "..."
} }
```
- Required: `sales_channel_ids` (non-empty list, each matching `^sc_[A-Za-z0-9]+$`; list every database's Kampi id), `name`, `shop_url` (`https://`, no trailing slash), `palette` (four `#rrggbb`), `from_name`. Optional: `logo_url` (`https://` or null), `tagline`, `whatsapp`, `instagram`, `facebook`.
- A value is unusable when it is empty after trim or holds `{{` or `REPLACE_ME` (`usableValue`). An unusable **required** key makes the whole block invalid: `kampiBrandConfig()` returns `null`, logs `[business] brands.kampi invalid: <reason>; Kampi orders use NK branding` once per process, and Kampi orders get NK emails. An unusable optional key is dropped with a one-time warning. **Leave an optional key out** rather than setting it to `""`: a blank value only adds that warning.
- `kampiChannelIds()` validates the ids on their own, so the product auto-link, the staff channel label and the CAPI skip keep working when a display key is broken.
- `config/business.example.json` holds an invalid placeholder block on purpose, so a fresh checkout behaves exactly like NK.
- Two copies on the Pi, both edited (back up each as `business.json.bak-<YYYYMMDD-HHMMSS>` first, check each with `python3 -m json.tool`): `/home/voogiepi/docker/nkshop/config/business.json` (mounted at `/config`) and `/home/voogiepi/docker/nkshop/backend/src/config/business.json` (bundled fallback). Then restart `medusa-server` and `medusa-worker`: the config is read once per process.
- **Positive validity probe after every edit.** `kampiBrandConfig` is lazy, so a quiet log after a restart proves nothing. Run in **both** containers, with the channel id that `kampi-channel` printed:
  ```bash
  for c in nkshop-medusa-server nkshop-medusa-worker; do
    DOCKER_API_VERSION=1.41 docker exec -w /app "$c" node -e 'const b=require("./src/lib/business.js");const id=process.argv[1];console.log(JSON.stringify({kampi_valid:b.kampiBrandConfig() !== null,brand:b.brandFor(id).key,has_id:b.kampiChannelIds().includes(id)}))' "<sales channel id>"
  done
  ```
  Each must print `{"kampi_valid":true,"brand":"kampi","has_id":true}`. Anything else: fix the block, restart, probe again.

### Brand resolution (backend `backend/src/lib/business.ts`)
- `brandFor(salesChannelId)` returns the Kampi brand only when `kampiBrandConfig()` is valid and lists that id; otherwise NK. `brandByKey("kampi")` with no valid block also returns NK. `shopUrl()` with no argument is NK's `/shop` URL, unchanged.
- The Kampi brand's seller line is `<name>, sold and fulfilled by <legal_name>` (the top-level NK `legal_name`).

### Emails
- Branded per channel: `order-placed-eft`, `eft-reminder`, `payment-received`, `order-shipped`, `order-canceled`. NK output for them is unchanged.
- Always NK: `password-reset`, `dropship-supplier`. Staff alerts are always NK-branded (`staff-new-order`, `staff-order-paid`, `staff-payment-no-order`): `staffOrderEmailData` drops `brand`, so a Kampi order's alert has NK's From header and shell. Alerts carry a `Channel: NK` or `Channel: Kampi` line, and Kampi orders get the subject prefix `[Kampi] `.
- From header (`fromHeader` in `backend/src/modules/notification-smtp/from.ts`): NK unchanged; Kampi uses `from_name` as the display name with NK's authenticated sender address. Reply-To stays NK's `email_general` (staff alerts: the customer's address).
- Kampi footer: the reply line, the seller line, then one legal line joining with ` · ` only the segments whose value is usable (`Reg. no.`, `VAT no.`, physical address); no usable segment means no legal line. Then a link to `shop_url`.

### Storefront build: `BRAND`
- `BRAND` is `nk` (default when unset) or `kampi`; anything else fails the build with `Unknown BRAND "<v>" (expected nk or kampi)`. It is **build-time only**: `astro.config.mjs` inlines it as the bare constant `__BRAND__` (never `import.meta.env.BRAND`, which Astro turns into a runtime `process.env.BRAND` read). The runtime image has no `BRAND` and no code reads it at runtime.
- `nk`: base `/shop`, NK look. `kampi`: base `/`, Kampi look, copy and legal pages (`src/content/kampi/`), `security.allowedDomains` = `store.kampi.co.za` only.
- An unset `BRAND` builds NK **silently**. Compose passes `BRAND: kampi` to `storefront-kampi`; both Dockerfiles label the image `org.noordkaravane.storefront.brand=<brand>`, and `make build` / `make build-storefront-kampi` fail unless the Kampi image's label says `kampi`.
- Hand builds (outside compose) need both the `config` build context and the arg: `docker build --build-context config=../config --build-arg BRAND=kampi -f Dockerfile .` from `storefront/`. The guard in `npm run build` reads `config/business.example.json` from that context; `infra/docker/storefront.Dockerfile` also copies `config/business.json`, so that file must exist in `config/`.

### Container and env mapping (compose service `storefront-kampi`)
Container `nkshop-storefront-kampi`, image `nkshop-storefront-kampi` (`:<sha>`, `:latest`, `:prev`), host port `${PORT_WEB_KAMPI:-8554}` (staging: `nkshop-staging-storefront-kampi`, 8555, profile `staging-kampi`). Runtime hardening, limits (384 MB) and healthcheck as `storefront`. The container sees the standard names the code reads; `env()` reads the runtime value first and the build-time inlined one second, so both carry the Kampi source where both exist. Every `KAMPI_*` source has a `:-` default, so an `.env` without them still serves every NK target.

| Container name | Build arg | Runtime env | Source in `infra/.env` |
|---|---|---|---|
| `BRAND` | `kampi` (literal) | not set | none |
| `PUBLIC_MEDUSA_URL` | yes | yes | `PUBLIC_MEDUSA_URL` (shared with NK) |
| `PUBLIC_MEDUSA_PUBLISHABLE_KEY` | yes | yes | `KAMPI_PUBLIC_MEDUSA_PUBLISHABLE_KEY` (from `make kampi-channel`) |
| `PUBLIC_SITE_URL` | yes | yes | `KAMPI_PUBLIC_SITE_URL`, default `https://store.kampi.co.za` |
| `PUBLIC_GA4_ID` | yes | yes | `KAMPI_PUBLIC_GA4_ID` |
| `PUBLIC_META_PIXEL_ID` | yes | yes | `KAMPI_PUBLIC_META_PIXEL_ID` |
| `PUBLIC_TURNSTILE_SITE_KEY` | yes | yes | `KAMPI_PUBLIC_TURNSTILE_SITE_KEY` |
| `TURNSTILE_SECRET` | no | yes | `KAMPI_TURNSTILE_SECRET` |
| `TURNSTILE_HOSTNAMES` | no | yes | `KAMPI_TURNSTILE_HOSTNAMES`, default `store.kampi.co.za` |
| `BREVO_API_KEY`, `CONTACT_TO`, `CONTACT_FROM` | no | yes | shared with NK (the contact form sends through NK's Brevo account) |
| `BREVO_LIST_ID` | no | **not set** | none |
| `MEDUSA_INTERNAL_URL` | no | `http://medusa-server:9000` | none |
| `NODE_ENV`, `HOST`, `PORT`, `TZ`, `NODE_OPTIONS` | no | as `storefront` | shared |

- The Kampi build has no newsletter: `/api/newsletter` answers 404 (the route is brand-gated because the code would otherwise fall back to list 4).
- `STORE_CORS` must include `https://store.kampi.co.za`.

### URL scheme on `store.kampi.co.za` (base `/`)
| Page | Path |
|---|---|
| home | `/` |
| product | `/<handle>/` |
| category | `/category/<handle>/` |
| cart / checkout | `/cart`, `/checkout` |
| order confirmed | `/order/confirmed/<id>` (linked from the Kampi order-placed, EFT-reminder and payment-received emails) |
| sitemap / robots | `/sitemap.xml`, `/robots.txt` |
- `RESERVED_HANDLES` (`storefront/src/lib/format.ts`) adds the old Woo first segments: `product`, `product-category`, `product-tag`, `shop`, `my-account`, `terms-conditions`, `privacy-policy`, `refund_returns`, `home`, `feed`, `page`, `sitemap_index.xml`. No product handle may equal one.
- Old Woo URLs answer 301 (Kampi build only) per the table in `storefront/src/lib/woo-redirects.ts` (`wooRedirect`, frozen lists of the Woo product slugs and categories). `node storefront/scripts/redirect-smoke.mjs <origin>` checks them against a running Kampi build.
- Kampi legal pages (`src/content/kampi/legal/`) are adapted from the NK drafts and are **not lawyer reviewed**. They name NK's legal entity as the seller.
- Product images stay on NK's hosts (`https://noordkaravane.co.za/shop/products/...`, `cdn.noordkaravane.co.za`); the Kampi CSP allows both (`infra/traefik/kampi-store.yml.example`).

### NK-only
- Meta CAPI goes out only for orders on NK's own channel (the store default), so Kampi orders send none (the pixel is NK's). The product feeds (`/feeds/meta.xml`, `/feeds/google.xml`) stay NK-only (NK URLs).
