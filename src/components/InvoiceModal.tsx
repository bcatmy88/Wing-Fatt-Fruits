import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
  ReceiptText,
  X,
} from 'lucide-react';
import { A4PreviewStage } from './A4PreviewStage';
import { getCategoryById } from '../data/categories';
import {
  CustomerRecord,
  Language,
  StoreSettings,
  Transaction,
} from '../types';
import { round2 } from '../utils/accounting';
import { formatDisplayDate, formatRM, TEXT } from '../utils/i18n';
import { exportElementToPdf, exportElementToPng } from '../utils/pdf';

interface InvoiceModalProps {
  tx: Transaction;
  settings: StoreSettings;
  customers: CustomerRecord[];
  lang: Language;
  onOpenReceipt?: (tx: Transaction) => void;
  onClose: () => void;
}

export function InvoiceModal({
  tx,
  settings,
  customers,
  lang,
  onOpenReceipt,
  onClose,
}: InvoiceModalProps) {
  const t = TEXT[lang];
  const reportRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const cat = getCategoryById(tx.categoryId);
  const catLabel =
    lang === 'zh' ? cat?.labelZh ?? tx.categoryId : cat?.labelEn ?? tx.categoryId;
  const isPaid = tx.paymentMethod !== 'credit';
  const invoiceNumber = tx.invoiceNo || '—';

  const matchedCustomer = useMemo(
    () =>
      customers.find(
        (c) => c.companyName.trim().toLowerCase() === tx.party.trim().toLowerCase()
      ),
    [customers, tx.party]
  );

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

  const subtotal = useMemo(() => {
    if (tx.items && tx.items.length > 0) {
      return round2(
        tx.items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0)
      );
    }
    if (tx.discountValue && tx.discountValue > 0) {
      if (tx.discountType === 'percent' && tx.discountValue < 100) {
        return round2(tx.amount / (1 - tx.discountValue / 100));
      }
      if (tx.discountType === 'amount') {
        return round2(tx.amount + tx.discountValue);
      }
    }
    return tx.amount;
  }, [tx]);

  const discountAmount = round2(Math.max(0, subtotal - tx.amount));

  const safeInvoiceTag = (tx.invoiceNo || tx.date).replace(
    /[^a-zA-Z0-9_-]+/g,
    '_'
  );

  const handleSavePng = async () => {
    if (!reportRef.current) return;
    setBusy('png');
    setErrorMsg('');
    try {
      await exportElementToPng(reportRef.current, `Invoice-${safeInvoiceTag}.png`);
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
      await exportElementToPdf(reportRef.current, `Invoice-${safeInvoiceTag}.pdf`);
    } catch {
      setErrorMsg(lang === 'zh' ? 'PDF 生成失败' : 'Failed to generate PDF');
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    const lines = [
      `${companyName}${companySubName ? ` (${companySubName})` : ''} - INVOICE`,
      `${t.invoiceNo}: ${invoiceNumber}`,
      `${t.dateLabel}: ${formatDisplayDate(tx.date)}`,
      `${tx.type === 'income' ? 'Bill To' : 'Supplier'}: ${tx.party}`,
      `Status: ${isPaid ? t.invoicePaid : t.invoiceUnpaid}`,
      tx.receiptNo ? `${t.receiptNo}: ${tx.receiptNo}` : null,
      ...(tx.items && tx.items.length > 0
        ? tx.items.map(
            (it) =>
              `- ${it.name} ${it.qty} ${it.unit} x RM ${it.unitPrice.toFixed(
                2
              )} = ${formatRM(it.qty * it.unitPrice)}`
          )
        : [`- ${tx.subLabel || catLabel}: ${formatRM(tx.amount)}`]),
      discountAmount > 0
        ? `${t.discountLabel}: -${formatRM(discountAmount)}`
        : null,
      `${t.totalAmount}: ${formatRM(tx.amount)}`,
      tx.note ? `${t.noteLabel}: ${tx.note}` : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F1F3EC] sm:p-4">
      <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">
        {/* Top Action Header */}
        <header className="no-print shrink-0 border-b border-slate-200 bg-white px-3.5 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="whitespace-nowrap text-[14px] font-bold text-slate-900 sm:text-base">
                  {lang === 'zh' ? '商业发票' : 'Invoice'}
                </h2>
                <span
                  className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    isPaid
                      ? 'bg-[#EEF6EF] text-[#2E6F36]'
                      : 'bg-[#FFF7E6] text-[#9B6A12]'
                  }`}
                >
                  {isPaid ? t.invoicePaid : t.invoiceUnpaid}
                </span>
              </div>
              <p className="tabular-nums whitespace-nowrap text-xs font-medium text-slate-500">
                {invoiceNumber} · {tx.party}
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

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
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
              <button
                type="button"
                onClick={handleCopy}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#2E6F36]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? t.copied : t.copySummary}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t.printPdf}</span>
              </button>
            </div>

            {isPaid && tx.receiptNo && onOpenReceipt && (
              <button
                type="button"
                onClick={() => onOpenReceipt(tx)}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-3 text-xs font-semibold text-[#5C6423] hover:bg-[#E7EBCF]"
              >
                <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === 'zh' ? '查看收据' : 'View Receipt'}</span>
              </button>
            )}

            {errorMsg && (
              <span className="whitespace-nowrap text-[11px] font-medium text-[#B42336]">
                {errorMsg}
              </span>
            )}
          </div>
        </header>

        {/* Full-screen A4 Invoice Preview */}
        <A4PreviewStage>
          <div ref={reportRef} id="printable-receipt" className="w-[794px] bg-white">
            <div className="h-2.5 w-full bg-[#8F9A3C]" />

            <div className="px-10 py-9">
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
                      {(settings.storeNameEn || settings.storeNameZh || 'W')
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
                  <div className="inline-block rounded-md bg-[#F3F5E7] px-3 py-1 text-[11px] font-bold tracking-widest text-[#5C6423]">
                    {tx.type === 'income' ? 'INVOICE' : 'SUPPLIER INVOICE'}
                  </div>
                  <div className="mt-2 text-lg font-bold text-slate-900">
                    {tx.type === 'income' ? '商业发票' : '供应商赊账单'}
                  </div>
                  <div className="tabular-nums mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                    <div>
                      Invoice No / 发票号:{' '}
                      <span className="font-bold text-slate-900">
                        {invoiceNumber}
                      </span>
                    </div>
                    <div>
                      Date / 日期:{' '}
                      <span className="font-semibold text-slate-800">
                        {formatDisplayDate(tx.date)}
                      </span>
                    </div>
                    <div>
                      Terms / 付款方式:{' '}
                      <span className="font-semibold text-slate-800">
                        Credit / 赊销
                      </span>
                    </div>
                    <div>
                      Status / 状态:{' '}
                      <span
                        className={`font-bold ${
                          isPaid ? 'text-[#2E6F36]' : 'text-[#9B6A12]'
                        }`}
                      >
                        {isPaid ? 'PAID / 已结清' : 'UNPAID / 待付款'}
                      </span>
                    </div>
                    {isPaid && tx.receiptNo && (
                      <div>
                        Receipt No / 收据号:{' '}
                        <span className="font-bold text-[#2E6F36]">
                          {tx.receiptNo}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bill To Block */}
              <div className="mt-6 grid grid-cols-2 gap-6 rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-4 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tx.type === 'income'
                      ? 'BILL TO / 客户资料'
                      : 'SUPPLIER / 供应商'}
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {tx.party}
                  </div>
                  {matchedCustomer?.area && (
                    <div className="mt-0.5 text-slate-600">
                      Area / 地区: {matchedCustomer.area}
                    </div>
                  )}
                  {matchedCustomer?.contact && (
                    <div className="mt-0.5 text-slate-600">
                      Attn / 联系人: {matchedCustomer.contact}
                    </div>
                  )}
                  {matchedCustomer?.phone && (
                    <div className="tabular-nums mt-0.5 text-slate-600">
                      Tel / 电话: {matchedCustomer.phone}
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    CURRENCY / 币别
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    Malaysian Ringgit (MYR)
                  </div>
                  {tx.settledDate && (
                    <div className="tabular-nums mt-1 text-slate-600">
                      Settled On / 结清日期: {formatDisplayDate(tx.settledDate)}
                    </div>
                  )}
                  {isPaid && (
                    <div className="mt-1 text-slate-600">
                      Settled Via / 结清方式:{' '}
                      {tx.paymentMethod === 'bank'
                        ? 'Bank Transfer / 转账'
                        : 'Cash / 现金'}
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <table className="mt-6 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y-2 border-slate-900 bg-slate-50 text-slate-700">
                    <th className="w-10 py-2.5 pl-3 text-left font-bold">#</th>
                    <th className="px-2 py-2.5 text-left font-bold">
                      项目明细 / Description
                    </th>
                    <th className="w-20 px-2 py-2.5 text-right font-bold">
                      数量 / Qty
                    </th>
                    <th className="w-20 px-2 py-2.5 text-center font-bold">
                      单位 / Unit
                    </th>
                    <th className="w-28 px-2 py-2.5 text-right font-bold">
                      单价 / Price
                    </th>
                    <th className="w-32 py-2.5 pl-2 pr-3 text-right font-bold">
                      金额 / Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tx.items && tx.items.length > 0 ? (
                    tx.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="tabular-nums py-3 pl-3 text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-3 font-semibold text-slate-900">
                          {item.name}
                        </td>
                        <td className="tabular-nums px-2 py-3 text-right text-slate-800">
                          {item.qty}
                        </td>
                        <td className="px-2 py-3 text-center text-slate-600">
                          {item.unit}
                        </td>
                        <td className="tabular-nums px-2 py-3 text-right text-slate-700">
                          {formatRM(item.unitPrice)}
                        </td>
                        <td className="tabular-nums py-3 pl-2 pr-3 text-right font-semibold text-slate-900">
                          {formatRM(item.unitPrice * item.qty)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="tabular-nums py-3.5 pl-3 text-slate-500">
                        1
                      </td>
                      <td className="px-2 py-3.5 text-slate-900">
                        <div className="font-semibold">
                          {tx.subLabel || catLabel}
                        </div>
                        {tx.note && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {tx.note}
                          </div>
                        )}
                      </td>
                      <td className="tabular-nums px-2 py-3.5 text-right text-slate-800">
                        1
                      </td>
                      <td className="px-2 py-3.5 text-center text-slate-600">
                        —
                      </td>
                      <td className="tabular-nums px-2 py-3.5 text-right text-slate-700">
                        {formatRM(subtotal)}
                      </td>
                      <td className="tabular-nums py-3.5 pl-2 pr-3 text-right font-semibold text-slate-900">
                        {formatRM(subtotal)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Totals Summary */}
              <div className="mt-6 flex items-start justify-between gap-6">
                <div className="max-w-sm flex-1 text-[11px] text-slate-500">
                  {tx.items && tx.items.length > 0 && tx.note && (
                    <div className="mb-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-slate-600">
                      <span className="font-semibold text-slate-700">
                        备注 / Remarks:{' '}
                      </span>
                      {tx.note}
                    </div>
                  )}
                  {(settings.bankName ||
                    settings.bankAccountNumber ||
                    settings.bankAccountName) && (
                    <div className="mb-3 rounded-lg border border-[#D9DFB2] bg-[#F3F5E7] px-3 py-2 text-[11px] text-slate-700">
                      <div className="font-bold text-[#5C6423]">
                        Bank Details / 银行转账资料
                      </div>
                      <div className="mt-1 space-y-0.5">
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
                  <div className="font-semibold text-slate-700">
                    Terms &amp; Conditions / 条款说明:
                  </div>
                  <p className="mt-1 leading-relaxed">
                    1. 请在付款时注明发票号码{' '}
                    <span className="tabular-nums font-semibold text-slate-700">
                      {invoiceNumber}
                    </span>
                    。
                  </p>
                  <p className="leading-relaxed">
                    2. 货品签收后恕不退换；结清后系统将开具正式收据。
                  </p>
                </div>

                <div className="w-72 shrink-0 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Subtotal / 小计</span>
                    <span className="tabular-nums font-semibold text-slate-900">
                      {formatRM(subtotal)}
                    </span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex items-center justify-between text-[#9B6A12]">
                      <span>
                        Discount / 折扣
                        {tx.discountType === 'percent' && tx.discountValue
                          ? ` (${tx.discountValue}%)`
                          : ''}
                      </span>
                      <span className="tabular-nums font-semibold">
                        -{formatRM(discountAmount)}
                      </span>
                    </div>
                  )}
                  <div
                    className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                      isPaid
                        ? 'border-[#C8DFCA] bg-[#EEF6EF] text-[#2E6F36]'
                        : 'border-[#E5D39E] bg-[#FFFBF0] text-[#7D5610]'
                    }`}
                  >
                    <span className="text-xs font-bold">
                      TOTAL / 发票总额
                    </span>
                    <span className="tabular-nums text-lg font-bold">
                      {formatRM(tx.amount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Signature Footer */}
              <div className="mt-16 grid grid-cols-2 gap-16 text-[11px] text-slate-500">
                <div className="border-t border-slate-300 pt-2">
                  <div className="font-semibold text-slate-700">
                    {companyName}
                  </div>
                  <div>Issued By / 开票人签署</div>
                </div>
                <div className="border-t border-slate-300 pt-2 text-right">
                  <div className="font-semibold text-slate-700">{tx.party}</div>
                  <div>
                    {tx.type === 'income'
                      ? 'Received By / 客户签收'
                      : 'Confirmed By / 供应商确认'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </A4PreviewStage>
      </div>
    </div>
  );
}
