import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Loader2, PauseCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../utils/api';
import type { Platform } from '../types';

/**
 * Platforms that are actually scraped. The database lists many more, but they
 * have no working scraper, so they are not presented as searchable.
 */
const SCRAPED: Record<string, string> = {
  vestiaire: 'Searched every 6 hours.',
  grailed: 'Searched every 6 hours.',
  vinted: 'Searched every 6 hours.',
  ricardo: 'Swiss marketplace, searched in German and French every 6 hours. No customs.',
  tutti: 'Swiss classifieds, searched in German and French every 6 hours. No customs.',
  sanpetuna: 'Individual listings only, added by URL.',
};

interface PlatformHealth {
  id: string;
  governor: { blockedUntil: string | null; lastBlockAt: string | null; today: { ok: number; blocked: number; error: number } } | null;
  coverage: {
    listings: number; page_read: number; size_known: number; length_known: number; candidates: number;
    photos_stored?: number; label_checked?: number; awaiting_label?: number;
    corrections?: number; duplicates_hidden?: number; not_coats?: number;
  } | null;
  lastSearch: { status: string; completed_at: string; products_found: number } | null;
}

const timeFmt = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** Live scraping health from /api/stats/health (per-platform governor + coverage). */
const HealthBlock = ({ health }: { health?: PlatformHealth }) => {
  if (!health) return null;
  const g = health.governor;
  const cov = health.coverage;
  return (
    <div className="mt-4 space-y-1 rounded-lg bg-luxury-50 p-3 text-xs text-luxury-600">
      {g?.blockedUntil ? (
        <p className="flex items-center gap-1.5 font-medium text-amber-700">
          <PauseCircle className="h-3.5 w-3.5" /> Paused after a block until {timeFmt(g.blockedUntil)}
        </p>
      ) : (
        <p className="flex items-center gap-1.5 font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" /> Reachable
        </p>
      )}
      {g && <p>Today: {g.today.ok} visits, {g.today.blocked} blocked, {g.today.error} errors</p>}
      {cov && cov.listings > 0 && (
        <p>
          Listing pages read: {Math.round((cov.page_read / cov.listings) * 100)}% · size known {Math.round((cov.size_known / cov.listings) * 100)}% · length known {Math.round((cov.length_known / cov.listings) * 100)}%
        </p>
      )}
      {cov && cov.listings > 0 && cov.photos_stored != null && (
        <p>
          Photos stored: {Math.round((cov.photos_stored / cov.listings) * 100)}% · photo text read: {Math.round(((cov.label_checked ?? 0) / cov.listings) * 100)}% ({cov.corrections ?? 0} corrections) · {cov.duplicates_hidden ?? 0} duplicates hidden · {cov.not_coats ?? 0} non-coats filtered
        </p>
      )}
      {health.lastSearch?.completed_at && (
        <p>Last search {timeFmt(health.lastSearch.completed_at)}: {health.lastSearch.products_found} listings</p>
      )}
    </div>
  );
};

export const Platforms = () => {
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [health, setHealth] = useState<Record<string, PlatformHealth>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/stats/health')
      .then(response => response.json() as Promise<{ data?: { platforms?: PlatformHealth[] } }>)
      .then(body => {
        setHealth(Object.fromEntries((body.data?.platforms ?? []).map(entry => [entry.id, entry])));
      })
      .catch(() => undefined);
    Promise.all([api.getPlatforms(), api.getFacets()]).then(([p, f]) => {
      setPlatforms((p.data ?? []).filter(platform => platform.id in SCRAPED));
      setCounts(f.data?.platforms ?? {});
      setLoading(false);
    });
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="mb-2 font-serif text-3xl font-bold text-luxury-900">Platforms</h1>
      <p className="mb-8 text-luxury-500">
        The resale sites this finder currently reads. More may be added once their scrapers are reliable.
      </p>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-luxury-400" /></div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2" role="list">
          {platforms.map(platform => (
            <li key={platform.id} className="flex flex-col rounded-2xl border border-luxury-200 bg-white p-6">
              <h2 className="font-serif text-xl text-luxury-900">{platform.displayName}</h2>
              <p className="mt-1 text-sm text-luxury-500">{SCRAPED[platform.id]}</p>
              <p className="mt-4 font-serif text-3xl text-luxury-950">{counts[platform.id] ?? 0}</p>
              <p className="text-xs uppercase tracking-widest text-luxury-400">active listings</p>
              <HealthBlock health={health[platform.id]} />
              <div className="mt-6 flex items-center justify-between text-sm">
                <Link to={`/search?platforms=${platform.id}`} className="font-medium text-luxury-800 hover:text-gold-700">
                  Browse listings →
                </Link>
                {platform.baseUrl && (
                  <a
                    href={platform.baseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-luxury-500 hover:text-luxury-800"
                  >
                    Site <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Platforms;
