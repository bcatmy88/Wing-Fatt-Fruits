import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Menu,
  Minus,
  Pencil,
  Plus,
  ReceiptText,
  Scale,
  Search,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { BackupPage } from './components/BackupPage';
import { BsModal } from './components/BsModal';
import { CustomersPage } from './components/CustomersPage';
import { DebtsPage } from './components/DebtsPage';
import { EntryModal } from './components/EntryModal';
import { FbAdsPage } from './components/FbAdsPage';
import { InvoiceModal } from './components/InvoiceModal';
import { LedgerModal } from './components/LedgerModal';
import { MarketPricesPage } from './components/MarketPricesPage';
import { OwnerAuthGate } from './components/OwnerAuthGate';
import { PnlModal } from './components/PnlModal';
import { ProductsPage } from './components/ProductsPage';
import { ReceiptModal } from './components/ReceiptModal';
import { SettingsPage } from './components/SettingsPage';
import { SidebarDrawer } from './components/SidebarDrawer';
import { StatementModal } from './components/StatementModal';
import { apiUrl } from './utils/api';
import {
  clearStoredAuthSession,
  loadStoredAuthSession,
  saveStoredAuthSession,
} from './utils/auth';
import {
  DEFAULT_STORE_SETTINGS,
  getCategoryById,
  SAMPLE_CUSTOMERS,
  SAMPLE_PRODUCTS,
  SAMPLE_TRANSACTIONS,
} from './data/categories';
import {
  ActiveModal,
  AppPage,
  CustomerRecord,
  Language,
  ProductRecord,
  StoreSettings,
  ThemeMode,
  Transaction,
} from './types';
import {
  calculateMonthlySummary,
  ensureCreditInvoiceNumbers,
  exportTransactionsCsv,
  generateInvoiceNumber,
  generateReceiptNumber,
  loadCustomers,
  loadLanguage,
  loadProducts,
  loadSettings,
  loadTheme,
  loadTransactions,
  normalizePhone,
  saveCustomers,
  saveLanguage,
  saveProducts,
  saveSettings,
  saveTheme,
  saveTransactions,
  shiftMonthKey,
} from './utils/accounting';
import {
  ACCOUNT_CLASS_LABELS,
  formatDisplayDate,
  formatMonthLabel,
  formatRM,
  TEXT,
} from './utils/i18n';

