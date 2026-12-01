import { Link, useLocation } from 'react-router-dom';
import { Menu, X, Search, Heart, User, Settings, LogOut, Bell, ChevronDown } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../../utils/format';
import { useState } from 'react';

interface HeaderProps {
  onSearch: (query: string) => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  savedCount: number;
  user?: { name: string; avatar?: string } | null;
  isMobileMenuOpen: boolean;
  onMobileMenuToggle: () => void;
}

export const Header = ({
  onSearch,
  searchValue,
  onSearchChange,
  savedCount,
  user,
  isMobileMenuOpen,
  onMobileMenuToggle,
}: HeaderProps) => {
  const [showUserMenu, setShowUserMenu] = useState(false);
  const location = useLocation();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchValue.trim()) {
      onSearch(searchValue.trim());
    }
  };

  const isHome = location.pathname === '/';

  return (
    <header className={cn(
      'fixed top-0 left-0 right-0 z-40 transition-all duration-300',
      'bg-white/95 backdrop-blur-md border-b border-luxury-200',
      !isHome && 'shadow-sm'
    )}>
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-label="Main navigation">
        <div className="flex items-center justify-between h-16 lg:h-14">
          {/* Logo */}
          <Link 
            to="/" 
            className="flex items-center gap-2 text-luxury-900 hover:opacity-80 transition-opacity"
            aria-label="Luxury Coat Finder - Home"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-luxury-700 to-luxury-900 flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a5 5 0 0110 0M7 16a5 5 0 0110 0M7 16V4a2 2 0 012-2h6a2 2 0 012 2v12" />
              </svg>
            </div>
            <span className="font-serif text-xl font-semibold hidden sm:block">Luxury Coat Finder</span>
          </Link>

          {/* Search Bar */}
          <div className="flex-1 max-w-2xl mx-6 lg:mx-8 hidden lg:block">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-luxury-400" aria-hidden="true" />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search cashmere, alpaca, vicuña, camel hair coats..."
                className="w-full pl-12 pr-4 py-2.5 bg-luxury-50 border border-luxury-200 rounded-full text-luxury-900 placeholder-luxury-400 focus:outline-none focus:ring-2 focus:ring-luxury-500 focus:border-transparent transition-all"
                aria-label="Search for luxury coats"
              />
            </form>
          </div>

          {/* Mobile Search Toggle */}
          <button
            className="lg:hidden p-2 text-luxury-600 hover:text-luxury-900 hover:bg-luxury-100 rounded-full transition-colors"
            onClick={() => document.getElementById('mobile-search')?.classList.toggle('hidden')}
            aria-label="Toggle search"
          >
            <Search className="w-6 h-6" />
          </button>

          {/* Right Side Actions */}
          <div className="flex items-center gap-2 lg:gap-4">
            {/* Saved Items */}
            <Link 
              to="/saved" 
              className="relative p-2 text-luxury-600 hover:text-luxury-900 hover:bg-luxury-100 rounded-full transition-colors"
              aria-label={`Saved items (${savedCount})`}
            >
              <Heart className="w-6 h-6" fill={savedCount > 0 ? 'currentColor' : 'none'} stroke="currentColor" />
              {savedCount > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-gold-500 text-white text-xs font-medium flex items-center justify-center">
                  {savedCount > 99 ? '99+' : savedCount}
                </span>
              )}
            </Link>

            {/* User Menu */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setShowUserMenu(!showUserMenu)}
                  className="flex items-center gap-2 p-1.5 rounded-full hover:bg-luxury-100 transition-colors"
                  aria-expanded={showUserMenu}
                  aria-haspopup="true"
                >
                  {user.avatar ? (
                    <img src={user.avatar} alt="" className="w-8 h-8 rounded-full" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-luxury-200 flex items-center justify-center">
                      <User className="w-5 h-5 text-luxury-600" />
                    </div>
                  )}
                  <ChevronDown className="w-4 h-4 text-luxury-500" />
                </button>

                {showUserMenu && (
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl border border-luxury-200 shadow-lg py-2 animate-slide-in-right">
                    <div className="px-4 py-2 border-b border-luxury-200">
                      <p className="font-medium text-luxury-900">{user.name}</p>
                      <p className="text-sm text-luxury-500">Premium Member</p>
                    </div>
                    <Link to="/preferences" className="flex items-center gap-3 px-4 py-2 text-luxury-700 hover:bg-luxury-50">
                      <Settings className="w-5 h-5" />
                      Preferences
                    </Link>
                    <Link to="/saved" className="flex items-center gap-3 px-4 py-2 text-luxury-700 hover:bg-luxury-50">
                      <Heart className="w-5 h-5" />
                      Saved Coats
                    </Link>
                    <Link to="/alerts" className="flex items-center gap-3 px-4 py-2 text-luxury-700 hover:bg-luxury-50">
                      <Bell className="w-5 h-5" />
                      Price Alerts
                    </Link>
                    <hr className="my-2 border-luxury-200" />
                    <button className="flex items-center gap-3 px-4 py-2 text-red-600 hover:bg-red-50 w-full text-left">
                      <LogOut className="w-5 h-5" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link 
                to="/login" 
                className="hidden sm:flex items-center gap-2 px-4 py-2 bg-luxury-900 text-luxury-50 rounded-full text-sm font-medium hover:bg-luxury-950 transition-colors"
              >
                <User className="w-5 h-5" />
                Sign In
              </Link>
            )}

            {/* Mobile Menu Toggle */}
            <button
              className="lg:hidden p-2 text-luxury-600 hover:text-luxury-900 hover:bg-luxury-100 rounded-full transition-colors"
              onClick={onMobileMenuToggle}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-menu"
              aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div id="mobile-search" className={cn('hidden lg:hidden px-4 pb-4', 'animate-slide-up')}>
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-luxury-400" aria-hidden="true" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search coats..."
              className="w-full pl-12 pr-4 py-3 bg-luxury-50 border border-luxury-200 rounded-xl text-luxury-900 placeholder-luxury-400 focus:outline-none focus:ring-2 focus:ring-luxury-500 focus:border-transparent"
              aria-label="Search for luxury coats"
            />
          </form>
        </div>

        {/* Mobile Menu */}
        <div 
          id="mobile-menu"
          className={cn(
            'lg:hidden overflow-hidden transition-all duration-300',
            isMobileMenuOpen ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'
          )}
        >
          <div className="px-4 pb-4 space-y-2 border-t border-luxury-200">
            <Link to="/search" className="block px-4 py-3 text-luxury-700 hover:bg-luxury-50 rounded-lg transition-colors">Search Coats</Link>
            <Link to="/saved" className="block px-4 py-3 text-luxury-700 hover:bg-luxury-50 rounded-lg transition-colors flex items-center gap-3">
              <Heart className="w-5 h-5" />
              Saved Coats {savedCount > 0 && `(${savedCount})`}
            </Link>
            <Link to="/alerts" className="block px-4 py-3 text-luxury-700 hover:bg-luxury-50 rounded-lg transition-colors flex items-center gap-3">
              <Bell className="w-5 h-5" />
              Price Alerts
            </Link>
            {user ? (
              <>
                <Link to="/preferences" className="block px-4 py-3 text-luxury-700 hover:bg-luxury-50 rounded-lg transition-colors flex items-center gap-3">
                  <Settings className="w-5 h-5" />
                  Preferences
                </Link>
                <button className="w-full text-left px-4 py-3 text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-3">
                  <LogOut className="w-5 h-5" />
                  Sign Out
                </button>
              </>
            ) : (
              <Link to="/login" className="block px-4 py-3 text-center bg-luxury-900 text-luxury-50 rounded-lg font-medium hover:bg-luxury-950 transition-colors">Sign In</Link>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}