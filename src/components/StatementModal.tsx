import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { A4PreviewStage } from './A4PreviewStage';
import { Language, StoreSettings, Transaction } from '../types';
import { round2 } from '../utils/accounting';
import { formatDisplayDate, formatRM, TEXT } from '../utils/i18n';
import { exportElementToPdf, exportElementToPng } from '../utils/pdf';

interface StatementModalProps {
  tab: 'receivable' | 'payable';
  party: string;
  transactions: Transaction[];
  settings: StoreSettings;
  lang: Language;
  onSettleBill: (txId: string, method: 'cash' | 'bank') => void;
  onClose: () => void;
}

export function StatementModal({
  tab,
  party,
  transactions,
  settings,
  lang,
  onSettleBill,
  onClose,
}: StatementModalProps) {
  const t = TEXT[lang];
  const reportRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const isReceivable = tab === 'receivable';
  const targetType = isReceivable ? 'income' : 'expense';
  const todayIso = new Date().toISOString().slice(0, 10);

  const billsWithBalance = useMemo(() => {
    const matching = transactions
      .filter(
        (tx) =>
          tx.paymentMethod === 'credit' &&
          tx.type === targetType &&
          tx.party === party
      )
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt - b.createdAt;
      });
    let running = 0;
    return matching.map((tx) => {
      running = round2(running + tx.amount);
      return { tx, runningBalance: running };
    });
  }, [transactions, targetType, party]);

  const totalOutstanding =
    billsWithBalance.length > 0
      ? billsWithBalance[billsWithBalance.length - 1].runningBalance
      : 0;

  const companyName = (
    settings.storeNameEn ||
    settings.storeNameZh ||
    'FruitLedger'
  ).toUpperCase();
  const companySubName =
    settings.storeNameZh &&
    settings.storeNameEn &&
    settings.storeNameZh.toLowerCase() !== settings.storeNameEn.toLowerCase()
      ? settings.storeNameZh
      : '';

  const safeFileParty = party.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_');

  const handleSavePng = async () => {
    if (!reportRef.current) return;
    setBusy('png');
    setErrorMsg('');
    try {
      await exportElementToPng(
        reportRef.current,
        `Statement-${safeFileParty}-${todayIso}.png`
      );
    } catch {
      setErrorMsg(lang === 'zh' ? '存图失败，请重试' : 'Failed to save image');
    } finally {
      setBusy(null);
    }
  };

  const handleSavePdf = async () => {
    if (!reportRef.current) return;
    setBusy('pdf');
    setErrorMsg('');
    try {
      await exportElementToPdf(
        reportRef.current,
        `Statement-${safeFileParty}-${todayIso}.pdf`
      );
    } catch {
      setErrorMsg(lang === 'zh' ? 'PDF 生成失败' : 'Failed to generate PDF');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F1F3EC] sm:p-4">
      <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">
        {/* Top Action Header */}
        <header className="no-print shrink-0 border-b border-slate-200 bg-white px-3.5 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="whitespace-nowrap text-[14px] font-bold text-slate-900 sm:text-base">
                {isReceivable
                  ? t.statementTitleReceivable
                  : t.statementTitlePayable}
              </h2>
              <p className="whitespace-nowrap text-xs font-medium text-slate-500">
                {party}
              </p>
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

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleSavePng}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                {busy === 'png' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5 shrink-0 text-[#8F9A3C]" />
                )}
                <span>存图 A4</span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleSavePdf}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#7A8430] disabled:opacity-60"
              >
                {busy === 'pdf' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>PDF (A4)</span>
              </button>
            </div>
            {errorMsg && (
              <span className="whitespace-nowrap text-[11px] font-medium text-[#B42336]">
                {errorMsg}
              </span>
            )}
          </div>
        </header>

        {/* Full-screen A4 Statement Preview */}
        <A4PreviewStage>
          <div ref={reportRef} className="w-[794px] bg-white">
            <div
              className={`h-2.5 w-full ${
                isReceivable ? 'bg-[#8F9A3C]' : 'bg-[#B42336]'
              }`}
            />

            <div className="px-9 py-8">
              {/* Company Letterhead */}
              <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-6">
                <div className="flex min-w-0 items-start gap-4">
                  {settings.logoDataUrl ? (
                    <img
                      src={settings.logoDataUrl}
                      alt="Company Logo"
                      className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#8F9A3C] text-xl font-bold text-white">
                      {(settings.storeNameEn || settings.storeNameZh || 'F')
                        .slice(0, 1)
                        .toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold tracking-tight text-slate-900">
                      {companyName}
                    </h3>
                    {companySubName && (
                      <div className="text-xs font-medium text-slate-600">
                        {companySubName}
                      </div>
                    )}
                    {settings.ssmNumber && (
                      <div className="tabular-nums mt-0.5 text-[11px] text-slate-500">
                        SSM Reg. No: {settings.ssmNumber}
                      </div>
                    )}
                    {settings.address && (
                      <div className="mt-0.5 whitespace-pre-line text-[11px] leading-snug text-slate-500">
                        {settings.address}
                      </div>
                    )}
                    {settings.phone && (
                      <div className="tabular-nums mt-0.5 text-[11px] text-slate-500">
                        Tel: {settings.phone}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div
                    className={`inline-block rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wider ${
                      isReceivable
                        ? 'bg-[#F3F5E7] text-[#5C6423]'
                        : 'bg-[#FDF2F3] text-[#B42336]'
                    }`}
                  >
                    STATEMENT OF ACCOUNT
                  </div>
                  <div className="mt-2 whitespace-nowrap text-base font-bold text-slate-900">
                    {isReceivable ? '客户未收对账单' : '供应商欠款对账单'}
                  </div>
                  <div className="tabular-nums mt-1 space-y-0.5 text-[11px] text-slate-500">
                    <div className="whitespace-nowrap">
                      {isReceivable ? 'Customer 客户:' : 'Supplier 供应商:'}{' '}
                      <span className="font-semibold text-slate-900">
                        {party}
                      </span>
                    </div>
                    <div className="whitespace-nowrap">
                      Date 日期:{' '}
                      <span className="font-semibold text-slate-800">
                        {formatDisplayDate(todayIso)}
                      </span>
                    </div>
                    <div className="whitespace-nowrap">
                      Currency 币别:{' '}
                      <span className="font-semibold text-slate-800">
                        MYR (RM)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Statement Table */}
              <table className="mt-6 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y-2 border-slate-900 bg-slate-50 text-slate-700">
                    <th className="py-2.5 pl-3 pr-2 text-left font-bold">
                      日期 / Date
                    </th>
                    <th className="px-2 py-2.5 text-left font-bold">
                      单号 / Ref
                    </th>
                    <th className="px-2 py-2.5 text-left font-bold">
                      项目明细 / Particulars
                    </th>
                    <th className="px-2 py-2.5 text-right font-bold">
                      金额 / Amount
                    </th>
                    <th className="py-2.5 pl-2 pr-3 text-right font-bold">
                      累计 / Balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {billsWithBalance.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-slate-400"
                      >
                        已全部结清 / All bills settled
                      </td>
                    </tr>
                  ) : (
                    billsWithBalance.map(({ tx, runningBalance }) => (
                      <tr key={tx.id}>
                        <td className="tabular-nums whitespace-nowrap py-3 pl-3 pr-2 text-slate-700">
                          {formatDisplayDate(tx.date)}
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-2 py-3 font-semibold text-[#9B6A12]">
                          {tx.invoiceNo || tx.receiptNo || '—'}
                        </td>
                        <td className="px-2 py-3 text-slate-800">
                          <div className="font-semibold">
                            {tx.subLabel || (isReceivable ? '营业收入' : '买货')}
                          </div>
                          {tx.items && tx.items.length > 0 && (
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {tx.items
                                .map(
                                  (it) =>
                                    `${it.name} ${it.qty}${it.unit}×${it.unitPrice.toFixed(2)}`
                                )
                                .join(' · ')}
                            </div>
                          )}
                          {tx.discountValue && tx.discountValue > 0 && (
                            <div className="tabular-nums mt-0.5 text-[10px] text-[#9B6A12]">
                              折扣:{' '}
                              {tx.discountType === 'percent'
                                ? `${tx.discountValue}%`
                                : formatRM(tx.discountValue)}
                            </div>
                          )}
                          {tx.note && (
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {tx.note}
                            </div>
                          )}
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-2 py-3 text-right font-semibold text-slate-900">
                          {formatRM(tx.amount)}
                        </td>
                        <td
                          className={`tabular-nums whitespace-nowrap py-3 pl-2 pr-3 text-right font-bold ${
                            isReceivable ? 'text-[#9B6A12]' : 'text-[#B42336]'
                          }`}
                        >
                          {formatRM(runningBalance)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* Total Outstanding Box */}
              <div
                className={`mt-6 flex items-center justify-between rounded-xl border px-5 py-4 ${
                  isReceivable
                    ? 'border-[#E5D39E] bg-[#FFFBF0] text-[#7D5610]'
                    : 'border-[#F0C9CF] bg-[#FDF2F3] text-[#8E1C2B]'
                }`}
              >
                <div className="font-semibold">
                  <div className="text-sm">
                    {isReceivable
                      ? 'TOTAL AMOUNT DUE / 应收总计'
                      : 'TOTAL PAYABLE / 应付总计'}
                  </div>
                  <div className="tabular-nums mt-0.5 text-[11px] opacity-80">
                    共 {billsWithBalance.length} 张未结单据
                  </div>
                </div>
                <span className="tabular-nums border-b-2 border-current pb-0.5 text-xl font-bold">
                  {formatRM(totalOutstanding)}
                </span>
              </div>

              {isReceivable &&
                (settings.bankName ||
                  settings.bankAccountNumber ||
                  settings.bankAccountName) && (
                  <div className="mt-4 rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-4 py-3 text-[11px] text-slate-700">
                    <div className="font-bold text-[#5C6423]">
                      Bank Details / 银行转账资料
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
                      {settings.bankName && (
                        <div>
                          <span className="text-slate-500">银行 Bank: </span>
                          <span className="font-semibold text-slate-900">
                            {settings.bankName}
                          </span>
                        </div>
                      )}
                      {settings.bankAccountNumber && (
                        <div>
                          <span className="text-slate-500">账号 Acc No: </span>
                          <span className="tabular-nums font-bold text-slate-900">
                            {settings.bankAccountNumber}
                          </span>
                        </div>
                      )}
                      {settings.bankAccountName && (
                        <div>
                          <span className="text-slate-500">户名 Name: </span>
                          <span className="font-semibold text-slate-900">
                            {settings.bankAccountName}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

              {/* Signature Lines */}
              <div className="mt-14 grid grid-cols-2 gap-16 text-[11px] text-slate-500">
                <div className="border-t border-slate-300 pt-2">
                  Prepared By / 制单核对
                </div>
                <div className="border-t border-slate-300 pt-2 text-right">
                  {isReceivable
                    ? 'Customer Confirmation / 客户签收'
                    : 'Supplier Confirmation / 供应商确认'}
                </div>
              </div>
            </div>
          </div>
        </A4PreviewStage>

        {/* Quick Settle Bar (outside A4 export so PDF stays clean) */}
        {billsWithBalance.length > 0 && (
          <div className="no-print max-h-56 shrink-0 overflow-y-auto border-t border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-5">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8F9A3C]" />
              <span>
                {lang === 'zh' ? '单据结清快捷操作' : 'Quick Settle Bills'}
              </span>
            </div>
            <ul className="space-y-2.5">
              {billsWithBalance.map(({ tx }) => (
                <li
                  key={tx.id}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      {tx.invoiceNo && (
                        <span className="tabular-nums whitespace-nowrap text-xs font-bold text-[#9B6A12]">
                          {tx.invoiceNo}
                        </span>
                      )}
                      <span className="tabular-nums whitespace-nowrap text-xs text-slate-500">
                        {formatDisplayDate(tx.date)}
                      </span>
                    </div>
                    <span className="tabular-nums shrink-0 whitespace-nowrap text-[15px] font-bold text-slate-900">
                      {formatRM(tx.amount)}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSettleBill(tx.id, 'cash')}
                      className="min-h-[40px] whitespace-nowrap rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-3 text-xs font-semibold text-[#5C6423] transition-colors hover:bg-[#E7EBCF] active:scale-[0.98]"
                    >
                      {t.markSettledCash}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSettleBill(tx.id, 'bank')}
                      className="min-h-[40px] whitespace-nowrap rounded-xl border border-[#C6DFEE] bg-[#EDF5FA] px-3 text-xs font-semibold text-[#1B5E8A] transition-colors hover:bg-[#DCECF5] active:scale-[0.98]"
                    >
                      {t.markSettledBank}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
