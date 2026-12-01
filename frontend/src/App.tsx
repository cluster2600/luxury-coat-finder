import { BrowserRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { Home } from './pages/Home';
import { Search } from './pages/Search';
import { useState, useCallback } from 'react';

export default function App() {
  return (
    <BrowserRouter>
      <AppInner />
    </BrowserRouter>
  );
}

function AppInner() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchValue, setSearchValue] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [user, setUser] = useState<{ name: string; avatar?: string } | null>(null);

  const handleSearch = useCallback((query: string) => {
    setSearchValue(query);
    const params = new URLSearchParams();
    params.set('q', query);
    navigate(`/search?${params.toString()}`);
  }, [navigate]);

  const handleSearchChange = useCallback((value: string) => {
    setSearchValue(value);
  }, []);

  return (
    <Routes>
      {/* Home page without layout */}
      <Route path="/" element={<Home searchValue={searchValue} onSearchChange={handleSearchChange} onSearch={handleSearch} />} />
      
      {/* All other pages with layout */}
      <Route
        element={
          <MainLayout
            searchValue={searchValue}
            onSearchChange={handleSearchChange}
            onSearch={handleSearch}
            savedCount={savedCount}
            user={user}
          />
        }
      >
        <Route path="/search" element={<Search />} />
        <Route path="/saved" element={<SavedPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/preferences" element={<PreferencesPage />} />
        <Route path="/platforms/:id" element={<PlatformPage />} />
        <Route path="/platforms" element={<PlatformsPage />} />
        <Route path="/guide/*" element={<GuidePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

// Placeholder pages
const SavedPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Saved Coats</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Your saved coats will appear here.</p>
    </div>
  </div>
);

const AlertsPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Price Alerts</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Set up alerts to be notified when prices drop.</p>
    </div>
  </div>
);

const PreferencesPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Preferences</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Configure your search preferences and notifications.</p>
    </div>
  </div>
);

const PlatformPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Platform Details</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Platform information and statistics.</p>
    </div>
  </div>
);

const PlatformsPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">All Platforms</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Browse all 20+ supported resale platforms.</p>
    </div>
  </div>
);

const GuidePage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Guides</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Material guides, size guides, and condition guides.</p>
    </div>
  </div>
);

const AboutPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">About Us</h1>
    <div className="prose max-w-3xl mx-auto text-luxury-600">
      <p className="mb-4">Luxury Coat Finder is the premier search engine for pre-owned luxury coats.</p>
      <p className="mb-4">We search across 20+ resale platforms to help you find the perfect cashmere, alpaca, vicuña, or camel hair coat in your exact size and specifications.</p>
    </div>
  </div>
);

const ContactPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
    <h1 className="font-serif text-3xl font-bold text-luxury-900 mb-8">Contact</h1>
    <div className="text-center py-16">
      <p className="text-luxury-500">Get in touch with our team.</p>
    </div>
  </div>
);

const LoginPage = () => (
  <div className="max-w-md mx-auto px-4 py-16">
    <div className="bg-white rounded-2xl border border-luxury-200 p-8">
      <h1 className="font-serif text-2xl font-bold text-luxury-900 mb-6 text-center">Sign In</h1>
      <form className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-luxury-700 mb-1">Email</label>
          <input type="email" className="w-full px-4 py-3 border border-luxury-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-luxury-500" />
        </div>
        <div>
          <label className="block text-sm font-medium text-luxury-700 mb-1">Password</label>
          <input type="password" className="w-full px-4 py-3 border border-luxury-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-luxury-500" />
        </div>
        <button type="submit" className="w-full py-3 bg-luxury-900 text-white rounded-lg font-medium hover:bg-luxury-950 transition-colors">
          Sign In
        </button>
      </form>
    </div>
  </div>
);

const NotFound = () => (
  <div className="min-h-[60vh] flex items-center justify-center px-4">
    <div className="text-center">
      <h1 className="font-serif text-6xl font-bold text-luxury-900 mb-4">404</h1>
      <p className="text-xl text-luxury-600 mb-6">Page not found</p>
      <Link to="/" className="text-luxury-700 hover:text-gold-600 font-medium">
        ← Back to Home
      </Link>
    </div>
  </div>
);