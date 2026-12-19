import { priorityNames, tailors, type Tailor } from '../../../src/tailors';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { Input, Select } from '../components/ui/Input';
import type { Shop, ShopDirectory, ShopFind } from '../types';
import { api } from '../utils/api';
import { inseamGroup, inseams } from '../utils/inseam';

const kinds: Record<Shop['kind'], string> = {
  resale: 'Second-hand', market: 'Marketplace', retail: 'New retail',
  outlet: 'Outlet', tailor: 'Made to measure',
};
const categories: Record<ShopFind['category'], string> = {
  resale52: 'Resale · DB 52', new52: 'New · DB 52', conflict: 'Length conflict',
  other: 'Other size', uncertain: 'Unconfirmed', coat: 'Coat', single: 'Single-breasted', jacket: 'Jacket only',
};
const regions = new Intl.DisplayNames('en', { type: 'region' });
const countryName = (code: string | null) => code ? regions.of(code) || code : 'International';
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l');
const linkStyle = 'text-sm text-luxury-700 underline underline-offset-4 hover:text-gold-700';

function findInseam(entry: ShopFind) {
  return entry.category === 'jacket' || entry.category === 'coat' ? null : inseamGroup(entry.trousers_cm);
}

function DirectoryCard({ entry, count }: { entry: Shop | ShopFind; count: number }) {
  const isShop = 'kind' in entry;
  const place = countryName(entry.country);
  const [photoFailed, setPhotoFailed] = useState(false);
  const leg = isShop ? null : findInseam(entry);
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-2xl border border-luxury-200 bg-white p-5">
      {!isShop && entry.photo_url && (
        <a href={entry.url} target="_blank" rel="noopener noreferrer"
          className="flex items-center justify-center overflow-hidden rounded-xl bg-luxury-50">
          {photoFailed ? (
            <span className="p-4 text-sm underline">View photos at source ↗</span>
          ) : (
            <img src={entry.photo_url} alt={entry.name} loading="lazy" decoding="async"
              referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)}
              style={entry.photo_rotation ? { transform: `rotate(${entry.photo_rotation}deg)` } : undefined}
              className={Math.abs(entry.photo_rotation) === 90
                ? 'aspect-square w-full max-w-64 object-contain sm:max-w-72'
                : 'h-64 w-full object-contain sm:h-72'} />
          )}
        </a>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-luxury-600">
        <span>{isShop ? kinds[entry.kind] + ' · ' + entry.channel : categories[entry.category]}</span>
        {isShop ? entry.priority === 1 && (
          <span className="rounded-full bg-gold-100 px-2 py-1 text-gold-900">Start here</span>
        ) : (
          <span className={entry.status === 'listed' ? 'text-luxury-800' : 'font-bold text-red-800'}>{entry.offer}</span>
        )}
      </div>
      <div>
        <h2 className="font-serif text-xl text-luxury-950">
          <a href={entry.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {entry.name} <ArrowUpRight className="inline h-4 w-4" aria-hidden="true" />
          </a>
        </h2>
        <p className="mt-1 text-sm text-luxury-600">
          {place}{' · '}{isShop ? entry.location : entry.shop || new URL(entry.url).hostname.replace(/^www\./, '')}
        </p>
      </div>
      {isShop ? (
        <p className="text-sm font-medium text-luxury-900">
          {entry.focus}{entry.armani !== 'Not seen' && entry.armani !== 'Other brands' && ' · Armani: ' + entry.armani}
        </p>
      ) : (
        <div className="text-sm leading-relaxed text-luxury-800">
          <p className="font-semibold">
            {(entry.price_cents / 100).toLocaleString('en', { style: 'currency', currency: entry.currency, currencyDisplay: 'code' })}
            {' · '}{entry.size_evidence}
          </p>
          {entry.jacket_cm && <p>Jacket: {entry.jacket_cm}</p>}
          {entry.trousers_cm && <p>Trousers: {entry.trousers_cm}</p>}
          {leg && (
            <p className={leg === '33' ? 'font-semibold text-emerald-800' : leg === 'conflict' ? 'font-medium text-red-800' : 'text-luxury-600'}>
              Inseam: {inseams[leg]}
            </p>
          )}
        </div>
      )}
      <p className="text-sm leading-relaxed text-luxury-700">{entry.notes}</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-luxury-100 pt-3">
        {isShop && count > 0 && (
          <Link className={linkStyle} to={'/shops?view=finds&shop=' + entry.id}>
            {count} {count === 1 ? 'find' : 'finds'}
          </Link>
        )}
        {entry.links.map(link => (
          <a className={linkStyle} key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">
            {link.label} ↗
          </a>
        ))}
        <span className="text-xs text-luxury-500">Checked <time>{entry.checked_on}</time></span>
      </div>
    </li>
  );
}

