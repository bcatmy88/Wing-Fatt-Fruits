import { Banknote, Building2, Plus, X } from 'lucide-react';
import { getCategoryById } from '../data/categories';
import { Language, PaymentMethod, StoreSettings, Transaction } from '../types';
import { buildMonthlyLedger } from '../utils/accounting';
import {
  ACCOUNT_CLASS_LABELS,
  formatDisplayDate,
  formatMonthLabel,
  formatRM,
  TEXT,
} from '../utils/i18n';

interface LedgerModalProps {
  method: PaymentMethod;
  monthKey: string;
  transactions: Transaction[];
  settings: StoreSettings;
  lang: Language;
  onSwitchMethod: (method: PaymentMethod) => void;
  onQuickAdd: (method: PaymentMethod) => void;
  onClose: () => void;
}

export function LedgerModal({
  method,
  monthKey,
  transactions,
  settings,
  lang,
  onSwitchMethod,
  onQuickAdd,
  onClose,
}: LedgerModalProps) {
  const t = TEXT[lang];
  const { entries, openingBalance, closingBalance } = buildMonthlyLedger(
    transactions,
    settings,
    method,
    monthKey
  );

  const isBank = method === 'bank';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      {/* Header matching screenshots 4 & 5 in crisp light theme */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isBank
                ? 'bg-[#EDF5FA] text-[#1B5E8A]'
                : 'bg-[#EDF7F4] text-[#1F6F5C]'
            }`}
          >
            {isBank ? (
              <Building2 className="h-5 w-5" />
            ) : (
              <Banknote className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="whitespace-nowrap text-[14px] font-semibold text-slate-900 sm:text-base">
              {isBank ? t.bankLedger : t.cashLedger}
            </h2>
            <p className="tabular-nums whitespace-nowrap text-[11px] text-slate-500 sm:text-xs">
              {formatMonthLabel(monthKey, lang)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => onSwitchMethod('bank')}
              className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                isBank
                  ? 'bg-[#1B5E8A] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.bank}
            </button>
            <button
              type="button"
              onClick={() => onSwitchMethod('cash')}
              className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                !isBank
                  ? 'bg-[#1F6F5C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.cash}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Running Balance Rows */}
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-4xl">
          {openingBalance !== 0 && (
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-6">
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-600 sm:text-xs">
                {lang === 'zh' ? '上月结转余额' : 'Brought Forward Balance'}
              </span>
              <span
                className={`tabular-nums shrink-0 whitespace-nowrap text-sm font-semibold ${
                  openingBalance < 0 ? 'text-[#B42336]' : 'text-slate-800'
                }`}
              >
                {formatRM(openingBalance)}
              </span>
            </div>
          )}

          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <p className="whitespace-nowrap text-sm font-medium text-slate-500">
                {t.emptyTransactions}
              </p>
              <button
                type="button"
                onClick={() => onQuickAdd(method)}
                className="mt-4 flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
              >
                <Plus className="h-4 w-4" />
                <span>{t.addEntryNow}</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const cat = getCategoryById(entry.categoryId);
                const clsLabel = cat
                  ? ACCOUNT_CLASS_LABELS[cat.accountClass][lang]
                  : '';
                const showSpecialClass =
                  cat &&
                  (cat.accountClass === 'equity' ||
                    cat.accountClass === 'asset' ||
                    cat.accountClass === 'liability');
                const titleText =
                  entry.subLabel && entry.subLabel.trim()
                    ? entry.subLabel
                    : lang === 'zh'
                    ? cat?.labelZh ?? entry.categoryId
                    : cat?.labelEn ?? entry.categoryId;

                const isIn = entry.type === 'income';
                return (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6 ${
                      isIn ? 'bg-[#F3F9F4]' : 'bg-[#FDF4F5]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="whitespace-nowrap text-[13px] font-semibold text-slate-900 sm:text-sm">
                          {titleText}
                        </span>
                        {showSpecialClass && clsLabel && (
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-slate-500 sm:text-xs">
                            · {clsLabel}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 overflow-x-auto text-[11px] text-slate-500 no-scrollbar sm:text-xs">
                        <span className="tabular-nums shrink-0 whitespace-nowrap">
                          {formatDisplayDate(entry.date)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {entry.party}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`tabular-nums whitespace-nowrap text-sm font-bold ${
                          isIn ? 'text-[#2E6F36]' : 'text-[#B42336]'
                        }`}
                      >
                        {formatRM(entry.signedAmount, { signed: true })}
                      </div>
                      <div className="tabular-nums mt-0.5 flex items-center justify-end gap-1.5 whitespace-nowrap text-xs">
                        <span className="text-slate-400">{t.balanceLabel}</span>
                        <span
                          className={`font-semibold ${
                            entry.runningBalance < 0
                              ? 'text-[#B42336]'
                              : isBank
                              ? 'text-[#1B5E8A]'
                              : 'text-[#1F6F5C]'
                          }`}
                        >
                          {formatRM(entry.runningBalance)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Fixed Closing Balance Bar */}
      <footer className="border-t border-slate-200 bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
            <span className="whitespace-nowrap font-medium">
              {t.closingBalance}
            </span>
            <span className="tabular-nums whitespace-nowrap text-xs text-slate-400">
              ({entries.length} {t.entriesUnit})
            </span>
          </div>
          <span
            className={`tabular-nums shrink-0 whitespace-nowrap text-lg font-bold ${
              closingBalance < 0
                ? 'text-[#B42336]'
                : isBank
                ? 'text-[#1B5E8A]'
                : 'text-[#1F6F5C]'
            }`}
          >
            {formatRM(closingBalance)}
          </span>
        </div>
      </footer>
    </div>
  );
}
