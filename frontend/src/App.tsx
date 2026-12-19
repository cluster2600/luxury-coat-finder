import { BrowserRouter, Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import { useState, useCallback } from 'react';
import { MainLayout } from './components/layout/MainLayout';
import { OwnerProvider, useOwner } from './hooks/useOwner';
import { Home } from './pages/Home';
import { Search } from './pages/Search';
import { Saved } from './pages/Saved';
import { Alerts } from './pages/Alerts';
import { Preferences } from './pages/Preferences';
import { Platforms } from './pages/Platforms';
import { Shops } from './pages/Shops';
import { About, Contact, Guide } from './pages/Info';

export default function App() {
  return (
    <BrowserRouter>
      <OwnerProvider>
        <AppInner />
      </OwnerProvider>
    </BrowserRouter>
  );
}

function AppInner() {
  const navigate = useNavigate();
  const owner = useOwner();
  const [searchValue, setSearchValue] = useState('');

  const handleSearch = useCallback((query: string) => {
    setSearchValue(query);
    const params = new URLSearchParams(window.location.pathname === '/search' ? window.location.search : '');
    if (!params.has('garment') && /\b(?:suits?|anzug|costume|completo)\b/i.test(query)) params.set('garment', 'suit');
    params.set('q', query);
    navigate(`/search?${params.toString()}`);
  }, [navigate]);

  return (
    <Routes>
      {/* Home page has its own header */}
      <Route path="/" element={<Home searchValue={searchValue} onSearchChange={setSearchValue} onSearch={handleSearch} />} />

      <Route
        element={
          <MainLayout
            searchValue={searchValue}
            onSearchChange={setSearchValue}
            onSearch={handleSearch}
            savedCount={owner.authenticated ? owner.saved.length : 0}
          />
        }
      >
        <Route path="/search" element={<Search />} />
        <Route path="/saved" element={<Saved />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/preferences" element={<Preferences />} />
        <Route path="/shops" element={<Shops />} />
        <Route path="/platforms" element={<Platforms />} />
        <Route path="/platforms/:id" element={<Navigate to="/platforms" replace />} />
        <Route path="/guide/*" element={<Guide />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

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
