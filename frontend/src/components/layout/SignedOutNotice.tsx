import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';

/** Shown on owner-only pages when no valid access token is stored. */
export const SignedOutNotice = ({ what }: { what: string }) => (
  <div className="mx-auto max-w-md rounded-2xl border border-luxury-200 bg-white p-8 text-center">
    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-luxury-100">
      <KeyRound className="h-6 w-6 text-luxury-500" />
    </div>
    <p className="text-luxury-700">{what} are private to the owner of this finder.</p>
    <p className="mt-2 text-sm text-luxury-500">
      Enter your access token on{' '}
      <Link to="/preferences" className="font-medium text-luxury-800 underline underline-offset-2 hover:text-gold-700">
        Preferences
      </Link>
      .
    </p>
  </div>
);
