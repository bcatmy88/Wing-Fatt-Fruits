import { BookOpen, DatabaseBackup, Megaphone, Package, Settings, Users, Wallet, X } from 'lucide-react';
import { AppPage, Language, StoreSettings } from '../types';
import { TEXT } from '../utils/i18n';

interface SidebarDrawerProps {
  open: boolean;
  activePage: AppPage;
  lang: Language;
  settings: StoreSettings;
  onClose: () => void;
  onNavigate: (page: AppPage) => void;
}

export function SidebarDrawer({
  open,
  activePage,
  lang,
  onClose,
  onNavigate,
}: SidebarDrawerProps) {
  if (!open) return null;
  const t = TEXT[lang];

  const menuItems: { id: AppPage; label: string; icon: typeof BookOpen }[] = [
    { id: 'customers', label: t.navCustomers, icon: Users },
    { id: 'accounting', label: t.navAccounting, icon: BookOpen },
    { id: 'fb_ads', label: t.navFbAds, icon: Megaphone },
    { id: 'debts', label: t.navDebts, icon: Wallet },
    { id: 'products', label: t.navProducts, icon: Package },
    { id: 'backup', label: t.navBackup, icon: DatabaseBackup },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl">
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
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#F3F5E7] text-[#5C6423]'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="whitespace-nowrap text-[13px]">
                      {item.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </div>
  );
}
