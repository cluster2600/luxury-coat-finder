# New sources: eBay and Japan

Status and plan as of 2026-12-02. The search covers five marketplaces today
(Vestiaire, Grailed, Vinted, ricardo.ch, tutti.ch) plus Sanpetuna by URL. The
goal is more supply: eBay (Europe and UK) and Japanese second-hand markets.

## Ground rules

- Official APIs first. A site that refuses our automated browser (bot check,
  "press & hold", error page) is not scraped around. eBay's website already
  refuses Browser Run, so eBay comes in only through its API.
- Credentials live in Cloudflare (Worker secrets or the Secrets Store), never in
  the repo or in chat.

## eBay

### What eBay publishes on GitHub (github.com/eBay)

About 100 active repositories. Only a few matter for a buyer-side search tool.

| Tool | What it is | Use for this project |
|---|---|---|
| [npm-public-api-mcp](https://github.com/eBay/npm-public-api-mcp) | Official MCP server: searches eBay's OpenAPI specs and GraphQL schema, makes read-only REST/GraphQL calls. `npx -y @ebay/npm-public-api-mcp`, Node 22+. Needs `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` (application token mode is enough for public listings). Local stdio only. | Exploring queries, categories and filters from Claude Code before coding them. Not usable by the Worker's scheduled scans. |
| ebay-oauth-nodejs-client (also Python, Java, C#, Android) | Gets OAuth tokens from the app keys | Not needed: the client-credentials token is one HTTP call, written directly in the Worker. |
| taxonomy-sdk | Tracks category aspects (size, material, length…) as they change | Use the Taxonomy API directly to find the men's coats category and aspect names for filters (e.g. material, size). |
| FeedSDK / FeedSDK-Python | Downloads whole item feeds as gzipped TSV | Requires approved Buy API Feed access. Out of reach for a personal project. |

Not relevant here:

- Seller SDKs (order-management, listing-management, marketing-and-promotions,
  account-management, analytics-and-reporting, offers-and-leads, communication,
  listing-metadata, trading-api; Java/PHP/.NET): for running an eBay shop.
- digital-signature-*: required only for some EU/UK seller financial APIs.
- event-notification-*: seller notifications. One related step: when creating
  the keyset, choose the **exemption** for marketplace account deletion
  notifications (we store no eBay user data).
- public-api-migration-skills: migrating from legacy eBay APIs; nothing to migrate.
- Infrastructure and UI projects (NuRaft, HomeStore, Jungle, evo-web,
  nice-modal-react, …): unrelated.

### Plan

1. **Keys** (owner step): developer.ebay.com → Application Keys → Production →
   Create a keyset; choose the account-deletion exemption. Store them:
   ```
   npx wrangler secret put EBAY_CLIENT_ID
   npx wrangler secret put EBAY_CLIENT_SECRET
   ```
2. **Explore** with the MCP in Claude Code (`claude mcp add`, values from
   environment variables): men's coats category per marketplace, aspect filters,
   what a result looks like.
3. **Worker source `ebay`** using the Browse API directly:
   - Token: `POST https://api.ebay.com/identity/v1/oauth2/token`,
     `grant_type=client_credentials`, scope `https://api.ebay.com/oauth/api_scope`;
     cache it in KV for its lifetime (about 2 hours).
   - Search: `GET /buy/browse/v1/item_summary/search` with `q`, the men's coats
     `category_ids`, `filter` (price, `deliveryCountry:CH`, buying options),
     `aspect_filter` where useful, header `X-EBAY-C-MARKETPLACE-ID` for
     EBAY_DE, EBAY_GB, EBAY_FR, EBAY_IT.
   - Map results to `ScrapedProduct` (title, price and currency, images, item web
     URL, condition, seller location); the existing parsing, scoring, photo
     length check and alerts then apply unchanged.
   - Default quota: 5,000 calls/day, far above what a 6-hourly scan needs.

## Japan

Japanese second-hand stock is rich in cashmere and camel-hair coats. Notes:

- Sizes run small: EU 52 is roughly Japanese XL, sometimes L. Size parsing must
  map JP S/M/L/XL and numeric JP sizes.
- Listings are in Japanese: materials カシミヤ (cashmere), キャメル (camel),
  アルパカ (alpaca), ビキューナ (vicuña); 着丈 is the garment length (e.g. 着丈 120cm).
- Buying through a forwarding service or family in Japan is acceptable (owner
  decision, 2026-12-02), so person-to-person markets are in scope.

| Site | What it is | Access | Plan |
|---|---|---|---|
| Rakuten Ichiba (includes shops such as 2nd Street and RagTag) | Largest marketplace | Official free API with an application ID | First. Owner creates the app ID (personal browser), then `npx wrangler secret put RAKUTEN_APP_ID`. |
| 2nd Street (international site) | Large second-hand clothing chain | Website | Try with Browser Run; drop if it refuses automated browsers. |
| Mercari Japan | Person-to-person marketplace | Website strongly bot-protected | Only if a legitimate route exists (official API or proxy-service feed). Not scraped around. |
| Yahoo! Auctions Japan | Auctions, often cheap | No public API; proxy buying services | Same as Mercari. |

## France: leboncoin

Tested 2026-12-02: Browser Run gets a DataDome bot check
(`geo.captcha-delivery.com`) instead of the search page, and leboncoin has no
public search API. Per the ground rules it is not scraped around.

Legitimate route, once the alert domain exists: the owner saves leboncoin
searches with email alerts, those emails are routed to an Email Worker, and the
Worker parses each alert into a `ScrapedProduct` (title, price, link, photo).
Leboncoin delivery is France-only, so buying means a French delivery address or
pickup near the border.

## Current source status (2026-12-02, 19:00 run)

| Source | Status |
|---|---|
| ricardo.ch | Working (292 seen, 9 new) |
| Vestiaire | Working; page 2 sometimes fails with a Browser Run memory error |
| tutti.ch | Working; price parsing fixed (description numbers were glued onto prices) |
| Grailed | Fixed 2026-12-03: Grailed switched to hashed CSS class names; cards are now selected by structure and fields by class suffix (40 listings per page). |
| Vinted | Intermittent: blocks after a few reads, then a 2-hour automatic pause. |

## Owner steps outstanding

- Create the eBay Production keyset and store the two secrets.
- Create the Rakuten application ID and store it.
- Reconnect GitHub for Workers Builds on the `lcf-fashion-model` Worker
  (Settings → Builds → Manage) so pushes trigger image builds again.
