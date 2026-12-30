import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Globe,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  User,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  CustomerRecord,
  CustomerSource,
  CustomerStatus,
  Language,
  Transaction,
} from '../types';
import { normalizePhone } from '../utils/accounting';
import { TEXT } from '../utils/i18n';

interface CustomersPageProps {
  customers: CustomerRecord[];
  transactions: Transaction[];
  monthKey: string;
  lang: Language;
  onAddCustomer: (payload: Omit<CustomerRecord, 'id' | 'createdAt'>) => void;
  onBatchAddCustomers: (payloads: Omit<CustomerRecord, 'id' | 'createdAt'>[]) => void;
  onUpdateCustomer: (
    id: string,
    patch: Partial<Omit<CustomerRecord, 'id' | 'createdAt'>>
  ) => void;
  onDeleteCustomer: (id: string) => void;
  onOpenCustomerStatement: (companyName: string) => void;
}

interface ParsedBulkCustomer {
  companyName: string;
  area: string;
  phone: string;
  address: string;
}

function extractAreaFromAddress(address: string): string {
  const clean = address.trim();
  if (!clean) return 'KL';
  // Prefer specific town after Malaysian 5-digit postcode if it isn't just generic state/KL
  const postMatch = clean.match(/\b\d{5}\s+([^,]+)/);
  if (postMatch && postMatch[1]) {
    const city = postMatch[1].trim();
    if (city.toLowerCase() !== 'kuala lumpur') {
      return city;
    }
  }
  // Otherwise grab the township/Taman segment immediately before the postcode
  const beforePost = clean.match(/,\s*([^,]+),\s*\d{5}\b/);
  if (beforePost && beforePost[1]) {
    return beforePost[1].trim();
  }
  if (postMatch && postMatch[1]) {
    return postMatch[1].trim();
  }
  const parts = clean.split(',').map((s) => s.trim()).filter(Boolean);
  return parts[Math.max(0, parts.length - 2)] || parts[0] || 'KL';
}

function parseBulkCustomerText(
  rawText: string,
  overrideArea: string
): ParsedBulkCustomer[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const results: ParsedBulkCustomer[] = [];
  let current: ParsedBulkCustomer | null = null;

  const flush = () => {
    if (current && current.companyName.trim()) {
      const resolvedArea =
        overrideArea.trim() || extractAreaFromAddress(current.address);
      results.push({
        companyName: current.companyName.trim(),
        area: resolvedArea,
        phone: normalizePhone(current.phone),
        address: current.address.trim(),
      });
    }
    current = null;
  };

  for (const line of lines) {
    const addrMatch = line.match(/^(?:Address|Addr|地址)\s*[:：]\s*(.*)$/i);
    if (addrMatch) {
      if (current) {
        current.address = addrMatch[1].trim();
      }
      continue;
    }

    const phoneMatch = line.match(
      /^(?:Phone|Tel|Mobile|HP|电话|手机|联络电话)\s*[:：]\s*(.*)$/i
    );
    if (phoneMatch) {
      if (current) {
        current.phone = normalizePhone(phoneMatch[1]);
      }
      continue;
    }

    // Numbered customer heading like "1. KoriLab Cafe" or "12、..."
    const numberedMatch = line.match(/^\d+\s*[.、)\]]\s*(.+)$/);
    if (numberedMatch) {
      flush();
      current = {
        companyName: numberedMatch[1].trim(),
        area: '',
        phone: '',
        address: '',
      };
      continue;
    }

    // Unnumbered name line: start a new record if none active or previous already has phone/address
    if (!current || current.phone || current.address) {
      flush();
      current = {
        companyName: line,
        area: '',
        phone: '',
        address: '',
      };
    } else if (!current.address) {
      current.address = line;
    }
  }

  flush();
  return results;
}