export default function App() {
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    loadTransactions()
  );
  const [settings, setSettings] = useState<StoreSettings>(() => loadSettings());
  const [customers, setCustomers] = useState<CustomerRecord[]>(() =>
    loadCustomers()
  );
  const [products, setProducts] = useState<ProductRecord[]>(() =>
    loadProducts()
  );
  const [lang, setLang] = useState<Language>(() => loadLanguage());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activePage, setActivePage] = useState<AppPage>('customers');
  const [debtsTab, setDebtsTab] = useState<'receivable' | 'payable'>('receivable');
  const [monthKey, setMonthKey] = useState('2026-12');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Unified Owner Auth (30-day persistence on same device, works offline once logged in)
  const [authToken, setAuthToken] = useState<string>(
    () => loadStoredAuthSession()?.token ?? ''
  );
  const [authenticated, setAuthenticated] = useState<boolean>(() =>
    Boolean(loadStoredAuthSession())
  );
  const [missingSecret, setMissingSecret] = useState(false);
  const [authNotice, setAuthNotice] = useState('');

  const t = TEXT[lang];

  const headerTitle =
    activePage === 'customers'
      ? lang === 'zh'
        ? 'WING FATT 客户档案'
        : 'WING FATT Customers'
      : activePage === 'fb_ads'
      ? t.navFbAds
      : activePage === 'debts'
      ? t.navDebts
      : activePage === 'products'
      ? t.navProducts
      : activePage === 'market_prices'
      ? t.navMarketPrices
      : activePage === 'backup'
      ? t.navBackup
      : activePage === 'settings'
      ? t.navSettings
      : t.navAccounting;

  useEffect(() => {
    saveTransactions(transactions);
  }, [transactions]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveLanguage(lang);
  }, [lang]);

  useEffect(() => {
    saveCustomers(customers);
  }, [customers]);

  useEffect(() => {
    saveProducts(products);
  }, [products]);

  useEffect(() => {
    saveTheme(theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Verify session against server when online; never lock out existing 30-day session when offline
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    let active = true;
    const verifyServerAuth = async () => {
      try {
        const stored = loadStoredAuthSession();
        const headers: Record<string, string> = {};
        if (stored?.token) {
          headers['Authorization'] = `Bearer ${stored.token}`;
        }
        const resp = await fetch(apiUrl('/api/auth/status'), { headers });
        if (!resp.ok || !active) return;
        const json = (await resp.json()) as {
          configured?: boolean;
          missingSecret?: boolean;
          authenticated?: boolean;
        };
        if (!active) return;
        const secretMissing = Boolean(json.missingSecret || json.configured === false);
        setMissingSecret(secretMissing);
        if (secretMissing || !json.authenticated || !stored?.token) {
          if (stored?.token) {
            clearStoredAuthSession();
          }
          setAuthToken('');
          setAuthenticated(false);
        } else {
          setAuthToken(stored.token);
          setAuthenticated(true);
        }
      } catch {
        // Offline or server unreachable: keep existing valid 30-day local session unlocked
      }
    };
    verifyServerAuth();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (token: string, expiresAt: number) => {
    saveStoredAuthSession(token, expiresAt);
    setAuthToken(token);
    setAuthenticated(true);
    setMissingSecret(false);
    setAuthNotice('');
  };

  const handleLockNow = () => {
    clearStoredAuthSession();
    setAuthToken('');
    setAuthenticated(false);
    setActiveModal(null);
    setAuthNotice('');
  };

  const handleAuthInvalidated = (notice?: string) => {
    clearStoredAuthSession();
    setAuthToken('');
    setAuthenticated(false);
    setActiveModal(null);
    setAuthNotice(notice || '');
  };

  const handleLogoutAll = async () => {
    try {
      if (authToken) {
        await fetch(apiUrl('/api/auth/logout-all'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      }
    } catch {
      // ignore network error
    }
    clearStoredAuthSession();
    setAuthToken('');
    setAuthenticated(false);
    setActiveModal(null);
    setAuthNotice(
      lang === 'zh' ? '已退出所有设备，请重新登录' : 'Signed out from all devices'
    );
  };

  const summary = useMemo(
    () => calculateMonthlySummary(transactions, settings, monthKey),
    [transactions, settings, monthKey]
  );

  // Unique previously entered supplier/merchant names for 买货 dropdown
  const suppliers = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const clean = tx.party.trim();
      if (clean && clean !== 'Store Account' && clean !== 'Store Drawer') {
        set.add(clean);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (!tx.date.startsWith(monthKey)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (dateFilter && tx.date !== dateFilter) return false;
        if (q) {
          const cat = getCategoryById(tx.categoryId);
          const haystack = [
            cat?.labelZh ?? '',
            cat?.labelEn ?? '',
            tx.subLabel,
            tx.party,
            tx.note,
            tx.receiptNo ?? '',
            tx.invoiceNo ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt - a.createdAt;
      });
  }, [transactions, monthKey, typeFilter, searchQuery, dateFilter]);

  const monthHasAnyEntries = useMemo(
    () => transactions.some((tx) => tx.date.startsWith(monthKey)),
    [transactions, monthKey]
  );

  const defaultEntryDate = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    if (today.startsWith(monthKey)) return today;
    return `${monthKey}-21`;
  }, [monthKey]);

  const handleSaveEntry = (
    payload: Omit<Transaction, 'id' | 'createdAt'>,
    options?: { issueReceipt?: boolean; editingId?: string }
  ) => {
    const isCredit = payload.paymentMethod === 'credit';
    const shouldIssueInvoice = Boolean(
      options?.issueReceipt && payload.type === 'income' && isCredit
    );
    const shouldIssueReceipt = Boolean(
      options?.issueReceipt && payload.type === 'income' && !isCredit
    );

    const invoiceNo = isCredit
      ? payload.invoiceNo || generateInvoiceNumber(payload.date, transactions)
      : payload.invoiceNo;

    const receiptNo = isCredit
      ? undefined
      : payload.receiptNo ||
        (shouldIssueReceipt
          ? generateReceiptNumber(payload.date, transactions)
          : undefined);

    if (options?.editingId) {
      const existing = transactions.find((tx) => tx.id === options.editingId);
      const updatedTx: Transaction = {
        id: options.editingId,
        createdAt: existing?.createdAt ?? Date.now(),
        ...payload,
        invoiceNo,
        receiptNo,
        settledDate: isCredit ? undefined : payload.settledDate,
      };
      setTransactions((prev) =>
        prev.map((tx) => (tx.id === options.editingId ? updatedTx : tx))
      );
      setMonthKey(updatedTx.date.slice(0, 7));
      if (shouldIssueInvoice) {
        setActiveModal({ kind: 'invoice', tx: updatedTx });
      } else if (shouldIssueReceipt) {
        setActiveModal({ kind: 'receipt', tx: updatedTx });
      } else {
        setActiveModal(null);
      }
      return;
    }

    const newTx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      ...payload,
      invoiceNo,
      receiptNo,
    };
    setTransactions((prev) => [newTx, ...prev]);
    setMonthKey(newTx.date.slice(0, 7));
    if (shouldIssueInvoice) {
      setActiveModal({ kind: 'invoice', tx: newTx });
    } else if (shouldIssueReceipt) {
      setActiveModal({ kind: 'receipt', tx: newTx });
    } else {
      setActiveModal(null);
    }
  };

  const handleDeleteEntry = (id: string) => {
    setTransactions((prev) => prev.filter((tx) => tx.id !== id));
    setPendingDeleteId(null);
  };

  const handleGenerateOrOpenReceipt = (tx: Transaction) => {
    if (tx.receiptNo || tx.type === 'expense') {
      setActiveModal({ kind: 'receipt', tx });
      return;
    }
    const receiptNo = generateReceiptNumber(tx.date, transactions);
    const updated = { ...tx, receiptNo };
    setTransactions((prev) =>
      prev.map((item) => (item.id === tx.id ? updated : item))
    );
    setActiveModal({ kind: 'receipt', tx: updated });
  };

  const handleRestoreBackup = (
    restoredTransactions: Transaction[],
    restoredSettings: StoreSettings,
    restoredCustomers?: CustomerRecord[],
    restoredProducts?: ProductRecord[]
  ) => {
    setTransactions(restoredTransactions);
    setSettings(restoredSettings);
    if (restoredCustomers) {
      setCustomers(restoredCustomers);
    }
    if (restoredProducts) {
      setProducts(restoredProducts);
    }
  };

  const handleResetSample = () => {
    const { updated } = ensureCreditInvoiceNumbers(SAMPLE_TRANSACTIONS);
    setTransactions(updated);
    setSettings(DEFAULT_STORE_SETTINGS);
    setCustomers(SAMPLE_CUSTOMERS);
    setProducts(SAMPLE_PRODUCTS);
    setMonthKey('2026-12');
  };

  const handleClearAll = () => {
    setTransactions([]);
  };

  const handleAddCustomer = (
    payload: Omit<CustomerRecord, 'id' | 'createdAt'>
  ) => {
    const cleanPhone = normalizePhone(payload.phone);
    const newCustomer: CustomerRecord = {
      id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      ...payload,
      phone: cleanPhone || undefined,
    };
    setCustomers((prev) => [newCustomer, ...prev]);
  };

  const handleBatchAddCustomers = (
    payloads: Omit<CustomerRecord, 'id' | 'createdAt'>[]
  ) => {
    if (payloads.length === 0) return;
    const baseTime = Date.now();
    const newRecords: CustomerRecord[] = payloads.map((payload, idx) => {
      const cleanPhone = normalizePhone(payload.phone);
      return {
        id: `cust-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: baseTime + (payloads.length - idx),
        ...payload,
        phone: cleanPhone || undefined,
      };
    });
    setCustomers((prev) => [...newRecords, ...prev]);
  };

  const handleUpdateCustomer = (
    id: string,
    patch: Partial<Omit<CustomerRecord, 'id' | 'createdAt'>>
  ) => {
    const nextPatch =
      'phone' in patch
        ? { ...patch, phone: normalizePhone(patch.phone) || undefined }
        : patch;
    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...nextPatch } : c))
    );
  };

  const handleDeleteCustomer = (id: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== id));
  };

  const handleAddProduct = (
    payload: Omit<ProductRecord, 'id' | 'createdAt' | 'createdDate'>
  ) => {
    const newProduct: ProductRecord = {
      id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdDate: new Date().toISOString().slice(0, 10),
      createdAt: Date.now(),
      ...payload,
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  const handleUpdateProduct = (
    id: string,
    patch: Partial<Omit<ProductRecord, 'id' | 'createdAt' | 'createdDate'>>
  ) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSettleBill = (txId: string, method: 'cash' | 'bank') => {
    const todayIso = new Date().toISOString().slice(0, 10);
    setTransactions((prev) => {
      const target = prev.find((tx) => tx.id === txId);
      if (!target) return prev;
      const receiptNo =
        target.receiptNo || generateReceiptNumber(todayIso, prev);
      const invoiceNo =
        target.invoiceNo || generateInvoiceNumber(target.date, prev);
      return prev.map((tx) =>
        tx.id === txId
          ? {
              ...tx,
              paymentMethod: method,
              invoiceNo,
              receiptNo,
              settledDate: todayIso,
            }
          : tx
      );
    });
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Main #8F9A3C Header — single-line layout */}
      <header className="sticky top-0 z-30 bg-[#8F9A3C] text-white shadow-sm">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.menu}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="whitespace-nowrap text-[15px] font-semibold tracking-tight text-white sm:text-lg">
              {headerTitle}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {authenticated && activePage === 'accounting' && (
              <button
                type="button"
                onClick={() => exportTransactionsCsv(transactions, monthKey, lang)}
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25 sm:px-3.5"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{t.exportCsv}</span>
              </button>
            )}

            <div className="flex shrink-0 items-center rounded-xl bg-black/15 p-0.5">
              <button
                type="button"
                onClick={() => {
                  saveLanguage('zh');
                  setLang('zh');
                }}
                className={`min-h-[32px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  lang === 'zh'
                    ? 'bg-white text-[#5C6423]'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                华语
              </button>
              <button
                type="button"
                onClick={() => {
                  saveLanguage('en');
                  setLang('en');
                }}
                className={`min-h-[32px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-white text-[#5C6423]'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 pb-10 pt-5 sm:px-6">
        {activePage === 'market_prices' ? (
          <MarketPricesPage lang={lang} />
        ) : !authenticated ? (
          <OwnerAuthGate
            lang={lang}
            missingSecret={missingSecret}
            initialError={authNotice}
            onAuthenticated={handleAuthenticated}
            onViewMarketPrices={() => setActivePage('market_prices')}
          />
        ) : (
          <>
            {activePage === 'customers' && (
              <CustomersPage
                customers={customers}
                transactions={transactions}
                monthKey={monthKey}
                lang={lang}
                onAddCustomer={handleAddCustomer}
                onBatchAddCustomers={handleBatchAddCustomers}
                onUpdateCustomer={handleUpdateCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onOpenCustomerStatement={(companyName) =>
                  setActiveModal({
                    kind: 'statement',
                    tab: 'receivable',
                    party: companyName,
                  })
                }
              />
            )}

            {activePage === 'fb_ads' && (
              <FbAdsPage
                lang={lang}
                authToken={authToken}
                onAuthInvalidated={handleAuthInvalidated}
                onLockNow={handleLockNow}
                onLogoutAll={handleLogoutAll}
              />
            )}

            {activePage === 'debts' && (
              <DebtsPage
                transactions={transactions}
                activeTab={debtsTab}
                lang={lang}
                onChangeTab={setDebtsTab}
                onOpenStatement={(tab, party) =>
                  setActiveModal({ kind: 'statement', tab, party })
                }
              />
            )}

            {activePage === 'products' && (
              <ProductsPage
                products={products}
                lang={lang}
                onAddProduct={handleAddProduct}
                onUpdateProduct={handleUpdateProduct}
                onDeleteProduct={handleDeleteProduct}
              />
            )}

            {activePage === 'backup' && (
              <BackupPage
                lang={lang}
                monthKey={monthKey}
                transactions={transactions}
                settings={settings}
                customers={customers}
                products={products}
                onRestoreBackup={handleRestoreBackup}
                onResetSample={handleResetSample}
                onClearAll={handleClearAll}
              />
            )}

            {activePage === 'settings' && (
              <SettingsPage
                settings={settings}
                theme={theme}
                lang={lang}
                onChangeTheme={(nextTheme) => {
                  saveTheme(nextTheme);
                  document.documentElement.classList.toggle(
                    'dark',
                    nextTheme === 'dark'
                  );
                  setTheme(nextTheme);
                }}
                onSave={(nextSettings) => {
                  saveSettings(nextSettings);
                  setSettings(nextSettings);
                }}
              />
            )}

            {activePage === 'accounting' && (
              <>
            {/* Top Cockpit Grid: KPIs + Actions */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-3.5 lg:col-span-6">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
                    <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                      {t.monthlyRevenue}
                    </div>
                    <div className="tabular-nums mt-1.5 whitespace-nowrap text-[17px] font-bold text-[#2E6F36] sm:text-2xl">
                      {formatRM(summary.operatingRevenue)}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
                    <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                      {t.monthlyProfit}
                    </div>
                    <div
                      className={`tabular-nums mt-1.5 whitespace-nowrap text-[17px] font-bold sm:text-2xl ${
                        summary.netProfit < 0 ? 'text-[#B42336]' : 'text-[#9B6A12]'
                      }`}
                    >
                      {formatRM(summary.netProfit)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveModal({ kind: 'entry', mode: 'add', type: 'income' })
                    }
                    className="flex min-h-[54px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#8F9A3C] px-4 text-base font-semibold text-white transition-colors hover:bg-[#7A8430] active:scale-[0.99]"
                  >
                    <Plus className="h-5 w-5 shrink-0 stroke-[2.5]" />
                    <span className="whitespace-nowrap">{t.addIncome}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveModal({ kind: 'entry', mode: 'add', type: 'expense' })
                    }
                    className="flex min-h-[54px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-[#F0C9CF] bg-[#FDF2F3] px-4 text-base font-semibold text-[#B42336] transition-colors hover:bg-[#FAE6E9] active:scale-[0.99]"
                  >
                    <Minus className="h-5 w-5 shrink-0 stroke-[2.5]" />
                    <span className="whitespace-nowrap">{t.addExpense}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveModal({ kind: 'pnl' })}
                    className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-[#D9DFB2] hover:bg-[#F3F5E7]"
                  >
                    <TrendingUp className="h-4 w-4 shrink-0 text-[#2E6F36]" />
                    <span className="whitespace-nowrap">{t.pnl}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModal({ kind: 'bs' })}
                    className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-[#D9DFB2] hover:bg-[#F3F5E7]"
                  >
                    <Scale className="h-4 w-4 shrink-0 text-[#1B5E8A]" />
                    <span className="whitespace-nowrap">{t.bs}</span>
                  </button>
                </div>
              </div>

              <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white px-2.5 py-4 sm:p-5 lg:col-span-6">
                <div className="flex items-center justify-between gap-2 px-1.5 pb-4 sm:px-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMonthKey((m) => shiftMonthKey(m, -1));
                      setDateFilter('');
                    }}
                    aria-label="Previous month"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div className="tabular-nums whitespace-nowrap text-base font-semibold text-slate-900 sm:text-lg">
                    {formatMonthLabel(monthKey, lang)}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMonthKey((m) => shiftMonthKey(m, 1));
                      setDateFilter('');
                    }}
                    aria-label="Next month"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>

                <div className="border-y border-slate-100 py-3.5 sm:py-4">
                  <div className="grid grid-cols-3 divide-x divide-slate-100 text-center">
                    <div className="px-1 sm:px-2">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.cashIn}
                      </div>
                      <div className="tabular-nums mt-1 whitespace-nowrap text-[13.5px] font-bold tracking-tight text-[#2E6F36] min-[380px]:text-[15px] sm:text-lg">
                        {formatRM(summary.totalIn)}
                      </div>
                    </div>
                    <div className="px-1 sm:px-2">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.cashOut}
                      </div>
                      <div className="tabular-nums mt-1 whitespace-nowrap text-[13.5px] font-bold tracking-tight text-[#B42336] min-[380px]:text-[15px] sm:text-lg">
                        {formatRM(summary.totalOut)}
                      </div>
                    </div>
                    <div className="px-1 sm:px-2">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.netCash}
                      </div>
                      <div
                        className={`tabular-nums mt-1 whitespace-nowrap text-[13.5px] font-bold tracking-tight min-[380px]:text-[15px] sm:text-lg ${
                          summary.netCash < 0 ? 'text-[#B42336]' : 'text-[#9B6A12]'
                        }`}
                      >
                        {formatRM(summary.netCash)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3.5 sm:pt-4">
                  <div className="grid grid-cols-4 divide-x divide-slate-100 text-center">
                    <div className="flex flex-col items-center px-0.5 sm:px-1.5">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.bank}
                      </div>
                      <div
                        className={`tabular-nums mt-1 whitespace-nowrap text-[11px] font-bold tracking-tighter min-[380px]:text-[12.5px] sm:text-[15px] sm:tracking-tight md:text-base ${
                          summary.bankEndBalance < 0
                            ? 'text-[#B42336]'
                            : 'text-[#1B5E8A]'
                        }`}
                      >
                        {formatRM(summary.bankEndBalance)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveModal({ kind: 'ledger', method: 'bank' })}
                        className="mt-2 min-h-[26px] whitespace-nowrap rounded-lg bg-[#EDF5FA] px-1.5 text-[9.5px] font-semibold text-[#1B5E8A] transition-colors hover:bg-[#DCECF5] min-[390px]:px-2 min-[390px]:text-[10px] sm:min-h-[30px] sm:px-2.5 sm:text-xs"
                      >
                        <span className="sm:hidden">{t.viewLedgerShort}</span>
                        <span className="hidden sm:inline">{t.viewLedger}</span>
                      </button>
                    </div>

                    <div className="flex flex-col items-center px-0.5 sm:px-1.5">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.cash}
                      </div>
                      <div
                        className={`tabular-nums mt-1 whitespace-nowrap text-[11px] font-bold tracking-tighter min-[380px]:text-[12.5px] sm:text-[15px] sm:tracking-tight md:text-base ${
                          summary.cashEndBalance < 0
                            ? 'text-[#B42336]'
                            : 'text-[#1F6F5C]'
                        }`}
                      >
                        {formatRM(summary.cashEndBalance)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveModal({ kind: 'ledger', method: 'cash' })}
                        className="mt-2 min-h-[26px] whitespace-nowrap rounded-lg bg-[#EDF7F4] px-1.5 text-[9.5px] font-semibold text-[#1F6F5C] transition-colors hover:bg-[#D7EFE8] min-[390px]:px-2 min-[390px]:text-[10px] sm:min-h-[30px] sm:px-2.5 sm:text-xs"
                      >
                        <span className="sm:hidden">{t.viewLedgerShort}</span>
                        <span className="hidden sm:inline">{t.viewLedger}</span>
                      </button>
                    </div>

                    <div className="flex flex-col items-center px-0.5 sm:px-1.5">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.receivableLabel}
                      </div>
                      <div className="tabular-nums mt-1 whitespace-nowrap text-[11px] font-bold tracking-tighter text-[#9B6A12] min-[380px]:text-[12.5px] sm:text-[15px] sm:tracking-tight md:text-base">
                        {formatRM(summary.receivableTotal)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDebtsTab('receivable');
                          setActivePage('debts');
                        }}
                        className="mt-2 min-h-[26px] whitespace-nowrap rounded-lg bg-[#FFF7E6] px-1.5 text-[9.5px] font-semibold text-[#9B6A12] transition-colors hover:bg-[#FEECC8] min-[390px]:px-2 min-[390px]:text-[10px] sm:min-h-[30px] sm:px-2.5 sm:text-xs"
                      >
                        <span className="sm:hidden">{t.viewLedgerShort}</span>
                        <span className="hidden sm:inline">{t.viewLedger}</span>
                      </button>
                    </div>

                    <div className="flex flex-col items-center px-0.5 sm:px-1.5">
                      <div className="whitespace-nowrap text-[11px] font-medium text-slate-500 sm:text-xs">
                        {t.payableLabel}
                      </div>
                      <div className="tabular-nums mt-1 whitespace-nowrap text-[11px] font-bold tracking-tighter text-[#B42336] min-[380px]:text-[12.5px] sm:text-[15px] sm:tracking-tight md:text-base">
                        {formatRM(summary.payableTotal)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDebtsTab('payable');
                          setActivePage('debts');
                        }}
                        className="mt-2 min-h-[26px] whitespace-nowrap rounded-lg bg-[#FDF2F3] px-1.5 text-[9.5px] font-semibold text-[#B42336] transition-colors hover:bg-[#FAE2E5] min-[390px]:px-2 min-[390px]:text-[10px] sm:min-h-[30px] sm:px-2.5 sm:text-xs"
                      >
                        <span className="sm:hidden">{t.viewLedgerShort}</span>
                        <span className="hidden sm:inline">{t.viewLedger}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* Filter Tabs & Search Row — ALWAYS side-by-side on one row */}
            <div className="flex flex-row items-center gap-2">
              <div className="flex shrink-0 items-center gap-0.5 rounded-2xl border border-slate-200 bg-slate-50 p-1">
                {(['all', 'income', 'expense'] as const).map((tab) => {
                  const label =
                    tab === 'all' ? t.all : tab === 'income' ? t.cashIn : t.cashOut;
                  const active = typeFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setTypeFilter(tab)}
                      className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-xs ${
                        active
                          ? 'bg-[#8F9A3C] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-2.5 focus-within:border-[#8F9A3C] sm:px-3.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="min-h-[42px] w-full min-w-0 bg-transparent text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <div className="relative shrink-0">
                  {dateFilter ? (
                    <button
                      type="button"
                      onClick={() => setDateFilter('')}
                      aria-label="Clear date filter"
                      className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#F3F5E7] px-1.5 text-[11px] font-medium text-[#5C6423] transition-colors hover:bg-[#E7EBCF]"
                    >
                      <Calendar className="h-3.5 w-3.5 shrink-0" />
                      <span className="tabular-nums whitespace-nowrap text-[10px]">
                        {formatDisplayDate(dateFilter)}
                      </span>
                      <X className="h-3 w-3 shrink-0" />
                    </button>
                  ) : (
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800">
                      <Calendar className="h-3.5 w-3.5 shrink-0" />
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={(e) => setDateFilter(e.target.value)}
                        aria-label="Filter by date"
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Transaction List — clean color-coded cards, zero clipping */}
            {filteredTransactions.length === 0 ? (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <p className="whitespace-nowrap text-[13px] font-medium text-slate-500">
                    {monthHasAnyEntries ? t.emptyFiltered : t.emptyTransactions}
                  </p>
                  {!monthHasAnyEntries && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveModal({ kind: 'entry', mode: 'add', type: 'income' })
                      }
                      className="mt-4 flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="whitespace-nowrap">{t.emptyAction}</span>
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <ul className="space-y-2.5">
                {filteredTransactions.map((tx) => {
                  const cat = getCategoryById(tx.categoryId);
                  const isIn = tx.type === 'income';
                  const isCredit = tx.paymentMethod === 'credit';
                  const isOperatingRevenue = tx.categoryId === 'operating_revenue';
                  const trimmedParty = tx.party.trim();
                  const isRetailParty =
                    !trimmedParty ||
                    trimmedParty === '零售' ||
                    trimmedParty === 'Retail' ||
                    trimmedParty === '门市顾客';

                  const cardColorClass = isCredit
                    ? 'border-[#E5D39E] border-l-4 border-l-[#E5B85B] bg-[#FFFBF0] hover:bg-[#FFF4D6]/80'
                    : isIn
                    ? 'border-[#C8DFCA] border-l-4 border-l-[#2E6F36] bg-[#F3FAF4] hover:bg-[#E7F5E9]'
                    : 'border-[#F0C9CF] border-l-4 border-l-[#B42336] bg-[#FEF5F6] hover:bg-[#FCE9EC]';
                  const badgeColorClass = isCredit
                    ? 'bg-[#FFEEC2] text-[#9B6A12]'
                    : isIn
                    ? 'bg-[#DDF0E0] text-[#2E6F36]'
                    : 'bg-[#F9DDE1] text-[#B42336]';
                  const amountColorClass = isCredit
                    ? 'text-[#9B6A12]'
                    : isIn
                    ? 'text-[#2E6F36]'
                    : 'text-[#B42336]';
                  const dividerColorClass = isCredit
                    ? 'border-[#E5D39E]'
                    : isIn
                    ? 'border-[#C8DFCA]'
                    : 'border-[#F0C9CF]';

                  const catLabel =
                    lang === 'zh'
                      ? cat?.labelZh ?? tx.categoryId
                      : cat?.labelEn ?? tx.categoryId;

                  const primaryTitle = isOperatingRevenue
                    ? isRetailParty
                      ? lang === 'zh'
                        ? '零售收入'
                        : 'Retail Sales'
                      : lang === 'zh'
                      ? '批发收入'
                      : 'Wholesale Sales'
                    : tx.subLabel && tx.subLabel.trim()
                    ? tx.subLabel.trim()
                    : catLabel;

                  const partyDisplay =
                    isOperatingRevenue && isRetailParty
                      ? t.walkInOption
                      : trimmedParty || t.walkInOption;

                  const clsLabel = cat
                    ? ACCOUNT_CLASS_LABELS[cat.accountClass][lang]
                    : '';
                  const showSpecialClass =
                    cat &&
                    (cat.accountClass === 'equity' ||
                      cat.accountClass === 'asset' ||
                      cat.accountClass === 'liability');

                  const paymentLabel =
                    tx.paymentMethod === 'bank'
                      ? t.bankTransfer
                      : tx.paymentMethod === 'credit'
                      ? t.creditSale
                      : t.cash;

                  const paymentBadgeClass = isCredit
                    ? 'bg-[#FFEEC2] text-[#9B6A12]'
                    : tx.paymentMethod === 'bank'
                    ? 'bg-[#EDF5FA] text-[#1B5E8A]'
                    : 'bg-[#EDF7F4] text-[#1F6F5C]';

                  const isConfirmingDelete = pendingDeleteId === tx.id;
                  const showInvoiceBtn = Boolean(
                    tx.invoiceNo || tx.paymentMethod === 'credit'
                  );
                  const showReceiptBtn = Boolean(
                    (isIn && tx.paymentMethod !== 'credit') ||
                      tx.receiptNo ||
                      tx.imageDataUrl
                  );

                  return (
                    <li
                      key={tx.id}
                      className={`rounded-2xl border px-3.5 py-3 transition-colors sm:px-4 sm:py-3.5 ${cardColorClass}`}
                    >
                      {/* Top Section: Badge + Title/Customer + Amount */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${badgeColorClass}`}
                          >
                            {lang === 'zh' ? (isIn ? '进' : '出') : isIn ? 'IN' : 'OUT'}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[14px] font-bold leading-tight text-slate-900 sm:text-[15px]">
                                {primaryTitle}
                              </span>
                              {showSpecialClass && clsLabel && (
                                <span className="whitespace-nowrap rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#9B6A12]">
                                  {clsLabel}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 break-words text-[13px] font-medium leading-snug text-slate-700">
                              {partyDisplay}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`tabular-nums shrink-0 whitespace-nowrap pt-0.5 text-right text-[15px] font-bold tracking-tight sm:text-[17px] ${amountColorClass}`}
                        >
                          {formatRM(isIn ? tx.amount : -tx.amount, { signed: true })}
                        </div>
                      </div>

                      {/* Bottom Bar: Date + Payment Method | Actions */}
                      <div
                        className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${dividerColorClass}`}
                      >
                        <div className="flex items-center gap-2 text-[12px] text-slate-600">
                          <span className="tabular-nums whitespace-nowrap font-medium">
                            {formatDisplayDate(tx.date)}
                          </span>
                          <span
                            className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${paymentBadgeClass}`}
                          >
                            {paymentLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(null)}
                                className="min-h-[32px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                              >
                                {t.cancel}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(tx.id)}
                                className="min-h-[32px] whitespace-nowrap rounded-lg bg-[#B42336] px-2.5 text-[11px] font-semibold text-white hover:bg-[#991D2D]"
                              >
                                {t.delete}
                              </button>
                            </>
                          ) : (
                            <>
                              {showInvoiceBtn && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveModal({ kind: 'invoice', tx })
                                  }
                                  className="flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#E5C97B] bg-white px-2.5 text-[11px] font-semibold text-[#9B6A12] transition-colors hover:bg-[#FFF3D1] sm:text-xs"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" />
                                  <span className="whitespace-nowrap">{t.invoice}</span>
                                </button>
                              )}
                              {showReceiptBtn && (
                                <button
                                  type="button"
                                  onClick={() => handleGenerateOrOpenReceipt(tx)}
                                  className={`flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition-colors sm:text-xs ${
                                    tx.receiptNo
                                      ? 'border-[#D9DFB2] bg-white text-[#5C6423] hover:bg-[#F3F5E7]'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                                  <span className="whitespace-nowrap">{t.receipt}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveModal({
                                    kind: 'entry',
                                    mode: 'edit',
                                    type: tx.type,
                                    tx,
                                  })
                                }
                                aria-label={t.editEntry}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#D9DFB2] hover:bg-[#F3F5E7] hover:text-[#5C6423]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(tx.id)}
                                aria-label={t.delete}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#F0C9CF] hover:bg-[#FDF2F3] hover:text-[#B42336]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
          </>
        )}
      </main>

      {/* Slide-out Navigation Drawer */}
      <SidebarDrawer
        open={drawerOpen}
        activePage={activePage}
        lang={lang}
        settings={settings}
        authenticated={authenticated}
        onClose={() => setDrawerOpen(false)}
        onNavigate={setActivePage}
        onLockNow={handleLockNow}
      />

      {/* Modals */}
      {authenticated && activeModal?.kind === 'entry' && (
        <EntryModal
          mode={activeModal.mode}
          initialType={activeModal.type}
          initialTx={activeModal.tx}
          defaultMethod={activeModal.defaultMethod}
          defaultDate={defaultEntryDate}
          products={products}
          customers={customers}
          suppliers={suppliers}
          lang={lang}
          onClose={() => setActiveModal(null)}
          onSave={handleSaveEntry}
        />
      )}

      {authenticated && activeModal?.kind === 'statement' && (
        <StatementModal
          tab={activeModal.tab}
          party={activeModal.party}
          transactions={transactions}
          settings={settings}
          lang={lang}
          onSettleBill={handleSettleBill}
          onClose={() => setActiveModal(null)}
        />
      )}

      {authenticated && activeModal?.kind === 'ledger' && (
        <LedgerModal
          method={activeModal.method}
          monthKey={monthKey}
          transactions={transactions}
          settings={settings}
          lang={lang}
          onSwitchMethod={(method) => {
            if (method === 'bank' || method === 'cash') {
              setActiveModal({ kind: 'ledger', method });
            }
          }}
          onQuickAdd={(method) =>
            setActiveModal({
              kind: 'entry',
              mode: 'add',
              type: 'income',
              defaultMethod: method,
            })
          }
          onClose={() => setActiveModal(null)}
        />
      )}

      {authenticated && activeModal?.kind === 'pnl' && (
        <PnlModal
          monthKey={monthKey}
          transactions={transactions}
          settings={settings}
          lang={lang}
          onClose={() => setActiveModal(null)}
        />
      )}

      {authenticated && activeModal?.kind === 'bs' && (
        <BsModal
          monthKey={monthKey}
          transactions={transactions}
          settings={settings}
          lang={lang}
          onClose={() => setActiveModal(null)}
        />
      )}

      {authenticated && activeModal?.kind === 'invoice' && (
        <InvoiceModal
          tx={activeModal.tx}
          settings={settings}
          customers={customers}
          lang={lang}
          onOpenReceipt={(tx) => setActiveModal({ kind: 'receipt', tx })}
          onClose={() => setActiveModal(null)}
        />
      )}

      {authenticated && activeModal?.kind === 'receipt' && (
        <ReceiptModal
          tx={activeModal.tx}
          settings={settings}
          customers={customers}
          lang={lang}
          onOpenInvoice={(tx) => setActiveModal({ kind: 'invoice', tx })}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
