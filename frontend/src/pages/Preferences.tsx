import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, XCircle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useOwner } from '../hooks/useOwner';
import { api, getToken, setToken } from '../utils/api';
import { signInUrl } from '../components/layout/SignedOutNotice';
import { cn } from '../utils/format';
import type { UserPreferences } from '../types';

const MATERIALS = [
  { value: 'vicuna', label: 'Vicuña' },
  { value: 'cashmere', label: 'Cashmere' },
  { value: 'alpaca', label: 'Alpaca' },
  { value: 'camel_hair', label: 'Camel hair' },
  { value: 'mohair', label: 'Mohair' },
  { value: 'wool', label: 'Wool' },
  { value: 'silk', label: 'Silk' },
];
const COLORS = ['black', 'navy', 'dark brown', 'charcoal', 'dark grey'];
const CONDITIONS = ['New with tags', 'Like new', 'Excellent', 'Good', 'Fair'];
const SIZES = ['46', '48', '50', '52', '54', '56', '58'];

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value];
}
function csv(value: string): string[] {
  return value.split(',').map(v => v.trim()).filter(Boolean);
}

export const Preferences = () => {
  const owner = useOwner();
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="mb-2 font-serif text-3xl font-bold text-luxury-900">Preferences</h1>
      <p className="mb-8 text-luxury-500">
        {owner.local ? 'Local catalogue. Saved items and alerts stay on this computer.'
          : 'Choose which coats and suits should trigger alerts.'}
      </p>
      {!owner.local && owner.authenticated !== null && <SignInCard />}
      {owner.authenticated && <PreferencesForm />}
    </div>
  );
};

const SignInCard = () => {
  const owner = useOwner();
  const [value, setValue] = useState(() => getToken() ?? '');
  const [showToken, setShowToken] = useState(() => Boolean(getToken()));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setToken(value.trim() || null);
  };

  return (
    <section className="mb-8 rounded-2xl border border-luxury-200 bg-white p-6">
      <h2 className="mb-1 flex items-center gap-2 font-serif text-xl text-luxury-900">
        <KeyRound className="h-5 w-5 text-luxury-500" />
        Sign in
      </h2>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm" role="status">
        {owner.authenticated === null && (
          <><Loader2 className="h-4 w-4 animate-spin text-luxury-400" /><span className="text-luxury-500">Checking…</span></>
        )}
        {owner.authenticated === true && (
          <>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span className="text-emerald-700">Signed in.</span>
            {!owner.hasToken && (
              <a href="/auth/logout" className="text-luxury-500 underline underline-offset-2 hover:text-gold-700">Sign out</a>
            )}
          </>
        )}
        {owner.authenticated === false && (
          <>
            <a
              href={signInUrl('/preferences')}
              className="rounded-lg bg-luxury-900 px-5 py-2.5 font-medium text-white hover:bg-luxury-950"
            >
              Sign in with Cloudflare
            </a>
            <span className="text-luxury-500">Uses your Cloudflare account login (Cloudflare Access).</span>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => setShowToken(open => !open)}
        className="text-xs text-luxury-500 underline underline-offset-2 hover:text-gold-700"
      >
        {showToken ? 'Hide owner token' : 'Use an owner token instead'}
      </button>
      {showToken && (
      <>
      <p className="mb-3 mt-3 text-sm text-luxury-500">
        For scripts or a browser where you can't sign in. The token lives in the Cloudflare Secrets Store; here it is kept only in this browser.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
        <input
          type="password"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="Paste your token"
          autoComplete="off"
          aria-label="Access token"
          className="flex-1 rounded-lg border border-luxury-300 px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-luxury-500"
        />
        <Button type="submit">Save &amp; test</Button>
        {owner.hasToken && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setValue('');
              setToken(null);
            }}
          >
            Forget
          </Button>
        )}
      </form>
      <p className="mt-3 flex items-center gap-2 text-sm">
        {owner.hasToken && owner.authenticated === true && (
          <><CheckCircle2 className="h-4 w-4 text-emerald-600" /><span className="text-emerald-700">Token accepted.</span></>
        )}
        {owner.hasToken && owner.authenticated === false && (
          <><XCircle className="h-4 w-4 text-red-600" /><span className="text-red-700">Token rejected.</span></>
        )}
      </p>
      </>
      )}
    </section>
  );
};

