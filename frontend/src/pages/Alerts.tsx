import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Loader2, Sparkles, TrendingDown, Tag } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { ProductDetailModal } from '../components/product/ProductDetailModal';
import { ProductImage } from '../components/product/ProductImage';
import { SignedOutNotice } from '../components/layout/SignedOutNotice';
import { useOwner } from '../hooks/useOwner';
import { api } from '../utils/api';
import { cn, displayPrice, formatRelativeTime } from '../utils/format';
import type { Alert, AlertKind, Product } from '../types';

const KIND: Record<AlertKind, { label: string; icon: typeof Bell; className: string }> = {
  new_match: { label: 'New match', icon: Sparkles, className: 'bg-gold-100 text-gold-700' },
  price_drop: { label: 'Price drop', icon: TrendingDown, className: 'bg-emerald-100 text-emerald-700' },
  sold: { label: 'Sold', icon: Tag, className: 'bg-luxury-200 text-luxury-600' },
};

export const Alerts = () => {
  const owner = useOwner();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await api.getAlerts(50);
    if (res.status === 401) owner.recheck();
    else if (res.error) setError(res.error);
    else {
      setError(null);
      setAlerts(Array.isArray(res.data) ? res.data : []);
    }
    setLoading(false);
  }, [owner]);

  useEffect(() => {
    if (owner.authenticated) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner.authenticated]);

  const markAllRead = async () => {
    setMarking(true);
    const res = await api.markAllAlertsRead();
    if (!res.error) {
      const now = new Date().toISOString();
      setAlerts(prev => prev.map(a => ({ ...a, readAt: a.readAt ?? now })));
    }
    setMarking(false);
  };

  const unread = alerts.filter(a => !a.readAt).length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="mb-2 font-serif text-3xl font-bold text-luxury-900">Alerts</h1>
          <p className="text-luxury-500">New matches for coats and suits, price drops and sold items on your saved list.</p>
        </div>
        {owner.authenticated && unread > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead} loading={marking} className="shrink-0 gap-2">
            <CheckCheck className="h-4 w-4" />
            Mark all read
          </Button>
        )}
      </div>

      {owner.authenticated === false && <SignedOutNotice what="Alerts" />}

      {(owner.authenticated === null || (loading && alerts.length === 0)) && owner.authenticated !== false && (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-luxury-400" /></div>
      )}

      {owner.authenticated && error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      )}

      {owner.authenticated && !loading && !error && alerts.length === 0 && (
        <div className="py-16 text-center">
          <Bell className="mx-auto mb-4 h-10 w-10 text-luxury-300" />
          <p className="text-luxury-500">No alerts yet. They appear here after the next scrape finds something.</p>
        </div>
      )}

      {owner.authenticated && alerts.length > 0 && (
        <ul className="space-y-3" role="list">
          {alerts.map(alert => {
            const kind = alert.currentMatch === false
              ? { label: 'Past match', icon: Bell, className: 'bg-luxury-100 text-luxury-600' }
              : KIND[alert.kind] ?? KIND.new_match;
            const Icon = kind.icon;
            return (
              <li
                key={alert.id}
                className={cn(
                  'flex gap-4 rounded-2xl border bg-white p-4',
                  alert.readAt ? 'border-luxury-200' : 'border-gold-300 shadow-sm'
                )}
              >
                <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', kind.className)}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wide text-luxury-400">
                    {kind.label} · {formatRelativeTime(alert.createdAt)}
                    {!alert.readAt && <span className="ml-2 font-semibold text-gold-700">unread</span>}
                  </p>
                  <p className="mt-1 text-luxury-800">{alert.message}</p>
                  {alert.product && (
                    <button
                      type="button"
                      onClick={() => setSelected(alert.product)}
                      className="mt-2 flex items-center gap-3 text-left"
                    >
                      <ProductImage product={alert.product} alt="" className="h-14 w-12 rounded object-cover" />
                      <span className="text-sm">
                        <span className="block font-medium text-luxury-900 hover:text-luxury-700">{alert.product.title}</span>
                        <span className="text-luxury-500">{displayPrice(alert.product)}</span>
                      </span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected && <ProductDetailModal product={selected} onClose={() => setSelected(null)} />}
    </div>
  );
};

export default Alerts;