function TailorCard({ maker, count }: { maker: Tailor; count: number }) {
  const search = '/search?sizeEu=any&maker=' + maker.id;
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-2xl border border-luxury-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-luxury-600">
        <span>{countryName(maker.country)} · {maker.kind}</span>
        {priorityNames.includes(maker.id) && <span className="rounded-full bg-gold-100 px-2 py-1 text-gold-900">Start here</span>}
      </div>
      <h2 className="font-serif text-xl text-luxury-950">
        <a href={maker.source} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {maker.name} <ArrowUpRight className="inline h-4 w-4" aria-hidden="true" />
        </a>
      </h2>
      {maker.aliases.length > 0 && <p className="text-sm text-luxury-700">{maker.aliases.join(' · ')}</p>}
      {maker.note && <p className="text-sm leading-relaxed text-luxury-600">{maker.note}</p>}
      <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 border-t border-luxury-100 pt-3">
        <Link className={linkStyle} to={search + '&garment=suit'}>Tracked suits</Link>
        <Link className={linkStyle} to={search + '&garment=any'}>All mentions</Link>
        {count > 0 && <Link className={linkStyle} to={'/shops?view=tailor-finds&maker=' + encodeURIComponent(maker.id)}>
          {count} checked {count === 1 ? 'find' : 'finds'}
        </Link>}
      </div>
    </li>
  );
}