const PreferencesForm = () => {
  const { local } = useOwner();
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [brandsText, setBrandsText] = useState('');
  const [maxPriceText, setMaxPriceText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getPreferences().then(res => {
      if (cancelled) return;
      if (res.data) {
        setPrefs(res.data);
        setBrandsText((res.data.preferredBrands ?? []).join(', '));
        setMaxPriceText(res.data.maxPriceCents ? String(res.data.maxPriceCents / 100) : '');
      } else {
        setMessage({ ok: false, text: res.error || 'Could not load preferences' });
      }
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-luxury-400" /></div>;
  }
  if (!prefs) {
    return message ? <p className="text-sm text-red-700">{message.text}</p> : null;
  }

  const update = (patch: Partial<UserPreferences>) => setPrefs(prev => (prev ? { ...prev, ...patch } : prev));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const maxPrice = Number(maxPriceText);
    const body: UserPreferences = {
      ...prefs,
      preferredBrands: csv(brandsText),
      maxPriceCents: maxPriceText.trim() && maxPrice > 0 ? Math.round(maxPrice * 100) : null,
    };
    const res = await api.updatePreferences(body);
    setMessage(res.error ? { ok: false, text: res.error } : { ok: true, text: 'Preferences saved.' });
    if (!res.error) setPrefs(body);
    setSaving(false);
  };

  const chip = (selected: boolean) =>
    cn(
      'rounded-full border px-3 py-1.5 text-sm transition-colors',
      selected ? 'border-luxury-800 bg-luxury-900 text-white' : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
    );

  return (
    <form onSubmit={submit} className="space-y-8 rounded-2xl border border-luxury-200 bg-white p-6">
      <h2 className="font-serif text-xl text-luxury-900">What to look for</h2>

      <Field label="Materials" hint="A coat must contain at least one of these.">
        <div className="flex flex-wrap gap-2">
          {MATERIALS.map(m => (
            <button
              key={m.value}
              type="button"
              className={chip(prefs.targetMaterials.includes(m.value))}
              aria-pressed={prefs.targetMaterials.includes(m.value)}
              onClick={() => update({ targetMaterials: toggle(prefs.targetMaterials, m.value) })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </Field>

      <div className="grid gap-6 sm:grid-cols-3">
        <Field label="EU size">
          <select
            value={prefs.targetSizeEu}
            onChange={e => update({ targetSizeEu: e.target.value })}
            className="w-full rounded-lg border border-luxury-300 bg-white px-3 py-2.5"
          >
            {SIZES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Minimum coat length (cm)">
          <input
            type="number"
            min={0}
            max={200}
            value={prefs.minLengthCm}
            onChange={e => update({ minLengthCm: Number(e.target.value) || 0 })}
            className="w-full rounded-lg border border-luxury-300 px-3 py-2.5"
          />
        </Field>
        <Field label="Max price (CHF)" hint="Empty = no limit">
          <input
            type="number"
            min={0}
            step="0.01"
            value={maxPriceText}
            onChange={e => setMaxPriceText(e.target.value)}
            className="w-full rounded-lg border border-luxury-300 px-3 py-2.5"
          />
        </Field>
      </div>

      <Field label="Suit alerts · complete sets" hint="Uses your EU size, budget, brands and condition. Material, colour and minimum length above are coat filters.">
        <select className="w-full rounded-lg border border-luxury-300 bg-white p-3"
          aria-label="Suit alerts" value={prefs.suitAlert} onChange={e => update({ suitAlert: e.target.value as UserPreferences['suitAlert'] })}>
          <option value="off">Off</option>
          <option value="long">Explicit Long only</option>
          <option value="measured">Long or EU 52 Regular / unknown with a jacket ≥79 cm</option>
          <option value="any">Any tailoring length</option>
        </select>
        <label className="mt-3 flex items-center gap-2">
          <input type="checkbox" checked={prefs.suitDouble} onChange={e => update({ suitDouble: e.target.checked })} />
          Double-breasted only
        </label>
      </Field>
      <Field label="Excluded coat colours">
        <div className="flex flex-wrap gap-2">
          {COLORS.map(c => (
            <button
              key={c}
              type="button"
              className={chip(prefs.excludedColors.includes(c))}
              aria-pressed={prefs.excludedColors.includes(c)}
              onClick={() => update({ excludedColors: toggle(prefs.excludedColors, c) })}
            >
              {c}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Conditions" hint="Leave empty to accept any condition.">
        <div className="flex flex-wrap gap-2">
          {CONDITIONS.map(c => (
            <button
              key={c}
              type="button"
              className={chip(prefs.preferredConditions.includes(c))}
              aria-pressed={prefs.preferredConditions.includes(c)}
              onClick={() => update({ preferredConditions: toggle(prefs.preferredConditions, c) })}
            >
              {c}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Preferred brands" hint="Comma-separated. Leave empty for any brand.">
        <input
          type="text"
          value={brandsText}
          onChange={e => setBrandsText(e.target.value)}
          placeholder="Loro Piana, Max Mara, Brioni"
          className="w-full rounded-lg border border-luxury-300 px-3 py-2.5"
        />
      </Field>

      <label className="flex items-start gap-3 text-sm text-luxury-700">
        <input
          type="checkbox"
          checked={prefs.notificationsEnabled}
          onChange={e => update({ notificationsEnabled: e.target.checked })}
          className="mt-0.5 h-4 w-4 rounded border-luxury-300"
        />
        <span>
          Send notifications
          <span className="block text-xs text-luxury-500">
            Alerts always appear on the Alerts page. {local
              ? 'Scans run with --notify also send a macOS notification.'
              : 'Push notifications require a configured webhook.'}
          </span>
        </span>
      </label>

      <div className="flex items-center gap-4 border-t border-luxury-200 pt-6">
        <Button type="submit" loading={saving}>Save preferences</Button>
        {message && (
          <span className={cn('text-sm', message.ok ? 'text-emerald-700' : 'text-red-700')} role="status">
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
};

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div>
    <p className="mb-1 text-sm font-medium text-luxury-800">{label}</p>
    {hint && <p className="mb-2 text-xs text-luxury-500">{hint}</p>}
    {children}
  </div>
);

export default Preferences;
