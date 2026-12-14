#!/usr/bin/env node
/**
 * Fetches image URLs for known eBay item ids via the Browse API (getItem),
 * for backfilling listings whose stored rows have no image (eBay blocks
 * plain page fetches, so the API is the only way in).
 *
 * Credentials come from the environment only (EBAY_CLIENT_ID /
 * EBAY_CLIENT_SECRET / EBAY_ENVIRONMENT), injected locally by the narrowly
 * scoped OpenBao wrapper. Values are never printed.
 *
 *   openbao-ebay run -- node scripts/ebay-images.mjs --in items.json --out images.json
 *
 * items.json: [{ "externalId": "123...", "marketplace": "EBAY_DE" }, ...]
 * images.json: [{ "externalId": ..., "imageUrl": ..., "additionalImageUrls": [...] }]
 * Items that cannot be read are kept with an "error" note instead of aborting.
 */
import { readFile, writeFile } from 'node:fs/promises';

const clientId = process.env.EBAY_CLIENT_ID;
const clientSecret = process.env.EBAY_CLIENT_SECRET;
const environment = (process.env.EBAY_ENVIRONMENT || 'production').toLowerCase();
if (!clientId || !clientSecret) {
  console.error('Missing EBAY_CLIENT_ID / EBAY_CLIENT_SECRET in environment (run via: openbao-ebay run -- node scripts/ebay-images.mjs)');
  process.exit(2);
}
if (environment !== 'sandbox' && environment !== 'production') {
  console.error(`Unexpected EBAY_ENVIRONMENT value: ${environment}`);
  process.exit(2);
}
const apiHost = environment === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com';
if (environment === 'sandbox') {
  console.error('WARNING: sandbox keys — real item ids will not resolve.');
}

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : null;
};
const inPath = arg('--in');
const outPath = arg('--out');
if (!inPath || !outPath) {
  console.error('Usage: node scripts/ebay-images.mjs --in items.json --out images.json');
  process.exit(2);
}

async function appToken() {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${apiHost}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }),
  });
  if (!res.ok) throw new Error(`eBay OAuth token request failed with HTTP ${res.status}`);
  const json = await res.json();
  if (!json.access_token) throw new Error('eBay OAuth response contained no access token');
  return json.access_token;
}

const items = JSON.parse(await readFile(inPath, 'utf8'));
const token = await appToken();
const out = [];
for (const item of items) {
  const externalId = String(item.externalId || '');
  const marketplace = item.marketplace || 'EBAY_DE';
  // getItem wants the hashed id form (v1|<legacyId>|0); bare numeric ids 404.
  const apiId = externalId.startsWith('v1|') ? externalId : `v1|${externalId}|0`;
  try {
    const res = await fetch(`${apiHost}/buy/browse/v1/item/${encodeURIComponent(apiId)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': marketplace,
        'Accept-Language': 'en-US',
      },
    });
    if (!res.ok) {
      out.push({ externalId, imageUrl: null, additionalImageUrls: [], error: `HTTP ${res.status}` });
      continue;
    }
    const json = await res.json();
    out.push({
      externalId,
      imageUrl: json.image?.imageUrl || null,
      additionalImageUrls: (json.additionalImages || []).map((img) => img.imageUrl).filter(Boolean),
    });
  } catch (error) {
    out.push({ externalId, imageUrl: null, additionalImageUrls: [], error: String(error?.message || error) });
  }
  await new Promise((resolve) => setTimeout(resolve, 150));
}

await writeFile(outPath, JSON.stringify(out, null, 2));
const ok = out.filter((row) => row.imageUrl).length;
console.error(`Fetched images for ${ok}/${out.length} items (${environment}) -> ${outPath}`);
