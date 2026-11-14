import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface CampaignHeaderProps {
  onNavigatePledge: () => void;
}

export const CampaignHeader: React.FC<CampaignHeaderProps> = ({ onNavigatePledge }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: '#messages', label: 'Key Messages' },
    { href: '#sources', label: 'Energy Mix' },
    { href: '#actions', label: 'Youth Actions' },
    { href: '#share', label: 'Share Post' }
  ];

  const handleLinkClick = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F8FAF7]/95 backdrop-blur-sm border-b border-stone-200/90">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-[#0D4A2E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0D4A2E]"
        >
          Clean Energy Kenya
        </a>

        {/* Zone 2: 4 single-line text navigation links */}
        <nav aria-label="Campaign navigation" className="hidden md:flex items-center gap-7">
          {navItems.map(item => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-stone-700 hover:text-[#0D4A2E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0D4A2E]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: 1 primary action + mobile menu button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNavigatePledge}
            className="hidden sm:inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D4A2E]"
          >
            Join the Pledge
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(prev => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-stone-200 text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-stone-200 bg-white px-4 py-3 space-y-1">
          {navItems.map(item => (
            <a
              key={item.href}
              href={item.href}
              onClick={handleLinkClick}
              className="flex items-center min-h-[44px] px-2 text-sm font-medium text-stone-700 hover:text-[#0D4A2E] rounded-md"
            >
              {item.label}
            </a>
          ))}
          <div className="pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigatePledge();
              }}
              className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0D4A2E] hover:bg-[#093621] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join the Pledge
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
