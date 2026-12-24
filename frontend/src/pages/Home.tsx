import { Link } from 'react-router-dom';
import {
  Search,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Globe2,
  Ruler,
  BadgeCheck,
  Layers,
  Gem,
} from 'lucide-react';

const MATERIALS = [
  {
    name: 'Vicuña',
    icon: '🦙',
    tagline: 'The rarest fiber in the world',
    description: 'Softer than cashmere and warmer than wool, gathered once a year from the Andes.',
    href: '/search?materials=vicuna&sizeEu=52&minLength=120',
  },
  {
    name: 'Cashmere',
    icon: '🐐',
    tagline: 'Quiet, enduring luxury',
    description: 'Ultra-fine Mongolian down with an unmistakable hand and lasting warmth.',
    href: '/search?materials=cashmere&sizeEu=52&minLength=120',
  },
  {
    name: 'Alpaca',
    icon: '🦙',
    tagline: 'Light as air, deeply warm',
    description: 'A silky Andean fleece that drapes beautifully without weight.',
    href: '/search?materials=alpaca&sizeEu=52&minLength=120',
  },
  {
    name: 'Camel hair',
    icon: '🐫',
    tagline: 'Natural temperature control',
    description: 'A dense, golden undercoat prized by tailors for structured outerwear.',
    href: '/search?materials=camel_hair&sizeEu=52&minLength=120',
  },
];

const FEATURES = [
  {
    icon: Layers,
    title: 'Several resale sites, one search',
    body: 'Vestiaire Collective, Grailed and Vinted are searched every six hours and ranked together.',
  },
  {
    icon: Ruler,
    title: 'Measured, not guessed',
    body: 'Size, length and composition are read from each product page. Anything unverified is labelled as such.',
  },
  {
    icon: ShieldCheck,
    title: 'Alerts, not browsing',
    body: 'Get notified when a new match appears, a saved item drops in price, or it sells.',
  },
  {
    icon: Globe2,
    title: 'Prices in CHF',
    body: 'Listing prices are converted to Swiss francs so the budget filter and sorting compare like with like.',
  },
];

const STATS = [
  { value: '3', label: 'Resale sites' },
  { value: '4', label: 'Noble fibers' },
  { value: 'EU 52', label: 'Your size' },
  { value: '120 cm', label: 'Minimum length' },
];

