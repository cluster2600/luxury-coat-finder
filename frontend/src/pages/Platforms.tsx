import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Loader2 } from 'lucide-react';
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
  sanpetuna: 'Individual listings only, added by URL.',
};

export const Platforms = () => {
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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
