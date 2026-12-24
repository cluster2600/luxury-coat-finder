// Historical bounds and counterexamples: docs/american-gigolo-armani-suits.md §§6, 11C.
// Compatible features are not proof of a manufacturing year or authenticity.
type Tag = Record<string, unknown> | null;

// A seller may contrast Black Label with diffusion lines. Remove only the
// explicitly compared name, never a printed marker or the item's own line.
export function withoutLineComparisons(text: string) {
  return text.replace(/\b(?:(?:distinguished|distinct|different) from|unlike|rather than|not)\s+(?:(?:the )?(?:brand['’]s )?(?:secondary |diffusion )?lines? (?:such as|like) )?(?:giorgio\s+)?(?:armani\s+(?:collezioni|exchange|priv[eé])|A\/X)(?![\p{L}\d])/giu, '');
}

export function dateArmani(listing: string, tag: Tag, url = '') {
  listing = withoutLineComparisons(listing);
  // Sellers often run the designer, season and year together (ArmaniFW1996).
  // Only split recognised season prefixes, never arbitrary article codes.
  listing = listing.replace(/[‐‑–]/g, '-').replace(/\b(armani)?(SS|AW|FW)(?=(?:19[789]\d|20[012]\d)\b)/gi, '$1 $2 ');
  const photos = Array.isArray(tag?.photos) ? tag.photos.filter(n => Number.isInteger(n) && n > 0) : [];
  // When per-photo readings exist, a model summary cannot add new date markers.
  const readings = Array.isArray(tag?.readings) ? tag.readings : [];
  const printed = readings.length ? readings.filter(r => photos.includes(r.photo)).map(r => r.text).join(' | ')
    : photos.length ? [tag?.brand_text, tag?.line_text, tag?.model_text, tag?.text].join(' ') : '';
  const house = /\b(?:armani|borgonuovo\s*21)\b/i;
  if (!house.test(listing + ' ' + printed)) return null;
  const markers = /borgonuovo\s*21|\bg\.?\s*f\.?\s*t\b|le\s*collezioni|mani by giorgio armani|emporio armani|armani jeans|A\/X|armani (?:exchange|collezioni|priv[eé])|vestimenta|borgo\s*21|certilogo|\bCLG[\s:-]*\d{6,}|_RED2026|matelica/i;
  const dated = readings.filter(r => photos.includes(r.photo) && markers.test(r.text));
  const unreviewed = !dated.length || dated.some(r => !r.reviewed);
  const bounds: string[] = [], conflicts: string[] = [], cues: string[] = [];
  let from: number | null = null;
  let to: number | null = null;
  function bound(reason: string, start: number, end?: number) {
    bounds.push(reason);
    from = Math.max(from ?? start, start);
    if (end) to = Math.min(to ?? end, end);
  }
  const attributed = !photos.length || !tag?.brand_text || house.test(String(tag.brand_text));
  if (!attributed) conflicts.push('Photographed brand differs from Armani attribution');
  if (attributed) {
    if (/\bborgonuovo\s*21\b/i.test(printed)) bound('Borgonuovo 21', 1983);
    if (/\bG\.?\s*F\.?\s*T\b/i.test(printed)) { bound('GFT manufacturing window (approx.)', 1978, 2001); cues.push('GFT tab'); }
    if (/\b(?:le\s*collezioni|mani by giorgio armani)\b/i.test(printed)) bound('Le Collezioni or MANI', 1979);
    if (/\b(?:emporio armani|armani jeans)\b/i.test(printed)) bound('Emporio / Jeans', 1981);
    if (/\b(?:A\/X|armani exchange)\b/i.test(printed)) bound('Armani Exchange', 1991);
    if (/\barmani\s+collezioni\b/i.test(printed)) bound('Unified Armani Collezioni', 2000);
    if (/\bvestimenta\b/i.test(printed)) bound('Vestimenta licence / company window (approx.)', 1979, 2005);
    if (/\bborgo\s*21\s*(?:s\.?p\.?a\.?|s\.?r\.?l\.?)\b/i.test(printed)) bound('Borgo 21 company', 2001);
    if (/armani priv[eé]/i.test(printed)) bound('Armani Privé', 2005);
    if (/\b(?:certilogo|CLG[\s:-]*\d{6,})/i.test(printed)) bound('Certilogo', 2018);
  }

  const reissue = /_RED2026|\bG[MW]\d{6}\b/i.test(printed + ' ' + url);
  const possibleReissue = /\bre[- ]?edition|armani\/archivio\s+(?:SS|AW|FW)\s*\d{4}|_RED2026|\bG[MW]\d{6}\b/i.test(listing + ' ' + printed);
  if (/_RED2026/i.test(printed + ' ' + url)) bound('2026 re-edition record', 2026);
  if (/\bmatelica\b/i.test(printed) && /\bcollezioni\b/i.test(printed)) bound('Matelica Collezioni', 2000);
  if (reissue || possibleReissue) conflicts.push('Possible re-edition; archive season is not manufacture date');
  // Short decades are common in ads. Ignore prices, style references and
  // product numbers; never use an ad's year as a production bound.
  const years = [...listing.matchAll(/(?<![\p{L}\d$€£])(?:19[789]\d|20[012]\d|[789]0(?=['’]?s\b))(?:['’]?s)?\b/giu)]
    .filter(m => !/(?:[$€£©]|\b(?:CHF|EUR|USD|GBP|copyright|throughout(?: the)?|model|style|code|ref\.?|art(?:icle|icolo)?\.?))\s*[:#]?\s*$/i.test(listing.slice(0, m.index))
      && !/^\s*(?:style|inspired|look|example\b|CHF|EUR|USD|GBP|[$€£])/i.test(listing.slice(m.index! + m[0].length)))
    .map(m => m[0].toLowerCase().replace(/['’]/g, '').replace(/^([789]0s)$/, '19$1'));
  const claims = new Set(years);
  // A decade repeated alongside an exact year adds no second date.
  const distinct = [...claims].filter(y => !y.endsWith('s') ||
    !years.some(year => year.length === 4 && year.startsWith(y.slice(0, 3))));
  const range = distinct.length === 2 && new RegExp(distinct[0] + '\\s*-\\s*' + distinct[1]).test(listing);
  const claimed = distinct.join(range ? '–' : ' / ') || null;
  let outside = 0;
  for (const claim of claims) {
    const year = parseInt(claim, 10);
    const end = year + (/s$/i.test(claim) ? 9 : 0);
    if (year > 1985 || end < 1980) outside++;
    if ((from !== null && end < from) || (to !== null && year > to)) conflicts.push('Seller date conflicts with label');
  }
  if (outside) conflicts.push(outside === claims.size
    ? 'Seller dates the item outside 1980–85' : 'Seller also suggests a date outside 1980–85');
  const evidence = listing + ' ' + printed + ' ' + (photos.length ? String(tag?.composition_text ?? '') : '');
  if (/softly tailored|soft[- ]shoulder|natural shoulder|unstructured|unconstructed|minimal padding|spalla morbida/i.test(evidence)) cues.push('Soft construction');
  if (/ventless|low button stance|elongated (?:jacket|skirt)|long skirt/i.test(evidence)) cues.push('Ventless back, elongated cut or low stance');
  if (/high[- ](?:rise|waist)|pleated trousers/i.test(evidence)) cues.push('High rise or pleated trousers');
  if (/herringbone|linen|chalkstripe|cr[eê]pe|flannel/i.test(evidence)) cues.push('Period-compatible cloth');
  if (/cropped jacket|slim[- ]fit|collarless/i.test(evidence)) conflicts.push('Cut inconsistent with target period');
  const modernClaim = /certilogo|\bCLG[\s:-]*\d{6,}|armani\s+collezioni|armani priv[eé]|\bborgo\s*21\s*(?:s\.?p\.?a\.?|s\.?r\.?l\.?)\b/i.test(listing);
  if (modernClaim || /armani exchange|\bA\/X\b/i.test(listing)) conflicts.push('Seller mentions a later line or marker');
  const incompatible = from !== null && to !== null && from > to;
  const invalid = incompatible || Boolean(tag?.conflict) || !attributed;
  if (incompatible) conflicts.push('Incompatible label dates');
  if (tag?.conflict) conflicts.push('Conflicting label readings');
  if (from !== null && from > 1985) conflicts.push('Label postdates 1985');
  return {
    from: invalid ? null : from, to: invalid ? null : to,
    confidence: invalid || !bounds.length ? 'unknown' : bounds.length > 1 && house.test(printed) && !unreviewed ? 'medium' : 'low',
    photos: readings.length ? [...new Set(dated.map(r => r.photo))] : photos, bounds, cues, conflicts: [...new Set(conflicts)], reissue: reissue || possibleReissue,
    candidate: !conflicts.length && cues.length >= 2,
    // A seller's decade alone is a search lead, never a dated original.
    nineties: Boolean(claimed && years.every(y => y.startsWith('199')) && attributed && !tag?.conflict
      && !invalid && !reissue && !possibleReissue && (from ?? 0) < 2000
      && !modernClaim
      && !conflicts.includes('Seller date conflicts with label')),
    claimed,
  };
}

export function reviewLead(text: string, cents: number | null, status?: string | null) {
  if (status === 'failed') return 'Photo processing failed';
  if (status === 'unreadable') return 'No legible label';
  if (status === 'read') return null;
  if (/\b(?:armany|armanni|armnai|armni|giorgo armani)\b/i.test(text)) return 'Possible Armani misspelling';
  if (/\b(?:old|vintage|italian|italiano|unbranded|tailor|bespoke|double[- ]breasted)\b/i.test(text)
    && /\b(?:suit|coat|blazer|jacket|anzug|completo|costume)\b/i.test(text)) return 'Tailoring to inspect';
  return cents && cents <= 7500 ? 'Low asking price' : null;
}
