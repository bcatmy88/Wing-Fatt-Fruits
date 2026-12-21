import { useRef, useState } from 'react';
import {
  Download,
  FileText,
  Loader2,
  TrendingUp,
  X,
} from 'lucide-react';
import { A4PreviewStage } from './A4PreviewStage';
import { Language, StoreSettings, Transaction } from '../types';
import { calculatePnlBreakdown, PnlPeriodMode } from '../utils/accounting';
import {
  formatAccountingRM,
  formatDisplayDate,
  formatMonthLabel,
  formatRM,
} from '../utils/i18n';
import { exportElementToPdf, exportElementToPng } from '../utils/pdf';

interface PnlModalProps {
  monthKey: string;
  transactions: Transaction[];
  settings: StoreSettings;
  lang: Language;
  onClose: () => void;
}

export function PnlModal({
  monthKey,
  transactions,
  settings,
  lang,
  onClose,
}: PnlModalProps) {
  const reportRef = useRef<HTMLDivElement>(null);
  const [periodMode, setPeriodMode] = useState<PnlPeriodMode>('month');
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const pnl = calculatePnlBreakdown(transactions, monthKey, periodMode);
  const yearLabel = monthKey.slice(0, 4);
  const todayIso = new Date().toISOString().slice(0, 10);

  const periodDisplay =
    periodMode === 'month'
      ? `${formatMonthLabel(monthKey, 'zh')} (Monthly)`
      : periodMode === 'year'
      ? `${yearLabel} 年度 (Full Year)`
      : lang === 'zh'
      ? '全部累计 (All Time)'
      : 'All Time Cumulative';

  const companyName = (settings.storeNameEn || settings.storeNameZh || 'FruitLedger').toUpperCase();
  const companySubName =
    settings.storeNameZh &&
    settings.storeNameEn &&
    settings.storeNameZh.toLowerCase() !== settings.storeNameEn.toLowerCase()
      ? settings.storeNameZh
      : '';

  const handleSavePng = async () => {
    if (!reportRef.current) return;
    setBusy('png');
    setErrorMsg('');
    try {
      await exportElementToPng(
        reportRef.current,
        `PNL-${periodMode === 'month' ? monthKey : periodMode === 'year' ? yearLabel : 'ALL'}.png`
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
        `PNL-${periodMode === 'month' ? monthKey : periodMode === 'year' ? yearLabel : 'ALL'}.pdf`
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
            <div className="flex min-w-0 items-center gap-2">
              <TrendingUp className="h-5 w-5 shrink-0 text-[#8F9A3C]" />
              <h2 className="whitespace-nowrap text-[13px] font-bold text-slate-900 sm:text-base">
                A4 损益表 · Profit &amp; Loss (PNL)
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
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

          {/* Period Toggle Row — equal width, fits cleanly on one line */}
          <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setPeriodMode('month')}
              className={`min-h-[32px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                periodMode === 'month'
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {formatMonthLabel(monthKey, 'zh')}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('year')}
              className={`min-h-[32px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                periodMode === 'year'
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {yearLabel} 年度
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('all')}
              className={`min-h-[32px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                periodMode === 'all'
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              全部累计
            </button>
          </div>
        </header>

        {/* Auto-fitted Full-Page A4 Preview */}
        <A4PreviewStage>
          <div ref={reportRef} id="printable-pnl" className="w-[794px] bg-white">
              {/* Top Accent Bar */}
              <div className="h-2.5 w-full bg-[#8F9A3C]" />

              <div className="px-9 py-8">
                {/* Letterhead */}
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
                    <div className="inline-block rounded-md bg-[#F3F5E7] px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#5C6423]">
                      STATEMENT OF PROFIT OR LOSS
                    </div>
                    <div className="mt-2 whitespace-nowrap text-base font-bold text-slate-900">
                      损益表 (PNL)
                    </div>
                    <div className="tabular-nums mt-1 space-y-0.5 text-[11px] text-slate-500">
                      <div className="whitespace-nowrap">
                        Period 会计期间:{' '}
                        <span className="font-semibold text-slate-800">
                          {periodDisplay}
                        </span>
                      </div>
                      <div className="whitespace-nowrap">
                        Currency 币别:{' '}
                        <span className="font-semibold text-slate-800">
                          MYR (RM)
                        </span>
                      </div>
                      <div className="whitespace-nowrap">
                        Generated 生成日期:{' '}
                        <span className="font-medium text-slate-700">
                          {formatDisplayDate(todayIso)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4-Column Summary Strip */}
                <div className="mt-6 grid grid-cols-4 divide-x divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70 px-2 py-4">
                  <div className="px-3">
                    <div className="whitespace-nowrap text-[11px] text-slate-500">
                      Total Revenue / 营业收入
                    </div>
                    <div className="tabular-nums mt-1 whitespace-nowrap text-base font-bold text-[#2E6F36]">
                      {formatRM(pnl.totalRevenue)}
                    </div>
                  </div>
                  <div className="px-3">
                    <div className="whitespace-nowrap text-[11px] text-slate-500">
                      Total Expenses / 营业开销
                    </div>
                    <div className="tabular-nums mt-1 whitespace-nowrap text-base font-bold text-[#B42336]">
                      {formatRM(pnl.totalExpense)}
                    </div>
                  </div>
                  <div className="px-3">
                    <div className="whitespace-nowrap text-[11px] text-slate-500">
                      Net Profit / 净利润
                    </div>
                    <div
                      className={`tabular-nums mt-1 whitespace-nowrap text-base font-bold ${
                        pnl.netProfit < 0 ? 'text-[#B42336]' : 'text-slate-900'
                      }`}
                    >
                      {formatAccountingRM(pnl.netProfit)}
                    </div>
                  </div>
                  <div className="px-3 text-right">
                    <div className="whitespace-nowrap text-[11px] text-slate-500">
                      Net Margin / 净利率
                    </div>
                    <div className="tabular-nums mt-1 whitespace-nowrap text-base font-bold text-slate-900">
                      {pnl.netMargin.toFixed(1)}%
                    </div>
                  </div>
                </div>

                {/* Section 1: Revenue */}
                <section className="mt-7">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                    <h4 className="whitespace-nowrap text-xs font-bold tracking-wide text-slate-900">
                      1. REVENUE / 营业收入
                    </h4>
                    <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">
                      MYR (RM)
                    </span>
                  </div>

                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 text-left font-medium">
                          Account / 收入项目
                        </th>
                        <th className="w-20 py-2 text-right font-medium">笔数</th>
                        <th className="w-24 py-2 text-right font-medium">占比</th>
                        <th className="w-36 py-2 text-right font-medium">
                          Amount (RM)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pnl.revenueRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-3 text-slate-400">
                            No revenue entries / 暂无收入记录
                          </td>
                        </tr>
                      ) : (
                        pnl.revenueRows.map((row) => {
                          const share =
                            pnl.totalRevenue > 0
                              ? (row.amount / pnl.totalRevenue) * 100
                              : 0;
                          return (
                            <tr key={row.label}>
                              <td className="py-2.5 text-slate-800">
                                {row.label}
                              </td>
                              <td className="tabular-nums py-2.5 text-right text-slate-500">
                                {row.count}
                              </td>
                              <td className="tabular-nums py-2.5 text-right text-slate-500">
                                {share.toFixed(1)}%
                              </td>
                              <td className="tabular-nums py-2.5 text-right font-medium text-slate-900">
                                {formatRM(row.amount)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#EEF6EF] font-bold">
                        <td
                          colSpan={3}
                          className="px-2 py-2.5 text-slate-900"
                        >
                          Total Revenue / 营业总收入
                        </td>
                        <td className="tabular-nums px-2 py-2.5 text-right text-[#2E6F36]">
                          {formatRM(pnl.totalRevenue)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </section>

                {/* Section 2: Less Costs & Operating Expenses */}
                <section className="mt-7">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                    <h4 className="whitespace-nowrap text-xs font-bold tracking-wide text-slate-900">
                      2. LESS: OPERATING EXPENSES / 减：营业成本与开销
                    </h4>
                    <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">
                      MYR (RM)
                    </span>
                  </div>

                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 text-left font-medium">
                          Expense Category / 开销项目
                        </th>
                        <th className="w-20 py-2 text-right font-medium">笔数</th>
                        <th className="w-24 py-2 text-right font-medium">
                          占营收比
                        </th>
                        <th className="w-36 py-2 text-right font-medium">
                          Amount (RM)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pnl.expenseRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-3 text-slate-400">
                            No expense entries / 暂无开销记录
                          </td>
                        </tr>
                      ) : (
                        pnl.expenseRows.map((row) => {
                          const share =
                            pnl.totalRevenue > 0
                              ? (row.amount / pnl.totalRevenue) * 100
                              : 0;
                          return (
                            <tr key={row.label}>
                              <td className="py-2.5 text-slate-800">
                                {row.label}
                              </td>
                              <td className="tabular-nums py-2.5 text-right text-slate-500">
                                {row.count}
                              </td>
                              <td className="tabular-nums py-2.5 text-right text-slate-500">
                                {share.toFixed(1)}%
                              </td>
                              <td className="tabular-nums py-2.5 text-right font-medium text-slate-900">
                                {formatRM(row.amount)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FDF2F3] font-bold">
                        <td
                          colSpan={3}
                          className="px-2 py-2.5 text-slate-900"
                        >
                          Total Operating Expenses / 营业总开销
                        </td>
                        <td className="tabular-nums px-2 py-2.5 text-right text-[#B42336]">
                          {pnl.totalExpense > 0
                            ? formatAccountingRM(-pnl.totalExpense)
                            : formatRM(0)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </section>

                {/* Net Profit Final Box */}
                <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-slate-300 bg-slate-50 px-5 py-4">
                  <div>
                    <div className="whitespace-nowrap text-sm font-bold text-slate-900">
                      NET PROFIT / (LOSS) FOR THE PERIOD · 本期净利润 / (亏损)
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Operating Revenue minus Operating Costs &amp; Expenses (Cash-Basis Ledger · 现金收付制损益)
                    </div>
                  </div>
                  <div
                    className={`tabular-nums shrink-0 whitespace-nowrap border-b-4 border-double border-slate-800 pb-0.5 text-2xl font-bold ${
                      pnl.netProfit < 0 ? 'text-[#B42336]' : 'text-[#2E6F36]'
                    }`}
                  >
                    {formatAccountingRM(pnl.netProfit)}
                  </div>
                </div>

                {/* Accounting Reconciliation Notes */}
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-[11px]">
                  <div className="font-semibold text-slate-700">
                    Accounting Reconciliation Notes / 会计调节说明 (Non-PNL Capital &amp; Asset Items)
                  </div>
                  <div className="tabular-nums mt-1.5 flex flex-wrap items-center gap-x-6 gap-y-1 text-slate-600">
                    <span>
                      本金投入 Capital In:{' '}
                      <strong className="text-slate-900">
                        {formatRM(pnl.capitalIn)}
                      </strong>
                    </span>
                    <span>
                      本金提款 Drawings:{' '}
                      <strong className="text-slate-900">
                        {formatRM(pnl.drawings)}
                      </strong>
                    </span>
                    <span>
                      资产净购置 Asset Net:{' '}
                      <strong className="text-slate-900">
                        {formatAccountingRM(pnl.assetNet)}
                      </strong>
                    </span>
                  </div>
                  <div className="mt-1.5 text-[10px] text-slate-500">
                    注：以上「本金投入」「本金提款」及「资产」属于资产负债表 (Balance Sheet) 权益及资产科目，依会计准则不计入损益表 (PNL)。
                  </div>
                </div>

                {/* Signature Lines */}
                <div className="mt-12 grid grid-cols-2 gap-16 text-[11px] text-slate-500">
                  <div className="border-t border-slate-300 pt-2">
                    Prepared By / 财务制表
                  </div>
                  <div className="border-t border-slate-300 pt-2 text-right">
                    Reviewed &amp; Approved By / 审核批准
                  </div>
                </div>

                {/* Footer Line */}
                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
                  <span className="tabular-nums whitespace-nowrap">
                    Statement of Profit or Loss · A4 Standard Format · {pnl.txCount} transactions analyzed
                  </span>
                  <span className="whitespace-nowrap font-medium">
                    {companyName}
                  </span>
                </div>
              </div>
            </div>
        </A4PreviewStage>
      </div>
    </div>
  );
}