export function CustomersPage({
  customers,
  transactions,
  monthKey,
  lang,
  onAddCustomer,
  onBatchAddCustomers,
  onUpdateCustomer,
  onDeleteCustomer,
  onOpenCustomerStatement,
}: CustomersPageProps) {
  const t = TEXT[lang];

  const [searchQuery, setSearchQuery] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const [sortBy, setSortBy] = useState<
    'in_progress_first' | 'closed_first' | 'unsold_first' | 'invalid_first'
  >('in_progress_first');
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | CustomerStatus>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [noDebtModalName, setNoDebtModalName] = useState<string | null>(null);
  const [copiedCustomerId, setCopiedCustomerId] = useState<string | null>(null);

  useEffect(() => {
    if (!sortOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(e.target as Node)
      ) {
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [sortOpen]);

  const sortOptions: {
    id: 'in_progress_first' | 'closed_first' | 'unsold_first' | 'invalid_first';
    label: string;
  }[] = [
    {
      id: 'in_progress_first',
      label: lang === 'zh' ? '从销售中开始 (默认)' : 'In Progress First (Default)',
    },
    {
      id: 'closed_first',
      label: lang === 'zh' ? '从已成交开始' : 'Closed First',
    },
    {
      id: 'unsold_first',
      label: lang === 'zh' ? '从未销售开始' : 'Unsold First',
    },
    {
      id: 'invalid_first',
      label: lang === 'zh' ? '从无效客户开始' : 'Invalid First',
    },
  ];

  // Bulk Upload modal state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkDefaultArea, setBulkDefaultArea] = useState('');

  // Add / Edit modal state
  const [modalMode, setModalMode] = useState<
    null | { kind: 'add' } | { kind: 'edit'; customer: CustomerRecord }
  >(null);
  const [companyName, setCompanyName] = useState('');
  const [area, setArea] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [formSource, setFormSource] = useState<CustomerSource | ''>('');
  const [formStatus, setFormStatus] = useState<CustomerStatus>('unsold');
  const [formError, setFormError] = useState('');

  // Dynamic area categories from existing customers
  const areas = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      const trimmed = c.area.trim();
      if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  // KPI calculations
  const totalLeads = customers.length;
  const closedThisMonth = useMemo(
    () =>
      customers.filter(
        (c) => c.status === 'closed' && c.closedDate?.startsWith(monthKey)
      ).length,
    [customers, monthKey]
  );
  const totalClosedCustomers = useMemo(
    () => customers.filter((c) => c.status === 'closed').length,
    [customers]
  );

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) + (areaFilter !== 'all' ? 1 : 0);

  const sourceOptions: {
    id: CustomerSource;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'fb_ads', label: t.sourceFbAds, icon: Megaphone },
    { id: 'broadcast_list', label: t.sourceBroadcast, icon: Send },
    { id: 'google_traffic', label: t.sourceGoogle, icon: Globe },
    { id: 'referral', label: t.sourceReferral, icon: Users },
  ];

  const getSourceMeta = (src?: CustomerSource) =>
    sourceOptions.find((opt) => opt.id === src) ?? null;

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (areaFilter !== 'all' && c.area.trim() !== areaFilter) return false;
        if (q) {
          const sourceLabel = c.source
            ? sourceOptions.find((opt) => opt.id === c.source)?.label ?? ''
            : '';
          const hay = [
            c.companyName,
            c.area,
            c.contact ?? '',
            c.phone ?? '',
            sourceLabel,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rankMap: Record<CustomerStatus, number> =
          sortBy === 'closed_first'
            ? { closed: 0, in_progress: 1, unsold: 2, invalid: 3 }
            : sortBy === 'in_progress_first'
            ? { in_progress: 0, closed: 1, unsold: 2, invalid: 3 }
            : sortBy === 'invalid_first'
            ? { invalid: 0, in_progress: 1, closed: 2, unsold: 3 }
            : { unsold: 0, in_progress: 1, closed: 2, invalid: 3 };
        const diff = rankMap[a.status] - rankMap[b.status];
        if (diff !== 0) return diff;
        return b.createdAt - a.createdAt;
      });
  }, [customers, statusFilter, areaFilter, searchQuery, sortBy, lang]);

  const getClosedDateForCurrentMonth = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today.startsWith(monthKey)) return today;
    return `${monthKey}-21`;
  };

  const handleStatusChange = (customer: CustomerRecord, next: CustomerStatus) => {
    if (customer.status === next) return;
    onUpdateCustomer(customer.id, {
      status: next,
      closedDate: next === 'closed' ? getClosedDateForCurrentMonth() : undefined,
    });
  };

  const openAddModal = () => {
    setCompanyName('');
    setArea('');
    setContact('');
    setPhone('');
    setFormSource('');
    setFormStatus('unsold');
    setFormError('');
    setModalMode({ kind: 'add' });
  };

  const openEditModal = (customer: CustomerRecord) => {
    setCompanyName(customer.companyName);
    setArea(customer.area);
    setContact(customer.contact ?? '');
    setPhone(normalizePhone(customer.phone));
    setFormSource(customer.source ?? '');
    setFormStatus(customer.status);
    setFormError('');
    setModalMode({ kind: 'edit', customer });
  };

  const handleCopyPhone = async (customerId: string, rawPhone: string) => {
    const clean = normalizePhone(rawPhone);
    if (!clean) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
      } else {
        throw new Error('fallback');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = clean;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedCustomerId(customerId);
    setTimeout(() => {
      setCopiedCustomerId((prev) => (prev === customerId ? null : prev));
    }, 1600);
  };

  const existingNamesSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of customers) {
      s.add(c.companyName.trim().toLowerCase());
    }
    return s;
  }, [customers]);

  const parsedBulkList = useMemo(
    () => parseBulkCustomerText(bulkText, bulkDefaultArea),
    [bulkText, bulkDefaultArea]
  );

  const handleConfirmBulkImport = () => {
    if (parsedBulkList.length === 0) return;
    onBatchAddCustomers(
      parsedBulkList.map((item) => ({
        companyName: item.companyName,
        area: item.area,
        phone: item.phone || undefined,
        note: item.address || undefined,
        status: 'unsold' as CustomerStatus,
      }))
    );
    setBulkText('');
    setBulkDefaultArea('');
    setBulkOpen(false);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setFormError(
        lang === 'zh' ? '请输入客户公司名字' : 'Please enter company name'
      );
      return;
    }
    if (!area.trim()) {
      setFormError(lang === 'zh' ? '请输入店面地区' : 'Please enter store area');
      return;
    }
    const cleanPhone = normalizePhone(phone);

    if (modalMode?.kind === 'edit') {
      const prev = modalMode.customer;
      onUpdateCustomer(prev.id, {
        companyName: companyName.trim(),
        area: area.trim(),
        contact: contact.trim() || undefined,
        phone: cleanPhone || undefined,
        source: formSource || undefined,
        status: formStatus,
        closedDate:
          formStatus === 'closed'
            ? prev.closedDate ?? getClosedDateForCurrentMonth()
            : undefined,
      });
    } else {
      onAddCustomer({
        companyName: companyName.trim(),
        area: area.trim(),
        contact: contact.trim() || undefined,
        phone: cleanPhone || undefined,
        source: formSource || undefined,
        status: formStatus,
        closedDate:
          formStatus === 'closed' ? getClosedDateForCurrentMonth() : undefined,
      });
    }
    setModalMode(null);
  };

  const statusOptions: { id: CustomerStatus; label: string }[] = [
    { id: 'unsold', label: t.statusUnsold },
    { id: 'in_progress', label: t.statusInProgress },
    { id: 'closed', label: t.statusClosed },
    { id: 'invalid', label: t.statusInvalid },
  ];

  return (
    <div className="space-y-3.5 pb-24">
      {/* Row 1: Two 50% width KPI columns — 总名单 & 今月成交 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{t.totalLeads}</span>
          </div>
          <div className="tabular-nums mt-1.5 flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {totalLeads}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {lang === 'zh' ? '间店' : 'shops'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8F9A3C]" />
            <span>{t.closedThisMonth}</span>
          </div>
          <div className="tabular-nums mt-1.5 flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-2xl font-bold text-[#8F9A3C] sm:text-3xl">
              {closedThisMonth}
            </span>
            <span className="text-xs font-medium text-[#8F9A3C]/80">
              {lang === 'zh' ? '间店' : 'shops'}
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Compact full-width (100%) KPI column — 手上总客户 */}
      <div className="flex items-center justify-between rounded-2xl border border-[#D9DFB2] bg-[#F3F5E7] px-4 py-2.5">
        <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#5C6423] sm:text-[13px]">
          <User className="h-3.5 w-3.5 shrink-0 text-[#5C6423]" />
          <span>{t.totalClosedCustomers}</span>
        </div>
        <div className="tabular-nums flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-lg font-bold text-[#5C6423] sm:text-xl">
            {totalClosedCustomers}
          </span>
          <span className="text-xs font-medium text-[#5C6423]/80">
            {lang === 'zh' ? '间店' : 'shops'}
          </span>
        </div>
      </div>

      {/* Search Bar + Filter Icon — 100% width */}
      <div className="space-y-2.5">
        <div className="flex w-full items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-[#8F9A3C]">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.customerSearchPlaceholder}
              className="min-h-[44px] w-full min-w-0 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sort Icon + Dropdown Menu (left of Filter) */}
          <div ref={sortMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setSortOpen((o) => !o)}
              aria-label={lang === 'zh' ? '排序' : 'Sort'}
              className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-colors ${
                sortOpen || sortBy !== 'in_progress_first'
                  ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowUpDown className="h-4 w-4 shrink-0" />
            </button>

            {sortOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-lg">
                {sortOptions.map((opt) => {
                  const active = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#F3F5E7] text-[#5C6423]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="whitespace-nowrap">{opt.label}</span>
                      {active && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#8F9A3C]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            aria-label={t.filterLabel}
            className={`relative flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-colors ${
              filterOpen || activeFilterCount > 0
                ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#8F9A3C] text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Collapsible Filter Panel — Status & Area */}
        {filterOpen && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="whitespace-nowrap text-xs font-semibold text-slate-700">
                  {t.statusFilterLabel}
                </span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setAreaFilter('all');
                    }}
                    className="whitespace-nowrap text-xs font-medium text-[#8F9A3C] hover:underline"
                  >
                    {t.clearFilters}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`min-h-[36px] whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    statusFilter === 'all'
                      ? 'border-[#8F9A3C] bg-[#8F9A3C] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t.all}
                </button>
                {statusOptions.map((opt) => {
                  const active = statusFilter === opt.id;
                  const activeClass =
                    opt.id === 'invalid'
                      ? 'border-[#B42336] bg-[#B42336] text-white'
                      : 'border-[#8F9A3C] bg-[#8F9A3C] text-white';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`inline-flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? activeClass
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {opt.id === 'invalid' && (
                        <UserX className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 whitespace-nowrap text-xs font-semibold text-slate-700">
                {t.areaFilterLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setAreaFilter('all')}
                  className={`min-h-[34px] whitespace-nowrap rounded-xl border px-3 text-[11px] font-semibold transition-colors sm:text-xs ${
                    areaFilter === 'all'
                      ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t.allAreas}
                </button>
                {areas.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAreaFilter(a)}
                    className={`min-h-[34px] whitespace-nowrap rounded-xl border px-3 text-[11px] font-semibold transition-colors sm:text-xs ${
                      areaFilter === a
                        ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Customer Profile List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {filteredCustomers.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="whitespace-nowrap text-[13px] font-medium text-slate-500">
              {customers.length > 0 ? t.emptyCustomersFiltered : t.emptyCustomers}
            </p>
            {customers.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
              >
                <Plus className="h-4 w-4" />
                <span>{t.addCustomer}</span>
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredCustomers.map((customer) => {
              const isConfirmingDelete = pendingDeleteId === customer.id;
              return (
                <li
                  key={customer.id}
                  className="px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:px-5"
                >
                  {/* Top Row: Company Name + Area + Edit/Delete */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-[14px] font-semibold leading-snug text-slate-900 sm:text-[15px]">
                        {customer.companyName}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 sm:text-xs">
                        <span className="flex items-center gap-1 whitespace-nowrap font-medium text-slate-600">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8F9A3C]" />
                          <span>{customer.area}</span>
                        </span>
                        {customer.contact && (
                          <span className="whitespace-nowrap">
                            · {customer.contact}
                          </span>
                        )}
                        {customer.phone && (() => {
                          const cleanPhone = normalizePhone(customer.phone);
                          const isCopied = copiedCustomerId === customer.id;
                          return (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums whitespace-nowrap font-medium text-slate-600">
                                {cleanPhone}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyPhone(customer.id, cleanPhone)}
                                aria-label={t.copyPhone}
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  isCopied
                                    ? 'border-[#C8DFCA] bg-[#EEF6EF] text-[#2E6F36]'
                                    : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-[#D9DFB2] hover:bg-[#F3F5E7] hover:text-[#5C6423]'
                                }`}
                              >
                                {isCopied ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </span>
                          );
                        })()}
                        {(() => {
                          const srcMeta = getSourceMeta(customer.source);
                          if (!srcMeta) return null;
                          const SrcIcon = srcMeta.icon;
                          return (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-[#5C6423]">
                              <span aria-hidden="true" className="text-slate-400">·</span>
                              <SrcIcon className="h-3 w-3 shrink-0" />
                              <span>{srcMeta.label}</span>
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="min-h-[30px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCustomer(customer.id);
                              setPendingDeleteId(null);
                            }}
                            className="min-h-[30px] whitespace-nowrap rounded-lg bg-[#B42336] px-2 text-[11px] font-semibold text-white hover:bg-[#991D2D]"
                          >
                            {t.delete}
                          </button>
                        </>
                      ) : (
                        <>
                          {customer.status === 'closed' && (
                            <button
                              type="button"
                              onClick={() => {
                                const hasUnpaid = transactions.some(
                                  (tx) =>
                                    tx.paymentMethod === 'credit' &&
                                    tx.type === 'income' &&
                                    tx.party === customer.companyName
                                );
                                if (hasUnpaid) {
                                  onOpenCustomerStatement(customer.companyName);
                                } else {
                                  setNoDebtModalName(customer.companyName);
                                }
                              }}
                              aria-label={t.viewStatement}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5D39E] bg-[#FFFBF0] text-[#9B6A12] transition-colors hover:bg-[#FEECC8]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(customer)}
                            aria-label={t.editCustomer}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#D9DFB2] hover:bg-[#F3F5E7] hover:text-[#5C6423]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(customer.id)}
                            aria-label={t.delete}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#F0C9CF] hover:bg-[#FDF2F3] hover:text-[#B42336]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Status Buttons Row: 未销售 | 销售中 | 已成交 | 无效客户 (single row) */}
                  <div
                    className={`mt-3 grid gap-1.5 sm:grid-cols-4 sm:gap-2 ${
                      lang === 'zh'
                        ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.32fr)]'
                        : 'grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)_minmax(0,0.9fr)_minmax(0,1.05fr)]'
                    }`}
                  >
                    {statusOptions.map((opt) => {
                      const active = customer.status === opt.id;
                      let btnClass =
                        'border-slate-200 bg-white text-slate-500 hover:bg-slate-50';
                      if (active && opt.id === 'unsold') {
                        btnClass =
                          'border-slate-400 bg-slate-700 text-white';
                      } else if (active && opt.id === 'in_progress') {
                        btnClass =
                          'border-[#E5B85B] bg-[#FFF7E6] text-[#9B6A12]';
                      } else if (active && opt.id === 'closed') {
                        btnClass =
                          'border-[#8F9A3C] bg-[#8F9A3C] text-white';
                      } else if (active && opt.id === 'invalid') {
                        btnClass =
                          'border-[#B42336] bg-[#B42336] text-white';
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleStatusChange(customer, opt.id)}
                          className={`inline-flex min-h-[38px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[12px] font-semibold tracking-tight transition-colors sm:gap-1.5 sm:px-2.5 sm:tracking-normal ${btnClass}`}
                        >
                          {opt.id === 'invalid' && (
                            <UserX className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                          )}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Add / Edit Customer Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="whitespace-nowrap text-[15px] font-semibold text-slate-900">
                {modalMode.kind === 'edit' ? t.editCustomer : t.addCustomer}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label={t.close}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.companyNameField}
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    setFormError('');
                  }}
                  placeholder={t.companyNamePlaceholder}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.storeAreaField}
                </label>
                <input
                  type="text"
                  value={area}
                  list="customer-area-suggestions"
                  onChange={(e) => {
                    setArea(e.target.value);
                    setFormError('');
                  }}
                  placeholder={t.storeAreaPlaceholder}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
                <datalist id="customer-area-suggestions">
                  {areas.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                    {t.contactField}
                  </label>
                  <input
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                    {t.phoneField}
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/[-\s]+/g, ''))
                    }
                    placeholder="0123456789"
                    className="tabular-nums h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-300 focus:border-[#8F9A3C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.customerSourceField}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {sourceOptions.map((opt) => {
                    const active = formSource === opt.id;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setFormSource((prev) => (prev === opt.id ? '' : opt.id))
                        }
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.statusFilterLabel}
                </label>
                <div
                  className={`grid gap-1.5 sm:grid-cols-4 sm:gap-2 ${
                    lang === 'zh'
                      ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.32fr)]'
                      : 'grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)_minmax(0,0.9fr)_minmax(0,1.05fr)]'
                  }`}
                >
                  {statusOptions.map((opt) => {
                    const active = formStatus === opt.id;
                    let btnClass =
                      'border-slate-200 bg-white text-slate-500 hover:bg-slate-50';
                    if (active && opt.id === 'unsold') {
                      btnClass = 'border-slate-400 bg-slate-700 text-white';
                    } else if (active && opt.id === 'in_progress') {
                      btnClass =
                        'border-[#E5B85B] bg-[#FFF7E6] text-[#9B6A12]';
                    } else if (active && opt.id === 'closed') {
                      btnClass = 'border-[#8F9A3C] bg-[#8F9A3C] text-white';
                    } else if (active && opt.id === 'invalid') {
                      btnClass = 'border-[#B42336] bg-[#B42336] text-white';
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormStatus(opt.id)}
                        className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[12px] font-semibold tracking-tight transition-colors sm:gap-1.5 sm:px-2 sm:tracking-normal ${btnClass}`}
                      >
                        {opt.id === 'invalid' && (
                          <UserX className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <p className="whitespace-nowrap text-xs font-medium text-[#B42336]">
                  {formError}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <div>
                {modalMode.kind === 'add' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode(null);
                      setBulkOpen(true);
                    }}
                    className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-3.5 text-xs font-semibold text-[#5C6423] transition-colors hover:bg-[#E7EBCF] sm:text-sm"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.bulkUpload}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="h-10 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="h-10 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white hover:bg-[#7A8430]"
                >
                  {t.save}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Upload Customers Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="whitespace-nowrap text-[15px] font-semibold text-slate-900">
                {t.bulkUploadTitle}
              </h3>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                aria-label={t.close}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <p className="text-xs leading-relaxed text-slate-500">
                {t.bulkUploadHint}
              </p>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.bulkDefaultAreaLabel}
                </label>
                <input
                  type="text"
                  value={bulkDefaultArea}
                  onChange={(e) => setBulkDefaultArea(e.target.value)}
                  placeholder={t.bulkDefaultAreaPlaceholder}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              <textarea
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                rows={7}
                placeholder={`1. KoriLab Cafe\nAddress: 24-1, Jalan Manis 3, Taman Bukit Segar, 56100 Cheras, Kuala Lumpur\nPhone: 016-650 5363`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:bg-white focus:outline-none"
              />

              {/* Parsed Live Preview */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700">
                  <span>
                    {lang === 'zh'
                      ? `预览结果（${parsedBulkList.length} 间店）`
                      : `Preview (${parsedBulkList.length} shops)`}
                  </span>
                </div>
                {parsedBulkList.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-slate-400">
                    {t.bulkPreviewEmpty}
                  </div>
                ) : (
                  <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto">
                    {parsedBulkList.map((item, idx) => {
                      const isDup = existingNamesSet.has(
                        item.companyName.toLowerCase()
                      );
                      return (
                        <li
                          key={`${item.companyName}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <span>
                                {idx + 1}. {item.companyName}
                              </span>
                              {isDup && (
                                <span className="shrink-0 rounded bg-[#FFF7E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#9B6A12]">
                                  {t.bulkDuplicateTag}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {item.area}
                            </div>
                          </div>
                          {item.phone && (
                            <span className="tabular-nums shrink-0 whitespace-nowrap font-semibold text-[#5C6423]">
                              {item.phone}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="h-10 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={parsedBulkList.length === 0}
                onClick={handleConfirmBulkImport}
                className="h-10 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430] disabled:opacity-50"
              >
                {t.bulkImportConfirm} ({parsedBulkList.length})
              </button>
            </div>
          </div>
        </div>
      )}
      {/* No Outstanding Debt Popup */}
      {noDebtModalName && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setNoDebtModalName(null)}
        >
          <div
            className="w-full max-w-xs overflow-hidden rounded-2xl bg-white p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F5E7] text-[#8F9A3C]">
              <FileText className="h-6 w-6" />
            </div>
            <h3 className="mt-3 whitespace-nowrap text-base font-bold text-slate-900">
              {t.noDebtPopupTitle}
            </h3>
            <p className="mt-1 whitespace-nowrap text-xs font-medium text-slate-500">
              {noDebtModalName}
            </p>
            <button
              type="button"
              onClick={() => setNoDebtModalName(null)}
              className="mt-5 min-h-[42px] w-full whitespace-nowrap rounded-xl bg-[#8F9A3C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
            >
              {t.okLabel}
            </button>
          </div>
        </div>
      )}

      {/* Floating Sticky Add Customer Circular + Button (Bottom-Right) */}
      <button
        type="button"
        onClick={openAddModal}
        aria-label={t.addCustomer}
        className="fixed bottom-6 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#8F9A3C] text-white shadow-lg transition-colors hover:bg-[#7A8430] active:scale-95"
      >
        <Plus className="h-6 w-6 stroke-[2.5]" />
      </button>
    </div>
  );
}
