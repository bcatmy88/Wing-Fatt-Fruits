import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Scale,
  X,
} from 'lucide-react';
import { A4PreviewStage } from './A4PreviewStage';
import { Language, StoreSettings, Transaction } from '../types';
import { calculateBalanceSheet, getMonthEndDate } from '../utils/accounting';
import {
  formatAccountingRM,
  formatDisplayDate,
  formatMonthLabel,
  formatRM,
} from '../utils/i18n';
import { exportElementToPdf, exportElementToPng } from '../utils/pdf';

interface BsModalProps {
  monthKey: string;
  transactions: Transaction[];
  settings: StoreSettings;
  lang: Language;
  onClose: () => void;
}

export function BsModal({
  monthKey,
  transactions,
  settings,
  lang,
  onClose,
}: BsModalProps) {
  const reportRef = useRef<HTMLDivElement>(null);
  const [dateMode, setDateMode] = useState<'today' | 'monthEnd'>('today');
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const todayIso = new Date().toISOString().slice(0, 10);
  const monthEndIso = getMonthEndDate(monthKey);
  const asAtDate = dateMode === 'today' ? todayIso : monthEndIso;

  const bs = calculateBalanceSheet(transactions, settings, asAtDate);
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
      await exportElementToPng(reportRef.current, `BS-${asAtDate}.png`);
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
      await exportElementToPdf(reportRef.current, `BS-${asAtDate}.pdf`);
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
              <Scale className="h-5 w-5 shrink-0 text-[#8F9A3C]" />
              <h2 className="whitespace-nowrap text-[13px] font-bold text-slate-900 sm:text-base">
                A4 资产负债表 · Balance Sheet (BS)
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

          {/* As At Date Toggle Row — equal width, fits cleanly on one line */}
          <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setDateMode('today')}
              className={`tabular-nums min-h-[32px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                dateMode === 'today'
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              今日 ({formatDisplayDate(todayIso)})
            </button>
            <button
              type="button"
              onClick={() => setDateMode('monthEnd')}
              className={`tabular-nums min-h-[32px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                dateMode === 'monthEnd'
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {formatMonthLabel(monthKey, 'zh')} 月底
            </button>
          </div>
        </header>

        {/* Auto-fitted Full-Page A4 Preview */}
        <A4PreviewStage>
          <div ref={reportRef} id="printable-bs" className="w-[794px] bg-white">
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
                      STATEMENT OF FINANCIAL POSITION
                    </div>
                    <div className="mt-2 whitespace-nowrap text-base font-bold text-slate-900">
                      资产负债表 (BS)
                    </div>
                    <div className="tabular-nums mt-1 space-y-0.5 text-[11px] text-slate-500">
                      <div className="whitespace-nowrap">
                        As At 截至日期:{' '}
                        <span className="font-semibold text-slate-800">
                          {formatDisplayDate(asAtDate)}
                        </span>
                      </div>
                      <div className="whitespace-nowrap">
                        Currency 币别:{' '}
                        <span className="font-semibold text-slate-800">
                          MYR (RM)
                        </span>
                      </div>
                      <div className="whitespace-nowrap">
                        Status 平衡校验:{' '}
                        <span
                          className={`font-semibold ${
                            bs.balanced ? 'text-[#2E6F36]' : 'text-[#B42336]'
                          }`}
                        >
                          {bs.balanced ? 'BALANCED · 平衡' : 'UNBALANCED · 差额'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section A: ASSETS */}
                <section className="mt-7">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                    <h4 className="whitespace-nowrap text-xs font-bold tracking-wide text-slate-900">
                      A. ASSETS / 资产
                    </h4>
                    <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">
                      MYR (RM)
                    </span>
                  </div>

                  {/* 1. Current Assets */}
                  <div className="mt-3 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-800">
                    1. Current Assets — Cash &amp; Bank Equivalents / 流动资产（现金及银行结余）
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Cash on Hand / 库存现金
                      </span>
                      <span
                        className={`tabular-nums font-medium ${
                          bs.cashBalance < 0 ? 'text-[#B42336]' : 'text-slate-900'
                        }`}
                      >
                        {formatAccountingRM(bs.cashBalance)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Bank Accounts / 银行转账账户
                      </span>
                      <span
                        className={`tabular-nums font-medium ${
                          bs.bankBalance < 0 ? 'text-[#B42336]' : 'text-slate-900'
                        }`}
                      >
                        {formatAccountingRM(bs.bankBalance)}
                      </span>
                    </div>
                    {bs.accountsReceivable !== 0 && (
                      <div className="flex items-center justify-between px-6 py-2.5">
                        <span className="text-slate-700">
                          Accounts Receivable / 应收赊销款
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            bs.accountsReceivable < 0
                              ? 'text-[#B42336]'
                              : 'text-[#9B6A12]'
                          }`}
                        >
                          {formatAccountingRM(bs.accountsReceivable)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between bg-slate-50/50 px-3 py-2.5 font-semibold text-slate-900">
                      <span>Total Current Assets / 流动资产小计</span>
                      <span className="tabular-nums">
                        {formatAccountingRM(bs.currentAssets)}
                      </span>
                    </div>
                  </div>

                  {/* 2. Non-Current & Fixed Assets */}
                  <div className="mt-3 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-800">
                    2. Non-Current &amp; Fixed Assets / 非流动与固定资产
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Equipment &amp; Store Assets / 设备与店铺资产
                      </span>
                      <span className="tabular-nums font-medium text-slate-900">
                        {formatAccountingRM(bs.equipmentAssets)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50/50 px-3 py-2.5 font-semibold text-slate-900">
                      <span>Total Non-Current Assets / 非流动资产小计</span>
                      <span className="tabular-nums">
                        {formatAccountingRM(bs.nonCurrentAssets)}
                      </span>
                    </div>
                  </div>

                  {/* Total Assets */}
                  <div className="mt-2 flex items-center justify-between border-y-2 border-slate-900 px-3 py-3 text-sm font-bold text-slate-900">
                    <span>TOTAL ASSETS / 资产总计</span>
                    <span className="tabular-nums border-b-2 border-slate-900 pb-0.5 text-base">
                      {formatAccountingRM(bs.totalAssets)}
                    </span>
                  </div>
                </section>

                {/* Section B: LIABILITIES & OWNER'S EQUITY */}
                <section className="mt-7">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
                    <h4 className="whitespace-nowrap text-xs font-bold tracking-wide text-slate-900">
                      B. LIABILITIES &amp; OWNER&apos;S EQUITY / 负债及所有者权益
                    </h4>
                    <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">
                      MYR (RM)
                    </span>
                  </div>

                  {/* 1. Liabilities */}
                  <div className="mt-3 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-800">
                    1. Liabilities / 负债
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Current Liabilities / 流动负债（应付欠款）
                      </span>
                      <span
                        className={`tabular-nums font-medium ${
                          bs.accountsPayable > 0 ? 'text-[#B42336]' : 'text-slate-900'
                        }`}
                      >
                        {formatAccountingRM(bs.accountsPayable)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Non-Current Liabilities / 非流动负债（长期借款）
                      </span>
                      <span className="tabular-nums font-medium text-slate-900">
                        {formatAccountingRM(bs.loansPayable)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50/50 px-3 py-2.5 font-semibold text-slate-900">
                      <span>Total Liabilities / 负债合计</span>
                      <span className="tabular-nums">
                        {formatAccountingRM(bs.totalLiabilities)}
                      </span>
                    </div>
                  </div>

                  {/* 2. Owner's Equity */}
                  <div className="mt-3 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-800">
                    2. Owner&apos;s Equity / 所有者权益
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {bs.openingCapital !== 0 && (
                      <div className="flex items-center justify-between px-6 py-2.5">
                        <span className="text-slate-700">
                          Opening Capital / 期初结转资本
                        </span>
                        <span className="tabular-nums font-medium text-slate-900">
                          {formatAccountingRM(bs.openingCapital)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Owner&apos;s Capital Contribution / 本金投入（实收资本）
                      </span>
                      <span className="tabular-nums font-medium text-[#2E6F36]">
                        {formatAccountingRM(bs.capitalIn)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Less: Owner&apos;s Drawings / 减：本金提款（老板提款）
                      </span>
                      <span className="tabular-nums font-medium text-[#B42336]">
                        {bs.drawings > 0
                          ? formatAccountingRM(-bs.drawings)
                          : formatRM(0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-6 py-2.5">
                      <span className="text-slate-700">
                        Retained Earnings / 未分配利润（累计净损益）
                      </span>
                      <span
                        className={`tabular-nums font-medium ${
                          bs.retainedProfit < 0
                            ? 'text-[#B42336]'
                            : 'text-[#2E6F36]'
                        }`}
                      >
                        {formatAccountingRM(bs.retainedProfit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50/50 px-3 py-2.5 font-semibold text-slate-900">
                      <span>Total Owner&apos;s Equity / 所有者权益合计</span>
                      <span className="tabular-nums">
                        {formatAccountingRM(bs.totalEquity)}
                      </span>
                    </div>
                  </div>

                  {/* Total Liabilities & Equity */}
                  <div className="mt-2 flex items-center justify-between border-y-2 border-slate-900 px-3 py-3 text-sm font-bold text-slate-900">
                    <span>TOTAL LIABILITIES &amp; EQUITY / 负债与权益总计</span>
                    <span className="tabular-nums border-b-2 border-slate-900 pb-0.5 text-base">
                      {formatAccountingRM(bs.totalLiabilities + bs.totalEquity)}
                    </span>
                  </div>
                </section>

                {/* Balance Verification Box */}
                <div
                  className={`mt-5 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-xs ${
                    bs.balanced
                      ? 'border-[#CBE2CF] bg-[#EEF6EF] text-[#225729]'
                      : 'border-[#F0C9CF] bg-[#FDF2F3] text-[#8E1C2B]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      会计恒等式校验：Assets = Liabilities + Owner&apos;s Equity (资产 = 负债 + 所有者权益)
                    </span>
                  </div>
                  <span className="tabular-nums shrink-0 whitespace-nowrap font-bold">
                    差额: {formatRM(Math.abs(bs.diff))}
                  </span>
                </div>

                {/* Signature Lines */}
                <div className="mt-12 grid grid-cols-2 gap-16 text-[11px] text-slate-500">
                  <div className="border-t border-slate-300 pt-2">
                    Prepared By / 财务制表
                  </div>
                  <div className="border-t border-slate-300 pt-2 text-right">
                    Director / Owner Approval / 东主核签
                  </div>
                </div>

                {/* Footer Line */}
                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
                  <span className="tabular-nums whitespace-nowrap">
                    Statement of Financial Position · A4 Standard Format · {bs.cumulativeTxCount} cumulative entries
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
