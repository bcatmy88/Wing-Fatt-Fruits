import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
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

interface ReceiptModalProps {
  tx: Transaction;
  settings: StoreSettings;
  customers: CustomerRecord[];
  lang: Language;
  onOpenInvoice?: (tx: Transaction) => void;
  onClose: () => void;
}

export function ReceiptModal({
  tx,
  settings,
  customers,
  lang,
  onOpenInvoice,
  onClose,
}: ReceiptModalProps) {
  const t = TEXT[lang];
  const reportRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const cat = getCategoryById(tx.categoryId);
  const catLabel =
    lang === 'zh' ? cat?.labelZh ?? tx.categoryId : cat?.labelEn ?? tx.categoryId;
  const isIncome = tx.type === 'income';
  const receiptNumber = tx.receiptNo || '—';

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

  const paymentLabelEnZh =
    tx.paymentMethod === 'bank'
      ? 'Bank Transfer / 转账'
      : tx.paymentMethod === 'credit'
      ? 'Credit / 赊销'
      : 'Cash / 现金';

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

  const safeReceiptTag = (tx.receiptNo || tx.date).replace(
    /[^a-zA-Z0-9_-]+/g,
    '_'
  );

  const handleSavePng = async () => {
    if (!reportRef.current) return;
    setBusy('png');
    setErrorMsg('');
    try {
      await exportElementToPng(reportRef.current, `Receipt-${safeReceiptTag}.png`);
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
      await exportElementToPdf(reportRef.current, `Receipt-${safeReceiptTag}.pdf`);
    } catch {
      setErrorMsg(lang === 'zh' ? 'PDF 生成失败' : 'Failed to generate PDF');
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    const lines = [
      `${companyName}${companySubName ? ` (${companySubName})` : ''} - ${
        isIncome ? 'OFFICIAL RECEIPT' : 'PAYMENT VOUCHER'
      }`,
      tx.receiptNo ? `${t.receiptNo}: ${tx.receiptNo}` : null,
      tx.invoiceNo ? `${t.invoiceNo}: ${tx.invoiceNo}` : null,
      `${t.dateLabel}: ${formatDisplayDate(tx.date)}`,
      tx.settledDate
        ? `${t.settledDateLabel}: ${formatDisplayDate(tx.settledDate)}`
        : null,
      `${isIncome ? t.receivedFrom : t.supplierLabel}: ${tx.party}`,
      `${t.paymentMethod}: ${paymentLabelEnZh}`,
      ...(tx.items && tx.items.length > 0
        ? tx.items.map(
            (it) =>
              `- ${it.name} ${it.qty} ${it.unit} x RM ${it.unitPrice.toFixed(
                2
              )} = ${formatRM(it.qty * it.unitPrice)}`
          )
        : [
            `- ${catLabel}${
              tx.subLabel && tx.subLabel !== catLabel ? ` - ${tx.subLabel}` : ''
            }: ${formatRM(tx.amount)}`,
          ]),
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
        {/* Top Action Header (matches InvoiceModal) */}
        <header className="no-print shrink-0 border-b border-slate-200 bg-white px-3.5 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="whitespace-nowrap text-[14px] font-bold text-slate-900 sm:text-base">
                  {isIncome
                    ? lang === 'zh'
                      ? '正式收据'
                      : 'Official Receipt'
                    : lang === 'zh'
                    ? '支出凭证'
                    : 'Payment Voucher'}
                </h2>
                <span className="whitespace-nowrap rounded-md bg-[#EEF6EF] px-2 py-0.5 text-[10px] font-bold text-[#2E6F36]">
                  {isIncome
                    ? lang === 'zh'
                      ? '已收款'
                      : 'PAID'
                    : lang === 'zh'
                    ? '已付款'
                    : 'PAID'}
                </span>
              </div>
              <p className="tabular-nums whitespace-nowrap text-xs font-medium text-slate-500">
                {receiptNumber} · {tx.party}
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

            {tx.invoiceNo && onOpenInvoice && (
              <button
                type="button"
                onClick={() => onOpenInvoice(tx)}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E5D39E] bg-[#FFFBF0] px-3 text-xs font-semibold text-[#9B6A12] hover:bg-[#FEECC8]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === 'zh' ? '查看发票' : 'View Invoice'}</span>
              </button>
            )}

            {errorMsg && (
              <span className="whitespace-nowrap text-[11px] font-medium text-[#B42336]">
                {errorMsg}
              </span>
            )}
          </div>
        </header>

        {/* Full-screen A4 Receipt Preview (matches InvoiceModal) */}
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
                  <div className="inline-block rounded-md bg-[#EEF6EF] px-3 py-1 text-[11px] font-bold tracking-widest text-[#2E6F36]">
                    {isIncome ? 'OFFICIAL RECEIPT' : 'PAYMENT VOUCHER'}
                  </div>
                  <div className="mt-2 text-lg font-bold text-slate-900">
                    {isIncome ? '正式收款收据' : '支出付款凭证'}
                  </div>
                  <div className="tabular-nums mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                    <div>
                      Receipt No / 收据号:{' '}
                      <span className="font-bold text-slate-900">
                        {receiptNumber}
                      </span>
                    </div>
                    {tx.invoiceNo && (
                      <div>
                        Invoice Ref / 发票号:{' '}
                        <span className="font-bold text-[#9B6A12]">
                          {tx.invoiceNo}
                        </span>
                      </div>
                    )}
                    <div>
                      Date / 日期:{' '}
                      <span className="font-semibold text-slate-800">
                        {formatDisplayDate(tx.settledDate || tx.date)}
                      </span>
                    </div>
                    <div>
                      Status / 状态:{' '}
                      <span className="font-bold text-[#2E6F36]">
                        {isIncome ? 'PAID / 已收款' : 'PAID / 已付款'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Received From / Payment Details Block */}
              <div className="mt-6 grid grid-cols-2 gap-6 rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-4 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {isIncome
                      ? 'RECEIVED FROM / 付款客户'
                      : 'PAID TO / 收款商家'}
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
                    PAYMENT DETAILS / 付款信息
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {paymentLabelEnZh}
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    Currency / 币别: MYR (RM)
                  </div>
                  {tx.settledDate && tx.settledDate !== tx.date && (
                    <div className="tabular-nums mt-0.5 text-slate-600">
                      Invoice Date / 原单日期: {formatDisplayDate(tx.date)}
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items Table (matches InvoiceModal 6-column structure) */}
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
                          {catLabel}
                          {tx.subLabel && tx.subLabel !== catLabel
                            ? ` · ${tx.subLabel}`
                            : ''}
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
                  <div className="font-semibold text-slate-700">
                    Acknowledgement / 收款说明:
                  </div>
                  <p className="mt-1 leading-relaxed">
                    {isIncome
                      ? '1. 兹确认已收到上述款项，感谢您的支持与惠顾。'
                      : '1. 本凭证记录上述支出款项，已按实际付款金额入账。'}
                  </p>
                  {tx.invoiceNo && (
                    <p className="leading-relaxed">
                      2. 本收据对应结清商业发票{' '}
                      <span className="tabular-nums font-semibold text-slate-700">
                        {tx.invoiceNo}
                      </span>
                      。
                    </p>
                  )}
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
                  <div className="flex items-center justify-between rounded-xl border border-[#C8DFCA] bg-[#EEF6EF] px-4 py-3 text-[#2E6F36]">
                    <span className="text-xs font-bold">
                      {isIncome ? 'TOTAL PAID / 实收总额' : 'TOTAL PAID / 实付总额'}
                    </span>
                    <span className="tabular-nums text-lg font-bold">
                      {formatRM(tx.amount)}
                    </span>
                  </div>
                </div>
              </div>

              {tx.imageDataUrl && (
                <div className="mt-6 rounded-xl border border-slate-200 p-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    ATTACHED DOCUMENT / 附件单据
                  </div>
                  <img
                    src={tx.imageDataUrl}
                    alt="Attached bill"
                    className="max-h-72 w-full rounded-lg object-contain"
                  />
                </div>
              )}

              {/* Signature Footer */}
              <div className="mt-16 grid grid-cols-2 gap-16 text-[11px] text-slate-500">
                <div className="border-t border-slate-300 pt-2">
                  <div className="font-semibold text-slate-700">
                    {companyName}
                  </div>
                  <div>Authorized Signature / 经手签署</div>
                </div>
                <div className="border-t border-slate-300 pt-2 text-right">
                  <div className="font-semibold text-slate-700">{tx.party}</div>
                  <div>
                    {isIncome
                      ? 'Customer Acknowledgement / 客户确认'
                      : 'Payee Signature / 收款签署'}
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
