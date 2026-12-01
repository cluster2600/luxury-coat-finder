import { Link } from 'react-router-dom';
import { Heart, Shield, Truck, RotateCcw, Twitter, Instagram, Linkedin, Github, Mail, Globe } from 'lucide-react';
import { cn } from '../../utils/format';

interface FooterProps {
  className?: string;
}

export const Footer = ({ className }: FooterProps) => {
  const currentYear = new Date().getFullYear();

  const navigation = {
    'Find Coats': [
      { label: 'Cashmere Coats', href: '/search?materials=cashmere' },
      { label: 'Alpaca Coats', href: '/search?materials=alpaca' },
      { label: 'Vicuña Coats', href: '/search?materials=vicuna' },
      { label: 'Camel Hair Coats', href: '/search?materials=camel_hair' },
      { label: 'Size 52 / EU 52', href: '/search?sizeEu=52' },
      { label: 'Long Coats (120cm+)', href: '/search?minLength=120' },
    ],
    'Platforms': [
      { label: 'Vestiaire Collective', href: '/platforms/vestiaire' },
      { label: 'The RealReal', href: '/platforms/therealreal' },
      { label: 'Grailed', href: '/platforms/grailed' },
      { label: 'Farfetch Pre-Owned', href: '/platforms/farfetch_preowned' },
      { label: 'Net-a-Porter Pre-Owned', href: '/platforms/netaporter_preowned' },
      { label: 'All Platforms', href: '/platforms' },
    ],
    'Features': [
      { label: 'Price Alerts', href: '/alerts' },
      { label: 'Watchlist', href: '/saved' },
      { label: 'Price History', href: '/price-history' },
      { label: 'Material Guide', href: '/guide/materials' },
      { label: 'Size Guide', href: '/guide/sizes' },
      { label: 'Condition Guide', href: '/guide/conditions' },
    ],
    'Company': [
      { label: 'About Us', href: '/about' },
      { label: 'Blog', href: '/blog' },
      { label: 'Careers', href: '/careers' },
      { label: 'Press', href: '/press' },
      { label: 'Contact', href: '/contact' },
      { label: 'API Docs', href: '/api-docs' },
    ],
  };

  const features = [
    { icon: Shield, title: 'Authenticated', desc: 'Every item verified by experts' },
    { icon: Truck, title: 'Global Shipping', desc: 'Ships to 100+ countries' },
    { icon: RotateCcw, title: 'Easy Returns', desc: '14-day return policy' },
    { icon: Heart, title: 'Price Alerts', desc: 'Never miss a price drop' },
  ];

  const socialLinks = [
    { icon: Twitter, href: 'https://twitter.com', label: 'Twitter' },
    { icon: Instagram, href: 'https://instagram.com', label: 'Instagram' },
    { icon: Linkedin, href: 'https://linkedin.com', label: 'LinkedIn' },
    { icon: Github, href: 'https://github.com', label: 'GitHub' },
  ];

  return (
    <footer className={cn('bg-luxury-950 text-luxury-100', className)}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-8 mb-12">
          {/* Brand */}
          <div className="col-span-2 lg:col-span-2">
            <Link to="/" className="flex items-center gap-2 mb-6" aria-label="Luxury Coat Finder - Home">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-gold-400 to-amber-600 flex items-center justify-center">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a5 5 0 0110 0M7 16a5 5 0 0110 0M7 16V4a2 2 0 012-2h6a2 2 0 012 2v12" />
                </svg>
              </div>
              <span className="font-serif text-2xl font-bold text-white">Luxury Coat Finder</span>
            </Link>
            <p className="text-luxury-400 mb-6 max-w-xs">
              The ultimate search engine for luxury pre-owned coats. Find cashmere, alpaca, vicuña, and camel hair coats in your size across all major resale platforms.
            </p>
            <div className="flex gap-4">
              {socialLinks.map(social => (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-luxury-800 flex items-center justify-center text-luxury-400 hover:bg-luxury-700 hover:text-white transition-colors"
                  aria-label={social.label}
                >
                  <social.icon className="w-5 h-5" />
                </a>
              ))}
            </div>
          </div>

          {/* Navigation columns */}
          {Object.entries(navigation).map(([category, links]) => (
            <nav key={category} aria-label={category}>
              <h3 className="font-semibold text-white mb-4">{category}</h3>
              <ul className="space-y-3" role="list">
                {links.map(link => (
                  <li key={link.href}>
                    <Link
                      to={link.href}
                      className="text-luxury-400 hover:text-gold-400 transition-colors text-sm"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Features */}
        <div className="border-t border-luxury-800 py-12 mb-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {features.map((feature, index) => (
              <div key={index} className="text-center">
                <div className="w-12 h-12 rounded-xl bg-luxury-800 flex items-center justify-center mx-auto mb-4 text-gold-400">
                  <feature.icon className="w-6 h-6" />
                </div>
                <h4 className="font-medium text-white mb-1">{feature.title}</h4>
                <p className="text-luxury-400 text-sm">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Newsletter */}
        <div className="bg-luxury-900 rounded-2xl p-8 md:p-12 mb-12">
          <div className="max-w-2xl mx-auto text-center">
            <h3 className="font-serif text-2xl font-bold text-white mb-2">Never Miss a Deal</h3>
            <p className="text-luxury-400 mb-6">
              Get notified when new coats matching your criteria are listed. Set up price alerts for your dream pieces.
            </p>
            <form className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto" onSubmit={(e) => e.preventDefault()}>
              <input
                type="email"
                placeholder="your@email.com"
                className="flex-1 px-4 py-3 bg-luxury-800 border border-luxury-700 rounded-xl text-white placeholder-luxury-500 focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-transparent"
                aria-label="Email address"
                required
              />
              <button
                type="submit"
                className="px-6 py-3 bg-gradient-to-r from-gold-500 to-amber-600 text-white font-medium rounded-xl hover:from-gold-600 hover:to-amber-700 transition-all"
              >
                Subscribe
              </button>
            </form>
            <p className="text-luxury-500 text-xs mt-3">No spam. Unsubscribe anytime.</p>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-luxury-500 text-sm">
          <p>© {currentYear} Luxury Coat Finder. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="hover:text-gold-400 transition-colors">Privacy</Link>
            <Link to="/terms" className="hover:text-gold-400 transition-colors">Terms</Link>
            <Link to="/cookies" className="hover:text-gold-400 transition-colors">Cookies</Link>
            <Link to="/accessibility" className="hover:text-gold-400 transition-colors">Accessibility</Link>
          </div>
          <div className="flex items-center gap-2 text-luxury-600">
            <Globe className="w-4 h-4" />
            <select className="bg-transparent border-none text-luxury-400 focus:outline-none appearance-none cursor-pointer">
              <option value="en">English</option>
              <option value="fr">Français</option>
              <option value="de">Deutsch</option>
              <option value="it">Italiano</option>
              <option value="es">Español</option>
              <option value="ja">日本語</option>
              <option value="zh">中文</option>
            </select>
            <span className="text-luxury-600">|</span>
            <span>EUR €</span>
          </div>
        </div>

        {/* Powered by Cloudflare */}
        <div className="mt-8 pt-8 border-t border-luxury-800 text-center text-luxury-600 text-sm">
          <p>Built with ❤️ on Cloudflare Workers, D1, R2, KV, Queues & Browser Rendering</p>
        </div>
      </div>
    </footer>
  );
}