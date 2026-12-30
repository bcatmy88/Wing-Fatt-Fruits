import { useEffect } from 'react';
import {
  BookOpen,
  DatabaseBackup,
  Lock,
  Megaphone,
  Package,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AppPage, Language, StoreSettings } from '../types';
import { TEXT } from '../utils/i18n';

interface SidebarDrawerProps {
  open: boolean;
  activePage: AppPage;
  lang: Language;
  settings: StoreSettings;
  authenticated: boolean;
  onClose: () => void;
  onNavigate: (page: AppPage) => void;
  onLockNow: () => void;
}

export function SidebarDrawer({
  open,
  activePage,
  lang,
  authenticated,
  onClose,
  onNavigate,
  onLockNow,
}: SidebarDrawerProps) {
  const t = TEXT[lang];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const menuItems: { id: AppPage; label: string; icon: typeof BookOpen }[] = [
    { id: 'customers', label: t.navCustomers, icon: Users },
    { id: 'market_prices', label: t.navMarketPrices, icon: TrendingUp },
    { id: 'accounting', label: t.navAccounting, icon: BookOpen },
    { id: 'fb_ads', label: t.navFbAds, icon: Megaphone },
    { id: 'debts', label: t.navDebts, icon: Wallet },
    { id: 'products', label: t.navProducts, icon: Package },
    { id: 'backup', label: t.navBackup, icon: DatabaseBackup },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 flex ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <div
        className={`fixed inset-0 bg-black/35 transition-opacity duration-300 ease-out ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'translate-x-0 shadow-2xl' : '-translate-x-full shadow-none'
        }`}
      >
        <div className="flex items-center justify-between bg-[#8F9A3C] px-5 py-4 text-white">
          <div className="min-w-0 leading-tight">
            <div className="whitespace-nowrap text-[16px] font-bold tracking-tight">
              荣发水果
            </div>
            <div className="mt-0.5 whitespace-nowrap text-[11px] font-medium tracking-wider text-white/90">
              WING FATT FRUITS
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            tabIndex={open ? 0 : -1}
            aria-label={t.close}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/90 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1.5">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    tabIndex={open ? 0 : -1}
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-4 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#F3F5E7] text-[#5C6423]'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="whitespace-nowrap text-[13px]">
                        {item.label}
                      </span>
                    </span>
                    {!authenticated && item.id !== 'market_prices' && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {authenticated && (
          <div className="border-t border-slate-100 p-3">
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                onLockNow();
                onClose();
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#F0C9CF] bg-[#FDF2F3] px-4 text-[13px] font-semibold text-[#B42336] transition-colors hover:bg-[#FAE6E9]"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>{t.lockNow}</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
