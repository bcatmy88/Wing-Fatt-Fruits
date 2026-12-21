import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CustomerRecord,
  Language,
  ProductRecord,
  StoreSettings,
  Transaction,
} from '../types';
import {
  exportBackupJson,
  exportCustomersCsv,
  exportTransactionsCsv,
  parseBackupJson,
} from '../utils/accounting';
import { TEXT } from '../utils/i18n';

interface BackupPageProps {
  lang: Language;
  monthKey: string;
  transactions: Transaction[];
  settings: StoreSettings;
  customers: CustomerRecord[];
  products: ProductRecord[];
  onRestoreBackup: (
    transactions: Transaction[],
    settings: StoreSettings,
    customers?: CustomerRecord[],
    products?: ProductRecord[]
  ) => void;
  onResetSample: () => void;
  onClearAll: () => void;
}

export function BackupPage({
  lang,
  monthKey,
  transactions,
  settings,
  customers,
  products,
  onRestoreBackup,
  onResetSample,
  onClearAll,
}: BackupPageProps) {
  const t = TEXT[lang];
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'clear' | null>(null);

  const bankCount = transactions.filter((tx) => tx.paymentMethod === 'bank').length;
  const cashCount = transactions.filter((tx) => tx.paymentMethod === 'cash').length;
  const closedCustomers = customers.filter((c) => c.status === 'closed').length;
  const progressCustomers = customers.filter((c) => c.status === 'in_progress').length;
  const unsoldCustomers = customers.filter((c) => c.status === 'unsold').length;

  const handleDownloadBackup = () => {
    exportBackupJson(transactions, settings, customers, products);
    setNotice({
      type: 'ok',
      text:
        lang === 'zh'
          ? `${t.backupSuccess}（账目 ${transactions.length} · 客户 ${customers.length} · 产品 ${products.length}）`
          : `${t.backupSuccess} (${transactions.length} entries, ${customers.length} customers, ${products.length} products)`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed) {
        setNotice({ type: 'err', text: t.restoreInvalid });
      } else {
        onRestoreBackup(
          parsed.transactions,
          parsed.settings,
          parsed.customers,
          parsed.products
        );
        setNotice({
          type: 'ok',
          text:
            lang === 'zh'
              ? `${t.restoreSuccess}（账目 ${parsed.transactions.length} · 客户 ${parsed.customers.length} · 产品 ${parsed.products.length}）`
              : `${t.restoreSuccess} (${parsed.transactions.length} entries, ${parsed.customers.length} customers, ${parsed.products.length} products)`,
        });
      }
    } catch {
      setNotice({ type: 'err', text: t.restoreInvalid });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="whitespace-nowrap text-base font-semibold text-slate-900">
          {t.backupStatsTitle}
        </h2>
        <div className="mt-4 grid grid-cols-2 divide-x divide-slate-100 rounded-xl border border-slate-100 bg-slate-50 py-4 text-center sm:grid-cols-4">
          <div className="px-2">
            <div className="whitespace-nowrap text-xs text-slate-500">
              {t.totalRecords}
            </div>
            <div className="tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[#5C6423]">
              {transactions.length}
            </div>
          </div>
          <div className="px-2">
            <div className="whitespace-nowrap text-xs text-slate-500">
              {t.bankRecords}
            </div>
            <div className="tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[#1B5E8A]">
              {bankCount}
            </div>
          </div>
          <div className="border-t border-slate-100 px-2 pt-3 sm:border-t-0 sm:pt-0">
            <div className="whitespace-nowrap text-xs text-slate-500">
              {t.cashRecords}
            </div>
            <div className="tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[#1F6F5C]">
              {cashCount}
            </div>
          </div>
          <div className="border-t border-slate-100 px-2 pt-3 sm:border-t-0 sm:pt-0">
            <div className="whitespace-nowrap text-xs text-slate-500">
              {t.customerRecords}
            </div>
            <div className="tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[#8F9A3C]">
              {customers.length}
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-3.5 py-2.5 text-xs text-[#5C6423]">
          <span className="font-semibold">
            {lang === 'zh'
              ? `客户档案明细：已成交 ${closedCustomers} · 销售中 ${progressCustomers} · 未销售 ${unsoldCustomers}`
              : `Customers: ${closedCustomers} Closed · ${progressCustomers} In Progress · ${unsoldCustomers} Unsold`}
          </span>
          <span className="tabular-nums font-medium">
            {lang === 'zh' ? `产品 ${products.length} 种` : `${products.length} Products`}
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="whitespace-nowrap text-base font-semibold text-slate-900">
          {t.backupTitle}
        </h2>
        <p className="mt-1 text-sm text-slate-500">{t.backupSubtitle}</p>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{t.downloadBackup}</span>
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-4 text-sm font-semibold text-[#5C6423] transition-colors hover:bg-[#E7EBCF]"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{t.restoreBackup}</span>
          </button>

          <button
            type="button"
            onClick={() => exportCustomersCsv(customers, lang)}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#D9DFB2] bg-white px-4 text-sm font-semibold text-[#5C6423] transition-colors hover:bg-[#F3F5E7]"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{t.exportCustomersCsv}</span>
          </button>

          <button
            type="button"
            onClick={() => exportTransactionsCsv(transactions, monthKey, lang)}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{t.exportMonthCsv}</span>
          </button>
        </div>

        {notice && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium ${
              notice.type === 'ok'
                ? 'bg-[#EEF6EF] text-[#2E6F36]'
                : 'bg-[#FDF2F3] text-[#B42336]'
            }`}
          >
            {notice.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span className="whitespace-nowrap">{notice.text}</span>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="whitespace-nowrap text-base font-semibold text-slate-900">
          {t.dangerZone}
        </h2>

        {confirmAction ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F0C9CF] bg-[#FDF2F3] px-4 py-3">
            <span className="text-sm font-medium text-[#8E1C2B]">
              {confirmAction === 'reset' ? t.confirmReset : t.confirmClear}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-[38px] whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'reset') onResetSample();
                  else onClearAll();
                  setConfirmAction(null);
                  setNotice({
                    type: 'ok',
                    text:
                      confirmAction === 'reset'
                        ? lang === 'zh'
                          ? '已恢复示例数据'
                          : 'Sample data loaded'
                        : lang === 'zh'
                        ? '已清空全部账目'
                        : 'All entries cleared',
                  });
                }}
                className="min-h-[38px] whitespace-nowrap rounded-lg bg-[#B42336] px-3 text-xs font-semibold text-white hover:bg-[#991D2D]"
              >
                {lang === 'zh' ? '确定' : 'Confirm'}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setConfirmAction('reset')}
              className="flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{t.resetSample}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('clear')}
              className="flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-[#F0C9CF] bg-[#FDF2F3] px-4 text-sm font-medium text-[#B42336] transition-colors hover:bg-[#FAE6E9]"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{t.clearAll}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
