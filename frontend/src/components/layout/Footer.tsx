import { Link } from 'react-router-dom';
import { cn } from '../../utils/format';

interface FooterProps {
  className?: string;
}

export const Footer = ({ className }: FooterProps) => {
  const navigation = {
    'Browse': [
      { label: 'Armani suits', href: '/search?garment=suit&q=armani&sizeEu=52' },
      { label: 'Cashmere', href: '/search?materials=cashmere' },
      { label: 'Alpaca', href: '/search?materials=alpaca' },
      { label: 'Vicuña', href: '/search?materials=vicuna' },
      { label: 'Camel hair', href: '/search?materials=camel_hair' },
    ],
    'Your finder': [
      { label: 'Saved items', href: '/saved' },
      { label: 'Alerts', href: '/alerts' },
      { label: 'Preferences', href: '/preferences' },
    ],
    'About': [
      { label: 'Shop directory', href: '/shops' },
      { label: 'Platforms', href: '/platforms' },
      { label: 'Guide', href: '/guide' },
      { label: 'About', href: '/about' },
      { label: 'Contact', href: '/contact' },
    ],
  };

  return (
    <footer className={cn('bg-luxury-950 text-luxury-100', className)}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-10">
          <div className="col-span-2">
            <Link to="/" className="flex items-center gap-2 mb-4" aria-label="Luxury Coat Finder - Home">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-gold-400 to-amber-600 flex items-center justify-center">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a5 5 0 0110 0M7 16a5 5 0 0110 0M7 16V4a2 2 0 012-2h6a2 2 0 012 2v12" />
                </svg>
              </div>
              <span className="font-serif text-2xl font-bold text-white">Luxury Coat Finder</span>
            </Link>
            <p className="text-luxury-400 max-w-xs text-sm">
              Find fine-fibre coats and vintage suits across resale sites.
              Listings link to the original site; check details there before buying.
            </p>
          </div>

          {Object.entries(navigation).map(([category, links]) => (
            <nav key={category} aria-label={category}>
              <h3 className="font-semibold text-white mb-4">{category}</h3>
              <ul className="space-y-3" role="list">
                {links.map(link => (
                  <li key={link.href}>
                    <Link to={link.href} className="text-luxury-400 hover:text-gold-400 transition-colors text-sm">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="pt-8 border-t border-luxury-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-luxury-500 text-sm">
          <p>Prices shown in CHF, converted from the listing currency.</p>
          <p>Built on Cloudflare Workers, D1, Queues &amp; Browser Rendering</p>
        </div>
      </div>
    </footer>
  );
};
