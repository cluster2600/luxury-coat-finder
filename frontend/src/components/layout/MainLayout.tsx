import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { Footer } from './Footer';
import { useState } from 'react';

interface MainLayoutProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  onSearch: (query: string) => void;
  savedCount: number;
  user?: { name: string; avatar?: string } | null;
}

export const MainLayout = ({
  searchValue,
  onSearchChange,
  onSearch,
  savedCount,
  user,
}: MainLayoutProps) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        onSearch={onSearch}
        savedCount={savedCount}
        user={user}
        isMobileMenuOpen={isMobileMenuOpen}
        onMobileMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />
      
      <main className="flex-1 pt-16 lg:pt-14" id="main-content">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}