export const Home = ({
  searchValue,
  onSearchChange,
  onSearch,
}: {
  searchValue: string;
  onSearchChange: (value: string) => void;
  onSearch: (query: string) => void;
}) => {
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (searchValue.trim()) onSearch(searchValue.trim());
  };

  return (
    <div className="min-h-screen bg-luxury-50 text-luxury-950 antialiased">
      {/* Navigation */}
      <header className="relative z-30 mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-10">
        <Link to="/" className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center border border-luxury-800 font-serif text-lg text-luxury-900">
            LC
          </span>
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="font-serif text-lg tracking-wide text-luxury-950">Luxury Coat Finder</span>
            <span className="text-[10px] uppercase tracking-[0.28em] text-luxury-500">
              Cashmere · Alpaca · Vicuña · Camel
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 text-xs font-medium uppercase tracking-[0.18em] text-luxury-600 md:flex">
          <Link to="/search" className="transition-colors hover:text-luxury-950">Search</Link>
          <Link to="/shops" className="transition-colors hover:text-luxury-950">Shops</Link>
          <Link to="/platforms" className="hidden transition-colors hover:text-luxury-950 lg:inline">Platforms</Link>
          <Link to="/guide" className="transition-colors hover:text-luxury-950">Guides</Link>
          <Link to="/about" className="transition-colors hover:text-luxury-950">About</Link>
        </nav>

        <Link
          to="/search?materials=cashmere,alpaca,vicuna,camel_hair&sizeEu=52&minLength=120&excludedColors=black"
          className="hidden items-center gap-2 border border-luxury-900 px-5 py-2.5 text-xs font-medium uppercase tracking-[0.16em] text-luxury-950 transition-colors hover:bg-luxury-950 hover:text-luxury-50 sm:inline-flex"
        >
          Begin
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(60rem 40rem at 78% -10%, rgba(234,179,8,0.16), transparent 60%), radial-gradient(50rem 36rem at 8% 18%, rgba(184,168,143,0.22), transparent 62%), linear-gradient(180deg, #faf9f7 0%, #ffffff 55%, #f4f1ec 100%)',
          }}
        />
        <div className="noise-overlay pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -left-24 top-40 h-72 w-72 rounded-full bg-gold-200/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-16 px-6 pb-20 pt-10 lg:grid-cols-12 lg:items-center lg:px-10 lg:pb-28 lg:pt-16">
          {/* Copy */}
          <div className="lg:col-span-7">
            <div className="mb-8 flex items-center gap-4">
              <span className="h-px w-12 bg-luxury-400" />
              <span className="text-[11px] font-medium uppercase tracking-[0.32em] text-luxury-500">
                Pre-owned luxury outerwear
              </span>
            </div>

            <h1 className="text-balance font-serif text-[2.75rem] font-normal leading-[1.02] tracking-tight text-luxury-950 sm:text-6xl lg:text-7xl xl:text-[5.25rem]">
              The coat you have
              <br />
              been looking for.
            </h1>

            <p className="mt-8 max-w-xl text-lg leading-relaxed text-luxury-600 sm:text-xl">
              Search cashmere, alpaca, vicuña and camel hair coats in EU 52 and 120 cm+
              across a few resale sites. Black excluded.
            </p>

            {/* Search */}
            <form onSubmit={handleSubmit} className="mt-10 max-w-2xl">
              <div className="flex flex-col border border-luxury-300 bg-white shadow-[0_24px_60px_-32px_rgba(40,31,26,0.35)] transition-shadow focus-within:border-luxury-500 focus-within:shadow-[0_28px_70px_-30px_rgba(40,31,26,0.45)] sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-luxury-400" />
                  <input
                    type="search"
                    value={searchValue}
                    onChange={event => onSearchChange(event.target.value)}
                    placeholder="Loro Piana cashmere coat, navy, size 52"
                    aria-label="Search for luxury coats"
                    className="w-full bg-transparent py-4 pl-14 pr-5 text-base text-luxury-950 placeholder:text-luxury-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-3 bg-luxury-950 px-7 py-4 text-sm font-medium uppercase tracking-[0.16em] text-luxury-50 transition-colors hover:bg-luxury-800"
                >
                  Search
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <span className="text-xs uppercase tracking-[0.2em] text-luxury-400">Popular</span>
                <Link to="/search?garment=suit&q=armani&sizeEu=52" className="border-b border-luxury-400 pb-0.5 text-luxury-800">Armani suits</Link>
                <Link to="/shops" className="border-b border-luxury-400 pb-0.5 text-luxury-800 md:hidden">Shop directory</Link>
                {MATERIALS.map(material => (
                  <Link
                    key={material.name}
                    to={material.href}
                    className="border-b border-transparent pb-0.5 text-luxury-600 transition-colors hover:border-luxury-400 hover:text-luxury-950"
                  >
                    {material.name}
                  </Link>
                ))}
              </div>
            </form>
          </div>

          {/* Editorial card */}
          <div className="relative hidden lg:col-span-5 lg:block">
            <div className="absolute -left-6 -top-6 h-40 w-40 border border-luxury-300/70" aria-hidden="true" />
            <div className="relative overflow-hidden rounded-[1.75rem] border border-luxury-200 bg-white shadow-[0_50px_100px_-50px_rgba(40,31,26,0.45)]">
              <div
                className="relative flex aspect-[4/5] flex-col justify-between p-8"
                style={{
                  background:
                    'radial-gradient(120% 90% at 20% 10%, #ffffff 0%, #f6f2ea 45%, #e9e1d4 100%)',
                }}
              >
                <div className="flex items-start justify-between">
                  <span className="text-[10px] uppercase tracking-[0.3em] text-luxury-500">The edit</span>
                  <Gem className="h-5 w-5 text-gold-600" />
                </div>

                <div>
                  <p className="font-serif text-[7rem] leading-none text-luxury-900">52</p>
                  <p className="mt-2 max-w-[14rem] text-sm leading-relaxed text-luxury-600">
                    A single size, measured properly. Candidates are checked against
                    your fit and length where the listing states them.
                  </p>
                </div>

                <div className="space-y-2">
                  {['Vicuña', 'Cashmere', 'Alpaca', 'Camel hair'].map((fiber, index) => (
                    <div
                      key={fiber}
                      className="flex items-center justify-between border-t border-luxury-300/60 pt-2 text-sm"
                    >
                      <span className="text-luxury-800">{fiber}</span>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-luxury-400">
                        0{index + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="absolute -bottom-7 -left-7 border border-luxury-200 bg-white px-5 py-4 shadow-lg">
              <p className="text-[10px] uppercase tracking-[0.24em] text-luxury-400">Minimum length</p>
              <p className="font-serif text-2xl text-luxury-950">120 cm</p>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-luxury-200 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-luxury-200 px-6 sm:grid-cols-4 sm:divide-x lg:px-10">
          {STATS.map(stat => (
            <div key={stat.label} className="px-2 py-8 text-center sm:px-8 sm:py-10">
              <p className="font-serif text-3xl text-luxury-950 sm:text-4xl">{stat.value}</p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.24em] text-luxury-500">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Materials */}
      <section className="mx-auto max-w-7xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="mb-14 flex flex-col justify-between gap-6 border-b border-luxury-200 pb-8 md:flex-row md:items-end">
          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.3em] text-luxury-500">The materials</p>
            <h2 className="max-w-2xl font-serif text-4xl font-normal leading-tight text-luxury-950 sm:text-5xl">
              Four fibers worth building a wardrobe around.
            </h2>
          </div>
          <Link
            to="/guide"
            className="inline-flex items-center gap-2 self-start text-sm text-luxury-600 transition-colors hover:text-luxury-950 md:self-auto"
          >
            Read the fiber guide
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {MATERIALS.map(material => (
            <Link
              key={material.name}
              to={material.href}
              className="group flex flex-col border border-luxury-200 bg-white p-7 transition-all duration-300 hover:-translate-y-1 hover:border-luxury-400 hover:shadow-[0_30px_60px_-40px_rgba(40,31,26,0.5)]"
            >
              <span className="mb-8 text-4xl">{material.icon}</span>
              <span className="mb-2 text-[10px] uppercase tracking-[0.24em] text-gold-700">
                {material.tagline}
              </span>
              <h3 className="mb-3 font-serif text-2xl text-luxury-950">{material.name}</h3>
              <p className="mb-8 flex-1 text-sm leading-relaxed text-luxury-600">{material.description}</p>
              <span className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-luxury-700">
                Explore
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-luxury-950 py-20 text-luxury-50 lg:py-28">
        <div className="mx-auto max-w-7xl px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="mb-3 text-[11px] uppercase tracking-[0.3em] text-gold-400">Why it works</p>
              <h2 className="font-serif text-4xl font-normal leading-tight sm:text-5xl">
                Built for people who measure twice.
              </h2>
              <p className="mt-6 max-w-md text-luxury-300">
                A deliberately narrow search: the right fibers, the right size, the right
                length, and no black. Everything else is noise.
              </p>
              <Link
                to="/search?materials=cashmere,alpaca,vicuna,camel_hair&sizeEu=52&minLength=120&excludedColors=black"
                className="mt-10 inline-flex items-center gap-3 border border-gold-400/60 px-6 py-3 text-sm font-medium uppercase tracking-[0.16em] text-gold-200 transition-colors hover:bg-gold-400 hover:text-luxury-950"
              >
                Start searching
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-px overflow-hidden border border-luxury-800 sm:grid-cols-2 lg:col-span-8">
              {FEATURES.map(feature => {
                const Icon = feature.icon;
                return (
                  <div key={feature.title} className="border-luxury-800 bg-luxury-950 p-8 sm:border-r sm:border-b">
                    <Icon className="mb-6 h-6 w-6 text-gold-400" />
                    <h3 className="mb-3 font-serif text-xl text-white">{feature.title}</h3>
                    <p className="text-sm leading-relaxed text-luxury-300">{feature.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto max-w-7xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="grid grid-cols-1 items-center gap-10 border border-luxury-200 bg-white p-8 sm:p-12 lg:grid-cols-12 lg:p-16">
          <div className="lg:col-span-8">
            <div className="mb-5 inline-flex items-center gap-2 border border-gold-300 bg-gold-50 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gold-800">
              <BadgeCheck className="h-3.5 w-3.5" />
              Size 52 · 120 cm+ · Black excluded
            </div>
            <h2 className="font-serif text-3xl font-normal leading-tight text-luxury-950 sm:text-4xl lg:text-5xl">
              One search. Alerts when something fits.
            </h2>
            <p className="mt-4 max-w-xl text-luxury-600">
              Save the filters that matter and return to a shortlist that is already the right
              size, length and fiber.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:justify-end">
            <Link
              to="/search?materials=cashmere,alpaca,vicuna,camel_hair&sizeEu=52&minLength=120&excludedColors=black"
              className="inline-flex items-center justify-center gap-2 bg-luxury-950 px-6 py-3.5 text-sm font-medium uppercase tracking-[0.14em] text-white transition-colors hover:bg-luxury-800"
            >
              Search coats
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/preferences"
              className="inline-flex items-center justify-center border border-luxury-300 px-6 py-3.5 text-sm font-medium uppercase tracking-[0.14em] text-luxury-800 transition-colors hover:border-luxury-500"
            >
              Preferences
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-luxury-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-6 py-10 text-sm text-luxury-500 sm:flex-row lg:px-10">
          <div className="flex items-center gap-3">
            <Sparkles className="h-4 w-4 text-gold-600" />
            <span>Luxury Coat Finder</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <Link to="/about" className="transition-colors hover:text-luxury-900">About</Link>
            <Link to="/contact" className="transition-colors hover:text-luxury-900">Contact</Link>
          </div>
          <p className="text-xs uppercase tracking-[0.16em] text-luxury-400">
            Built on Cloudflare
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Home;
