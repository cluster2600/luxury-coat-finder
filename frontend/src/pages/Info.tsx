import { Link } from 'react-router-dom';

const Page = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
    <h1 className="mb-8 font-serif text-3xl font-bold text-luxury-900">{title}</h1>
    <div className="space-y-4 leading-relaxed text-luxury-600">{children}</div>
  </div>
);

export const About = () => (
  <Page title="About">
    <p>
      Luxury Coat Finder is a personal project: a search tool for one very specific coat. Long (120 cm and
      up), EU 52, in cashmere, alpaca, vicuña or camel hair, and not black.
    </p>
    <p>
      It reads listings from a few resale sites (see <Link to="/platforms" className="underline underline-offset-2">Platforms</Link>),
      opens each likely candidate's product page to read its size, length and composition, and ranks the
      results against those criteria. Prices are converted to CHF.
    </p>
    <p>
      Listings that don't state a size or length are still shown, lower down and marked
      &ldquo;unconfirmed&rdquo;. Always check the listing itself before buying. This site doesn't sell or
      authenticate anything.
    </p>
  </Page>
);

export const Contact = () => (
  <Page title="Contact">
    <p>This is a personal project with no support team. Issues and suggestions go to the project&apos;s GitHub repository.</p>
  </Page>
);

export const Guide = () => (
  <Page title="Guide">
    <h2 className="font-serif text-xl text-luxury-900">Materials</h2>
    <p>
      Composition is read from the listing. When a listing names a fibre without a percentage (&ldquo;wool and
      cashmere coat&rdquo;), it is shown without a percentage rather than assumed to be 100%.
    </p>
    <h2 className="font-serif text-xl text-luxury-900">Size</h2>
    <p>
      EU, IT, FR and DE sizes are read as the same number. Ranges such as 50–52 match any size inside them.
    </p>
    <h2 className="font-serif text-xl text-luxury-900">Length</h2>
    <p>
      Only a length stated in the listing counts as confirmed. Turn on &ldquo;Only confirmed size &amp; length&rdquo; in
      search to hide everything else.
    </p>
  </Page>
);