export function Directory({ shops, finds }: ShopDirectory) {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') || '';
  const showTailors = view === 'tailors';
  const showFinds = view === 'finds' || view === 'tailor-finds';
  const base = showTailors || showFinds ? '/shops?view=' + view : '/shops';
  const houseFinds = finds.filter(f => f.maker_id);
  const armaniFinds = finds.filter(f => !f.maker_id);
  const tabs = [
    ['', 'Shops & markets', shops.length], ['finds', 'Armani finds', armaniFinds.length],
    ['tailors', 'World tailors', tailors.length], ['tailor-finds', 'Tailor finds', houseFinds.length],
  ] as const;
  const country = params.get('country') || '';
  const typeKey = showFinds ? 'category' : 'type';
  const type = params.get(typeKey) || '';
  const flag = showTailors ? 'priority' : showFinds ? 'listed' : 'online';
  const checked = params.get(flag) === '1';
  const query = params.get('q') || '';
  const inseam = params.get('inseam') || '';
  const shopId = view === 'finds' ? params.get('shop') : null;
  const makerId = view === 'tailor-finds' ? params.get('maker') : null;
  const source = shopId ? shops.find(s => s.id === Number(shopId)) : makerId ? tailors.find(m => m.id === makerId) : null;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const all = showTailors ? tailors : showFinds ? (view === 'finds' ? armaniFinds : houseFinds) : shops;
  const types = showTailors ? [...new Set(tailors.map(m => m.kind))].sort().map(value => ({ value, label: value }))
    : Object.entries(showFinds ? categories : kinds).map(([value, label]) => ({ value, label }));
  const countries = [...new Set(all.map(entry => entry.country))]
    .map(code => ({ value: code || 'global', label: countryName(code) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const counts = new Map<number, number>();
  for (const find of armaniFinds) {
    if (find.shop_id) counts.set(find.shop_id, (counts.get(find.shop_id) || 0) + 1);
  }
  const results = all.filter(entry => {
    if (country && country !== (entry.country || 'global')) return false;
    if ('aliases' in entry) {
      if (type && type !== entry.kind) return false;
      if (checked && !priorityNames.includes(entry.id)) return false;
      const text = fold([entry.name, ...entry.aliases, countryName(entry.country), entry.note, entry.kind].join(' '));
      return words.every(word => text.includes(word));
    }
    const isShop = 'kind' in entry;
    if (type && type !== (isShop ? entry.kind : entry.category)) return false;
    if (checked && (isShop ? !entry.online : entry.status !== 'listed')) return false;
    if (!isShop) {
      if (shopId && entry.shop_id !== Number(shopId)) return false;
      if (makerId && entry.maker_id !== makerId) return false;
      if (inseam && findInseam(entry) !== inseam) return false;
    }
    if (!words.length) return true;
    const fields = isShop
      ? [entry.location, entry.focus, entry.armani, entry.channel, kinds[entry.kind]]
      : [entry.shop, categories[entry.category], entry.size_evidence, entry.offer, entry.currency];
    const text = fold([entry.name, entry.notes, countryName(entry.country), ...fields].join(' '));
    return words.every(word => word === 'mani' ? /\bmani\b/.test(text) : text.includes(word));
  });

  return (
    <>
      <nav aria-label="Directory" className="mb-6 flex flex-wrap gap-x-6 gap-y-2 border-b border-luxury-200 text-sm font-medium">
        {tabs.map(([key, label, total]) => (
          <Link key={key} to={key ? '/shops?view=' + key : '/shops'} aria-current={view === key ? 'page' : undefined}
            className="border-b-2 border-transparent pb-3 text-luxury-600 aria-[current=page]:border-luxury-900 aria-[current=page]:text-luxury-950">
            {label} · {total}
          </Link>
        ))}
      </nav>
      {showTailors && <p className="mb-5 max-w-4xl text-sm leading-relaxed text-luxury-700">
        Select a name to open its source. Search the catalogue for houses, cutters and older labels, including mentions in descriptions and photo transcriptions.
        A match can refer to the cloth, a comparison or a former employer. Check the inside pocket ticket and both pieces.
      </p>}
      <div className={showFinds ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4' : 'grid gap-4 sm:grid-cols-3'}>
        <Input type="search" label={showTailors ? 'Search tailors' : showFinds ? 'Search finds' : 'Search directory'}
          placeholder={showTailors ? 'House, cutter, label…' : showFinds ? 'Chalk stripe, 52R…' : 'Shop, town, brand…'}
          className="h-11 px-3" value={query} onChange={e => update('q', e.target.value)} />
        <Select label={showFinds ? 'Listing market' : 'Country'} className="h-11 px-3" value={country}
          options={[{ value: '', label: showFinds ? 'All markets' : 'All countries' }, ...countries]}
          onChange={e => update('country', e.target.value)} />
        <Select label={showTailors ? 'Speciality' : showFinds ? 'Evidence' : 'Shop type'} className="h-11 px-3" value={type}
          options={[{ value: '', label: 'All types' }, ...types]}
          onChange={e => update(typeKey, e.target.value)} />
        {showFinds && <Select label="Trouser inseam" className="h-11 px-3" value={inseam}
          options={[{ value: '', label: 'All inseams' }, ...Object.entries(inseams).map(([value, label]) => ({ value, label }))]}
          onChange={e => update('inseam', e.target.value)} />}
      </div>
      <div className="my-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-luxury-700">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={checked} onChange={e => update(flag, e.target.checked ? '1' : '')}
            className="h-4 w-4 accent-luxury-900" />
          {showTailors ? 'Priority Italian houses only' : showFinds ? 'Hide sold and ended' : 'Browsable stock only'}
        </label>
        {source && <span className="font-medium">{source.name}</span>}
        <Link to={base} className={linkStyle}>Clear filters</Link>
        <span role="status" className="ml-auto">{results.length} of {all.length} {showTailors ? 'entries' : showFinds ? 'finds' : 'sources'}</span>
      </div>
      {showFinds && (
        <p className="mb-5 text-sm leading-relaxed text-luxury-600">
          DB = double-breasted. Jacket in cm: back / shoulders / flat chest / sleeve. Trousers: flat waist / inseam / total.
          A dash means unknown; ~ marks an estimate. The 33 in filter requires a stated inside leg of 33 in or 83.82 cm.
          Estimates, conflicts and extra hem fabric are excluded. Prices include bids and historical asks. Check delivery with the source.
        </p>
      )}
      {results.length === 0 ? (
        <p className="py-12 text-center text-luxury-600">No matches. <Link className={linkStyle} to={base}>Show all</Link></p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.map(entry => 'aliases' in entry
            ? <TailorCard key={entry.id} maker={entry} count={houseFinds.filter(f => f.maker_id === entry.id).length} />
            : <DirectoryCard key={entry.url} entry={entry} count={counts.get(entry.id) || 0} />)}
        </ul>
      )}
    </>
  );
}

export function Shops() {
  const [directory, setDirectory] = useState<ShopDirectory | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.getShopDirectory(controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return;
      if (data) setDirectory(data);
      else setError(true);
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-serif text-3xl font-bold text-luxury-900">Shop directory</h1>
      <p className="mb-4 mt-2 text-luxury-600">
        Hand-checked menswear sources. Stock and prices reflect the date shown on each entry.
      </p>
      <div className="mb-7 flex flex-wrap gap-x-5 gap-y-2">
        <Link className={linkStyle} to="/shops?country=CH&type=resale&online=1">Swiss online resale</Link>
        <Link className={linkStyle} to="/shops?view=finds&category=resale52">Double-breasted Armani 52</Link>
        <Link className={linkStyle} to="/shops?view=tailors&priority=1">Italian houses</Link>
        <Link className={linkStyle} to="/search?garment=suit&maker=mani&sizeEu=any">MANI mentions</Link>
        <Link className={linkStyle} to="/search?garment=suit&maker=armani&sizeEu=any&styles=unknown_closure">Armani fronts to check →</Link>
      </div>
      {error ? (
        <p role="alert">Could not load the directory. <button className={linkStyle} onClick={() => window.location.reload()}>Retry</button></p>
      ) : directory ? <Directory {...directory} /> : (
        <div role="status" className="flex justify-center gap-2 py-16"><Loader2 className="h-5 w-5 animate-spin" /> Loading directory…</div>
      )}
    </div>
  );
}
