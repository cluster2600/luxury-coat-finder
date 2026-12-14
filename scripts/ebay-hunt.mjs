#!/usr/bin/env node
/**
 * eBay hunt for Luxury Coat Finder: Armani coats in target fibres, sizes 52/L/XL.
 *
 * Credentials come from the environment only (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET /
 * EBAY_ENVIRONMENT), injected locally by the narrowly scoped OpenBao wrapper:
 *
 *   openbao-ebay run -- node scripts/ebay-hunt.mjs --out /tmp/ebay-armani.json
 *
 * Values are never printed. Sandbox keys (EBAY_ENVIRONMENT=sandbox) search the
 * eBay sandbox test listings only — production keys are needed for real stock.
 * Output is a JSON array of candidates on stdout (or --out <file>).
 */
import { writeFile } from 'node:fs/promises';

const clientId = process.env.EBAY_CLIENT_ID;
const clientSecret = process.env.EBAY_CLIENT_SECRET;
const environment = (process.env.EBAY_ENVIRONMENT || 'sandbox').toLowerCase();
if (!clientId || !clientSecret) {
  console.error('Missing EBAY_CLIENT_ID / EBAY_CLIENT_SECRET in environment (run via: openbao-ebay run -- node scripts/ebay-hunt.mjs)');
  process.exit(2);
}
if (environment !== 'sandbox' && environment !== 'production') {
  console.error(`Unexpected EBAY_ENVIRONMENT value: ${environment}`);
  process.exit(2);
}
const apiHost = environment === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com';
const tokenUrl = process.env.EBAY_OAUTH_TOKEN_URL || `${apiHost}/identity/v1/oauth2/token`;
if (environment === 'sandbox') {
  console.error('WARNING: sandbox keys — results are eBay TEST listings, not real marketplace stock. Store the Production keyset in OpenBao for a real hunt.');
}

const QUERIES = [
  'Armani mohair coat', 'Giorgio Armani coat', 'Armani vintage coat', 'Emporio Armani coat',
  'Mani Armani coat', 'Armani wool coat', 'Armani cashmere coat', 'Armani alpaca coat',
  'Armani camel coat', 'Armani vicuna coat', 'cappotto Armani uomo', 'Manteau Armani homme',
  'Armani Mantel Herren', 'Armani Milano Vice coat', 'Moessmer Armani coat',
];
const MARKETPLACES = (process.env.EBAY_MARKETPLACES || 'EBAY_DE,EBAY_GB,EBAY_FR,EBAY_IT,EBAY_US')
  .split(',').map(s => s.trim()).filter(Boolean);
const COAT_WORDS = /coat|manteau|mantel|cappotto|overcoat|trench|parka|paletot/i;
const SIZE_WANTED = /(?:^|\D)(?:52|54)(?:\D|$)|(^|\D)XL(\D|$)|(^|\D)L(\D|$)/i;

async function appToken() {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }),
  });
  if (!res.ok) throw new Error(`eBay OAuth token request failed with HTTP ${res.status}`);
  const json = await res.json();
  if (!json.access_token) throw new Error('eBay OAuth response contained no access token');
  return json.access_token;
}

function aspectValue(item, names) {
  for (const aspect of item.localizedAspects || []) {
    if (names.includes(aspect.name)) return aspect.value;
  }
  return null;
}

async function search(token, q, marketplace) {
  const url = new URL(`${apiHost}/buy/browse/v1/item_summary/search`);
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '50');
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': marketplace, 'Accept-Language': 'en-US' },
  });
  if (!res.ok) throw new Error(`Browse search failed (${marketplace}, "${q}") with HTTP ${res.status}`);
  const json = await res.json();
  return json.itemSummaries || [];
}

const token = await appToken();
const seen = new Map();
for (const marketplace of MARKETPLACES) {
  for (const q of QUERIES) {
    let items;
    try {
      items = await search(token, q, marketplace);
    } catch (error) {
      console.error(error.message);
      continue;
    }
    for (const item of items) {
      if (!item.itemId || seen.has(item.itemId)) continue;
      const title = item.title || '';
      if (!/armani/i.test(title) || !COAT_WORDS.test(title)) continue;
      const size = aspectValue(item, ['Size', 'Size Type', 'EU Size', 'Clothing Size']) || '';
      const material = aspectValue(item, ['Material', 'Fabric', 'Outer Shell Material']) || '';
      const sizeText = `${title} ${size}`;
      seen.set(item.itemId, {
        platform: 'ebay',
        marketplace,
        environment,
        externalId: item.itemId,
        title,
        price: item.price?.value ?? null,
        currency: item.price?.currency ?? null,
        condition: item.condition || null,
        seller: item.seller?.username || null,
        sellerLocation: item.itemLocation?.country || null,
        sizeAspect: size || null,
        materialAspect: material || null,
        sizeWanted52LXl: SIZE_WANTED.test(sizeText),
        imageUrl: item.image?.imageUrl || null,
        url: item.itemWebUrl || null,
        query: q,
      });
    }
  }
}

const candidates = [...seen.values()];
const outIndex = process.argv.indexOf('--out');
const payload = JSON.stringify(candidates, null, 2);
if (outIndex > -1 && process.argv[outIndex + 1]) {
  await writeFile(process.argv[outIndex + 1], payload);
  console.error(`Wrote ${candidates.length} Armani coat candidates (${environment}) to ${process.argv[outIndex + 1]}`);
} else {
  console.log(payload);
}
