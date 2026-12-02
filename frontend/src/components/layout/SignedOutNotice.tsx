import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';

/** Sign-in goes through Cloudflare Access, then comes back to `next`. */
export const signInUrl = (next = window.location.pathname + window.location.search) =>
  `/auth/login?next=${encodeURIComponent(next)}`;

/** Shown on owner-only pages when the visitor is not signed in. */
export const SignedOutNotice = ({ what }: { what: string }) => (
  <div className="mx-auto max-w-md rounded-2xl border border-luxury-200 bg-white p-8 text-center">
    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-luxury-100">
      <KeyRound className="h-6 w-6 text-luxury-500" />
    </div>
    <p className="text-luxury-700">{what} are private to the owner of this finder.</p>
    {/* A real navigation (not a router Link): Cloudflare Access must see the request. */}
    <a
      href={signInUrl()}
      className="mt-5 inline-block rounded-lg bg-luxury-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-luxury-950"
    >
      Sign in with Cloudflare
    </a>
    <p className="mt-3 text-xs text-luxury-500">
      Scripts can still use the owner token (see{' '}
      <Link to="/preferences" className="underline underline-offset-2 hover:text-gold-700">
        Preferences
      </Link>
      ).
    </p>
  </div>
);
