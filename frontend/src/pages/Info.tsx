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
      Luxury Coat Finder looks for long fine-fibre coats and vintage tailoring, especially double-breasted Armani suits in EU 52 Long.
    </p>
    <p>
      It reads listings from a few resale sites (see <Link to="/platforms" className="underline underline-offset-2">Platforms</Link>),
      opens selected product pages to read its size, length and composition, and ranks the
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
    <h2 className="font-serif text-xl text-luxury-900">Armani suits</h2>
    <p>
      <Link className="underline" to="/search?garment=suit&q=armani&sizeEu=52&sizeLength=L&styles=complete_set,double_breasted">Find double-breasted 52L sets</Link>.
      A set means the seller describes matching trousers. Check the photos for both pieces.
      US 42L corresponds to EU 52 Long. A jacket measuring at least 79 cm can be an alternative fit;
      the measurement alone does not establish Long.
    </p>
    <p>
      A 1980–85 lead has at least two compatible features. Open the listing to see the label evidence,
      date range, seller’s claim and any conflicts. An archive season can refer to the design of a later re-edition.
    </p>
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
