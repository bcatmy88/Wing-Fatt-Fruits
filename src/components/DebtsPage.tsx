import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { Language, Transaction } from '../types';
import { round2 } from '../utils/accounting';
import { formatMonthLabel, formatRM, TEXT } from '../utils/i18n';

interface DebtsPageProps {
  transactions: Transaction[];
  activeTab: 'receivable' | 'payable';
  lang: Language;
  onChangeTab: (tab: 'receivable' | 'payable') => void;
  onOpenStatement: (tab: 'receivable' | 'payable', party: string) => void;
}

type DebtSortOption = 'amount_desc' | 'amount_asc' | 'oldest' | 'newest';

interface PartyDebtGroup {
  party: string;
  total: number;
  count: number;
  latestDate: string;
}

export function DebtsPage({
  transactions,
  activeTab,
  lang,
  onChangeTab,
  onOpenStatement,
}: DebtsPageProps) {
  const t = TEXT[lang];
  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [sortBy, setSortBy] = useState<DebtSortOption>('amount_desc');
  const [sortOpen, setSortOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sortOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(event.target as Node)
      ) {
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [sortOpen]);

  const { receivableTotal, payableTotal } = useMemo(() => {
    let rec = 0;
    let pay = 0;
    for (const tx of transactions) {
      if (tx.paymentMethod !== 'credit') continue;
      if (tx.type === 'income') rec += tx.amount;
      else pay += tx.amount;
    }
    return { receivableTotal: round2(rec), payableTotal: round2(pay) };
  }, [transactions]);

  const groupedParties = useMemo<PartyDebtGroup[]>(() => {
    const targetType = activeTab === 'receivable' ? 'income' : 'expense';
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, PartyDebtGroup>();

    for (const tx of transactions) {
      if (tx.paymentMethod !== 'credit') continue;
      if (tx.type !== targetType) continue;
      if (monthFilter && !tx.date.startsWith(monthFilter)) continue;
      if (q && !tx.party.toLowerCase().includes(q)) continue;

      const prev = map.get(tx.party);
      if (prev) {
        prev.total = round2(prev.total + tx.amount);
        prev.count += 1;
        if (tx.date > prev.latestDate) prev.latestDate = tx.date;
      } else {
        map.set(tx.party, {
          party: tx.party,
          total: round2(tx.amount),
          count: 1,
          latestDate: tx.date,
        });
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (sortBy === 'amount_asc') {
        return a.total - b.total;
      }
      if (sortBy === 'oldest') {
        if (a.latestDate !== b.latestDate) {
          return a.latestDate.localeCompare(b.latestDate);
        }
        return b.total - a.total;
      }
      if (sortBy === 'newest') {
        if (a.latestDate !== b.latestDate) {
          return b.latestDate.localeCompare(a.latestDate);
        }
        return b.total - a.total;
      }
      return b.total - a.total;
    });
    return list;
  }, [transactions, activeTab, searchQuery, monthFilter, sortBy]);

  const sortOptions: { id: DebtSortOption; label: string }[] = [
    { id: 'amount_desc', label: t.sortAmountDesc },
    { id: 'amount_asc', label: t.sortAmountAsc },
    { id: 'oldest', label: t.sortOldest },
    { id: 'newest', label: t.sortNewest },
  ];

  const isReceivable = activeTab === 'receivable';

  return (
    <div className="space-y-4">
      {/* Top Row: 未收账 | 欠款 with left icons */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <ArrowDownLeft className="h-4 w-4 shrink-0 text-[#9B6A12]" />
            <span>{t.receivableLabel}</span>
          </div>
          <div className="tabular-nums mt-1.5 whitespace-nowrap text-[17px] font-bold text-[#9B6A12] sm:text-2xl">
            {formatRM(receivableTotal)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <ArrowUpRight className="h-4 w-4 shrink-0 text-[#B42336]" />
            <span>{t.payableLabel}</span>
          </div>
          <div className="tabular-nums mt-1.5 whitespace-nowrap text-[17px] font-bold text-[#B42336] sm:text-2xl">
            {formatRM(payableTotal)}
          </div>
        </div>
      </div>

      {/* Tabs: 未收款 | 欠款 */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1">
        <button
          type="button"
          onClick={() => onChangeTab('receivable')}
          className={`min-h-[38px] whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors sm:text-sm ${
            isReceivable
              ? 'bg-[#8F9A3C] text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t.uncollectedTab}
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('payable')}
          className={`min-h-[38px] whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors sm:text-sm ${
            !isReceivable
              ? 'bg-[#B42336] text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t.payableLabel}
        </button>
      </div>

      {/* Search Bar + Sort Icon + Month Filter Icon */}
      <div className="flex w-full items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-[#8F9A3C]">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.debtSearchPlaceholder}
            className="min-h-[42px] w-full min-w-0 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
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
        </div>

        {/* Sort Icon + Dropdown Menu */}
        <div ref={sortMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setSortOpen((o) => !o)}
            aria-label={lang === 'zh' ? '排序' : 'Sort'}
            className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border transition-colors ${
              sortOpen || sortBy !== 'amount_desc'
                ? 'border-[#D9DFB2] bg-[#F3F5E7] text-[#5C6423]'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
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
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#8F9A3C]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Month Calendar Filter Icon */}
        <div className="relative shrink-0">
          {monthFilter ? (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              aria-label="Clear month filter"
              className="flex h-[42px] shrink-0 items-center gap-1 whitespace-nowrap rounded-2xl border border-[#D9DFB2] bg-[#F3F5E7] px-2.5 text-[11px] font-medium text-[#5C6423]"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums whitespace-nowrap">
                {formatMonthLabel(monthFilter, lang)}
              </span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          ) : (
            <div className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800">
              <Calendar className="h-4 w-4 shrink-0" />
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                aria-label="Filter by month"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
          )}
        </div>
      </div>

      {/* Grouped Party Debt List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {groupedParties.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="whitespace-nowrap text-[13px] font-medium text-slate-500">
              {isReceivable ? t.emptyReceivables : t.emptyPayables}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {groupedParties.map((group) => (
              <li key={group.party}>
                <button
                  type="button"
                  onClick={() => onOpenStatement(activeTab, group.party)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-nowrap text-[14px] font-semibold text-slate-900 sm:text-[15px]">
                      {group.party}
                    </div>
                    <div className="tabular-nums mt-0.5 whitespace-nowrap text-xs text-slate-500">
                      {group.count} {t.billsUnit}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`tabular-nums whitespace-nowrap text-base font-bold sm:text-lg ${
                        isReceivable ? 'text-[#9B6A12]' : 'text-[#B42336]'
                      }`}
                    >
                      {formatRM(group.total)}
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
