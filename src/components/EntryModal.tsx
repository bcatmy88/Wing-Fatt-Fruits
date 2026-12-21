import React, { useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Building2,
  Clock,
  FileText,
  Lock,
  Minus,
  Plus,
  ReceiptText,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FRUIT_CATEGORIES,
  getCategoryById,
  normalizeCategoryId,
} from '../data/categories';
import {
  CustomerRecord,
  Language,
  PaymentMethod,
  ProductRecord,
  ProductUnit,
  Transaction,
  TransactionLineItem,
  TransactionType,
} from '../types';
import { resizeImageToDataUrl, round2 } from '../utils/accounting';
import { formatRM, TEXT } from '../utils/i18n';

interface EntryModalProps {
  mode: 'add' | 'edit';
  initialType: TransactionType;
  initialTx?: Transaction;
  defaultMethod?: PaymentMethod;
  defaultDate: string;
  products: ProductRecord[];
  customers: CustomerRecord[];
  suppliers: string[];
  lang: Language;
  onClose: () => void;
  onSave: (
    payload: Omit<Transaction, 'id' | 'createdAt'>,
    options?: { issueReceipt?: boolean; editingId?: string }
  ) => void;
}

export function EntryModal({
  mode,
  initialType,
  initialTx,
  defaultMethod = 'cash',
  defaultDate,
  products,
  customers,
  suppliers,
  lang,
  onClose,
  onSave,
}: EntryModalProps) {
  const t = TEXT[lang];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<TransactionType>(
    initialTx?.type ?? initialType
  );
  const [party, setParty] = useState(initialTx?.party ?? '');
  const [date, setDate] = useState(initialTx?.date ?? defaultDate);
  const [categoryId, setCategoryId] = useState(() => {
    if (initialTx?.categoryId) return normalizeCategoryId(initialTx.categoryId);
    return initialType === 'income' ? 'operating_revenue' : 'operating_expense';
  });
  const [subLabel, setSubLabel] = useState(initialTx?.subLabel ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialTx?.paymentMethod ?? defaultMethod
  );
  const [note, setNote] = useState(initialTx?.note ?? '');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>(
    initialTx?.discountType ?? 'amount'
  );
  const [discountInput, setDiscountInput] = useState(
    initialTx?.discountValue ? String(initialTx.discountValue) : ''
  );
  const [amountInput, setAmountInput] = useState(
    initialTx ? initialTx.amount.toFixed(2) : ''
  );
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(
    initialTx?.imageDataUrl
  );
  const [selectedItems, setSelectedItems] = useState<TransactionLineItem[]>(
    initialTx?.items ?? []
  );
  const [addingNewSupplier, setAddingNewSupplier] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  const availableCategories = FRUIT_CATEGORIES.filter((c) => c.type === type);
  const selectedCategory = getCategoryById(categoryId) ?? availableCategories[0];
  const isOperatingRevenue =
    type === 'income' && selectedCategory.id === 'operating_revenue';
  const isPurchaseStock =
    type === 'expense' && selectedCategory.id === 'purchase_stock';
  const isRetailCustomer =
    type === 'income' &&
    (!party.trim() ||
      party.trim() === '零售' ||
      party.trim() === 'Retail' ||
      party.trim() === '门市顾客');
  const allowCredit =
    (isOperatingRevenue && !isRetailCustomer) || isPurchaseStock;
  const allowDiscount = isOperatingRevenue || isPurchaseStock;

  // Unique closed customer company names from 客户档案
  const customerOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; area: string }[] = [];
    for (const c of customers) {
      if (c.status !== 'closed') continue;
      const clean = c.companyName.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      list.push({ name: clean, area: c.area.trim() });
    }
    return list;
  }, [customers]);

  const computeNetAmount = (
    items: TransactionLineItem[],
    dType: 'amount' | 'percent',
    dValRaw: string
  ): number => {
    const subtotal = items.reduce((acc, it) => acc + it.unitPrice * it.qty, 0);
    const dVal = parseFloat(dValRaw);
    if (Number.isNaN(dVal) || dVal <= 0) return round2(subtotal);
    const discountAmt =
      dType === 'percent'
        ? subtotal * (Math.min(100, dVal) / 100)
        : Math.min(subtotal, dVal);
    return round2(Math.max(0, subtotal - discountAmt));
  };

  const subtotalFromItems = useMemo(
    () => selectedItems.reduce((acc, it) => acc + it.unitPrice * it.qty, 0),
    [selectedItems]
  );

  const discountNumeric = useMemo(() => {
    const val = parseFloat(discountInput);
    return Number.isNaN(val) || val <= 0 ? 0 : val;
  }, [discountInput]);

  const discountAmountPreview = useMemo(() => {
    if (selectedItems.length === 0 || discountNumeric <= 0) return 0;
    return round2(
      discountType === 'percent'
        ? subtotalFromItems * (Math.min(100, discountNumeric) / 100)
        : Math.min(subtotalFromItems, discountNumeric)
    );
  }, [selectedItems.length, subtotalFromItems, discountType, discountNumeric]);

  const syncAmountFromItemsAndDiscount = (
    nextItems: TransactionLineItem[],
    dType: 'amount' | 'percent',
    dValRaw: string
  ) => {
    if (nextItems.length === 0) {
      setAmountInput('');
      return;
    }
    const net = computeNetAmount(nextItems, dType, dValRaw);
    setAmountInput(net > 0 ? net.toFixed(2) : '0.00');
    setErrorMsg('');
  };

  const handleAddProductItem = (productId: string) => {
    if (!productId) return;
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const unit: ProductUnit = prod.units[0] ?? 'PCS';
    setSelectedItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId === prod.id);
      const next =
        existingIdx >= 0
          ? prev.map((it, idx) =>
              idx === existingIdx ? { ...it, qty: it.qty + 1 } : it
            )
          : [
              ...prev,
              {
                productId: prod.id,
                name: prod.name,
                unit,
                unitPrice: prod.price,
                qty: 1,
              },
            ];
      syncAmountFromItemsAndDiscount(next, discountType, discountInput);
      return next;
    });
  };

  const handleUpdateItemQty = (index: number, delta: number) => {
    setSelectedItems((prev) => {
      const next = prev
        .map((it, idx) =>
          idx === index ? { ...it, qty: Math.max(0, it.qty + delta) } : it
        )
        .filter((it) => it.qty > 0);
      syncAmountFromItemsAndDiscount(next, discountType, discountInput);
      return next;
    });
  };

  const handleSetItemQtyDirect = (index: number, rawVal: string) => {
    const parsed = parseFloat(rawVal);
    const nextQty = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setSelectedItems((prev) => {
      const next = prev.map((it, idx) =>
        idx === index ? { ...it, qty: nextQty } : it
      );
      syncAmountFromItemsAndDiscount(next, discountType, discountInput);
      return next;
    });
  };

  const handleQtyBlur = (index: number) => {
    setSelectedItems((prev) => {
      const item = prev[index];
      if (!item || item.qty > 0) return prev;
      const next = prev.map((it, idx) =>
        idx === index ? { ...it, qty: 1 } : it
      );
      syncAmountFromItemsAndDiscount(next, discountType, discountInput);
      return next;
    });
  };

  const handleRemoveItem = (index: number) => {
    setSelectedItems((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      syncAmountFromItemsAndDiscount(next, discountType, discountInput);
      return next;
    });
  };

  const handleDiscountTypeChange = (nextType: 'amount' | 'percent') => {
    setDiscountType(nextType);
    if (selectedItems.length > 0) {
      syncAmountFromItemsAndDiscount(selectedItems, nextType, discountInput);
    }
  };

  const handleDiscountInputChange = (val: string) => {
    setDiscountInput(val);
    if (selectedItems.length > 0) {
      syncAmountFromItemsAndDiscount(selectedItems, discountType, val);
    }
  };

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    const nextCats = FRUIT_CATEGORIES.filter((c) => c.type === nextType);
    const first = nextCats[0];
    setCategoryId(first.id);
    setSubLabel(
      first.lockSubLabel ? (lang === 'zh' ? first.labelZh : first.labelEn) : ''
    );
    const nextAllowsCredit =
      (nextType === 'income' && first.id === 'operating_revenue') ||
      (nextType === 'expense' && first.id === 'purchase_stock');
    if (!nextAllowsCredit && paymentMethod === 'credit') {
      setPaymentMethod('cash');
    }
    if (!nextAllowsCredit) {
      setDiscountInput('');
    }
    if (nextType !== 'income' || first.id !== 'operating_revenue') {
      setSelectedItems([]);
    }
    setAddingNewSupplier(false);
    setErrorMsg('');
  };

  const handleCategoryChange = (nextId: string) => {
    setCategoryId(nextId);
    const cat = getCategoryById(nextId);
    if (cat?.lockSubLabel) {
      setSubLabel(lang === 'zh' ? cat.labelZh : cat.labelEn);
    } else if (selectedCategory?.lockSubLabel) {
      setSubLabel('');
    }
    const nextAllowsCredit =
      (type === 'income' && nextId === 'operating_revenue') ||
      (type === 'expense' && nextId === 'purchase_stock');
    if (!nextAllowsCredit && paymentMethod === 'credit') {
      setPaymentMethod('cash');
    }
    if (!nextAllowsCredit) {
      setDiscountInput('');
    }
    if (nextId !== 'operating_revenue') {
      setSelectedItems([]);
    }
    if (nextId !== 'purchase_stock') {
      setAddingNewSupplier(false);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setImageDataUrl(dataUrl);
    } catch {
      setErrorMsg(lang === 'zh' ? '图片读取失败' : 'Failed to load image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (issueReceipt = false) => {
    const rawAmount = parseFloat(amountInput);
    let finalAmount = rawAmount;

    if (selectedItems.length > 0) {
      finalAmount = computeNetAmount(selectedItems, discountType, discountInput);
    } else if (!Number.isNaN(rawAmount) && rawAmount > 0 && discountNumeric > 0) {
      const dAmt =
        discountType === 'percent'
          ? rawAmount * (Math.min(100, discountNumeric) / 100)
          : Math.min(rawAmount, discountNumeric);
      finalAmount = round2(Math.max(0, rawAmount - dAmt));
    }

    if (Number.isNaN(finalAmount) || finalAmount <= 0) {
      setErrorMsg(lang === 'zh' ? '请输入有效金额' : 'Enter a valid amount');
      return;
    }
    if (!date) {
      setErrorMsg(lang === 'zh' ? '请选择日期' : 'Please choose a date');
      return;
    }

    const autoSubLabelFromItems =
      isOperatingRevenue && selectedItems.length > 0
        ? selectedItems.length <= 2
          ? selectedItems.map((it) => it.name).join('、')
          : `${selectedItems[0].name} ${lang === 'zh' ? `等${selectedItems.length}项` : `+${selectedItems.length - 1}`}`
        : '';

    const finalSubLabel = selectedCategory.lockSubLabel
      ? lang === 'zh'
        ? selectedCategory.labelZh
        : selectedCategory.labelEn
      : subLabel.trim() ||
        autoSubLabelFromItems ||
        (lang === 'zh' ? selectedCategory.labelZh : selectedCategory.labelEn);

    onSave(
      {
        type,
        date,
        party:
          party.trim() ||
          (type === 'income'
            ? lang === 'zh'
              ? '零售'
              : 'Retail'
            : lang === 'zh'
            ? '供应商'
            : 'Supplier'),
        categoryId: selectedCategory.id,
        subLabel: finalSubLabel,
        paymentMethod,
        amount: round2(finalAmount),
        note: note.trim(),
        receiptNo: initialTx?.receiptNo,
        invoiceNo: initialTx?.invoiceNo,
        settledDate: initialTx?.settledDate,
        imageDataUrl,
        items:
          isOperatingRevenue && selectedItems.length > 0
            ? selectedItems
            : undefined,
        discountType: discountNumeric > 0 ? discountType : undefined,
        discountValue: discountNumeric > 0 ? discountNumeric : undefined,
      },
      {
        issueReceipt,
        editingId: mode === 'edit' ? initialTx?.id : undefined,
      }
    );
  };

  const modalTitle =
    mode === 'edit'
      ? t.editEntry
      : type === 'income'
      ? t.recordIncome
      : t.recordExpense;

  const isCustomParty =
    Boolean(party) && !customerOptions.some((c) => c.name === party);

  const showBillUpload = type === 'expense' || Boolean(imageDataUrl);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-[400px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Compact Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <h2 className="whitespace-nowrap text-[14px] font-semibold text-slate-900">
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable safety wrapper (fits cleanly without scrolling for typical entries) */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
          {/* Row 1: + 进账 | − 出账 */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
                type === 'income'
                  ? 'border-[#8F9A3C] bg-[#8F9A3C] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" />
              <span>{t.addIncome}</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
                type === 'expense'
                  ? 'border-[#B42336] bg-[#FDF2F3] text-[#B42336]'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Minus className="h-4 w-4 shrink-0 stroke-[2.5]" />
              <span>{t.addExpense}</span>
            </button>
          </div>

          {/* Row 2: 客户名字 (from 客户档案 on income) | 日期 */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
                {type === 'income' ? t.customerLabel : t.supplierLabel}
              </label>
              {type === 'income' ? (
                <select
                  value={party}
                  onChange={(e) => {
                    const nextParty = e.target.value;
                    setParty(nextParty);
                    const nextIsRetail =
                      !nextParty.trim() ||
                      nextParty.trim() === '零售' ||
                      nextParty.trim() === 'Retail' ||
                      nextParty.trim() === '门市顾客';
                    if (nextIsRetail && paymentMethod === 'credit') {
                      setPaymentMethod('cash');
                    }
                  }}
                  className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12px] text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
                >
                  <option value="">{t.walkInOption}</option>
                  {isCustomParty && <option value={party}>{party}</option>}
                  {customerOptions.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                      {c.area ? ` (${c.area})` : ''}
                    </option>
                  ))}
                </select>
              ) : isPurchaseStock && !addingNewSupplier ? (
                <select
                  value={party}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setParty('');
                      setAddingNewSupplier(true);
                    } else {
                      setParty(e.target.value);
                    }
                  }}
                  className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12px] text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
                >
                  <option value="">{t.selectSupplierOption}</option>
                  {party && !suppliers.includes(party) && (
                    <option value={party}>{party}</option>
                  )}
                  {suppliers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="__ADD_NEW__">{t.addNewSupplier}</option>
                </select>
              ) : isPurchaseStock && addingNewSupplier ? (
                <div className="flex h-9.5 items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={party}
                    onChange={(e) => setParty(e.target.value)}
                    placeholder={t.newSupplierPlaceholder}
                    className="h-full w-full min-w-0 rounded-xl border border-[#8F9A3C] bg-white px-2.5 text-[12px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setAddingNewSupplier(false)}
                    aria-label={t.cancel}
                    className="flex h-9 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <input
                  type="text"
                  value={party}
                  onChange={(e) => setParty(e.target.value)}
                  placeholder={t.supplierLabel}
                  className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12px] text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              )}
            </div>
            <div>
              <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
                {t.dateLabel}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="tabular-nums h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2 text-[12px] text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>
          </div>

          {/* Row 3: 分类标记 | 选择产品 (if 营业收入) or subLabel */}
          <div>
            <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
              {t.categoryLabel}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedCategory.id}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {lang === 'zh' ? cat.labelZh : cat.labelEn}
                  </option>
                ))}
              </select>

              {isOperatingRevenue ? (
                <select
                  value=""
                  onChange={(e) => handleAddProductItem(e.target.value)}
                  className="h-9.5 w-full rounded-xl border border-[#D9DFB2] bg-[#F3F5E7] px-2 text-[12px] font-medium text-[#5C6423] focus:border-[#8F9A3C] focus:outline-none"
                >
                  <option value="">{t.selectProductPlaceholder}</option>
                  {products.map((prod) => {
                    const unit = prod.units[0] ?? 'PCS';
                    return (
                      <option key={prod.id} value={prod.id}>
                        {prod.name} · {unit} (RM {prod.price.toFixed(2)})
                      </option>
                    );
                  })}
                </select>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={
                      selectedCategory.lockSubLabel
                        ? lang === 'zh'
                          ? selectedCategory.labelZh
                          : selectedCategory.labelEn
                        : subLabel
                    }
                    disabled={selectedCategory.lockSubLabel}
                    onChange={(e) => setSubLabel(e.target.value)}
                    placeholder={
                      lang === 'zh'
                        ? selectedCategory.subPlaceholderZh
                        : selectedCategory.subPlaceholderEn
                    }
                    className={`h-9.5 w-full rounded-xl border border-slate-200 px-2.5 text-[12px] placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none ${
                      selectedCategory.lockSubLabel
                        ? 'bg-slate-50 pr-7 text-slate-500'
                        : 'bg-white text-slate-900'
                    }`}
                  />
                  {selectedCategory.lockSubLabel && (
                    <Lock className="absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Row 4: 付款方式 -> 现金 | 转账 (| 赊销 strictly for 营业收入 & 买货) */}
          <div>
            <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
              {t.paymentMethod}
            </label>
            <div
              className={`grid gap-2 ${
                allowCredit ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`flex h-9.5 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 text-[12px] font-semibold transition-colors ${
                  paymentMethod === 'cash'
                    ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Banknote className="h-3.5 w-3.5 shrink-0" />
                <span>{t.cash}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('bank')}
                className={`flex h-9.5 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 text-[12px] font-semibold transition-colors ${
                  paymentMethod === 'bank'
                    ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t.bankTransfer}</span>
              </button>
              {allowCredit && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod('credit')}
                  className={`flex h-9.5 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 text-[12px] font-semibold transition-colors ${
                    paymentMethod === 'credit'
                      ? 'border-[#E5B85B] bg-[#FFF7E6] text-[#9B6A12]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.creditSale}</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 5: 已选产品 (above 备注 & 金额, NO inner scroll, spacious readable rows) */}
          {isOperatingRevenue && selectedItems.length > 0 && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="whitespace-nowrap text-[11px] font-medium text-slate-500">
                  {t.selectedProductsLabel} ({selectedItems.length})
                </label>
                {discountAmountPreview > 0 && (
                  <span className="tabular-nums whitespace-nowrap text-[11px] font-medium text-[#9B6A12]">
                    -{formatRM(discountAmountPreview)}
                  </span>
                )}
              </div>
              <ul className="space-y-1.5">
                {selectedItems.map((item, idx) => {
                  const lineTotal = item.unitPrice * item.qty;
                  return (
                    <li
                      key={`${item.productId}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="whitespace-nowrap text-[13px] font-semibold text-slate-900">
                          {item.name}
                          <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                            · {item.unit}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="tabular-nums whitespace-nowrap text-[12px] font-bold text-[#2E6F36]">
                            {formatRM(lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-[#FDF2F3] hover:text-[#B42336]"
                            aria-label={t.delete}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="tabular-nums whitespace-nowrap text-[11px] text-slate-500">
                          {formatRM(item.unitPrice)} / {item.unit}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQty(idx, -1)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            inputMode="decimal"
                            value={item.qty === 0 ? '' : String(item.qty)}
                            onChange={(e) =>
                              handleSetItemQtyDirect(idx, e.target.value)
                            }
                            onBlur={() => handleQtyBlur(idx)}
                            aria-label="Quantity"
                            className="tabular-nums h-6 w-11 rounded-md border border-slate-200 bg-white px-1 text-center text-[12px] font-semibold text-slate-900 focus:border-[#8F9A3C] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQty(idx, 1)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Row 6: 折扣 (strictly for 营业收入 & 买货) | 金额 (RM) */}
          <div className={allowDiscount ? 'grid grid-cols-2 gap-2' : ''}>
            {allowDiscount && (
              <div>
                <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
                  {t.discountLabel}
                </label>
                <div className="flex h-9.5 overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#8F9A3C]">
                  <div className="flex shrink-0 border-r border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('amount')}
                      className={`px-2 text-[11px] font-semibold transition-colors ${
                        discountType === 'amount'
                          ? 'bg-[#8F9A3C] text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      RM
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('percent')}
                      className={`px-2 text-[11px] font-semibold transition-colors ${
                        discountType === 'percent'
                          ? 'bg-[#8F9A3C] text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={discountType === 'percent' ? '100' : undefined}
                    inputMode="decimal"
                    value={discountInput}
                    onChange={(e) => handleDiscountInputChange(e.target.value)}
                    placeholder="0"
                    className="tabular-nums w-full min-w-0 bg-transparent px-2 text-[12px] font-medium text-slate-900 placeholder:text-slate-300 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
                {t.amountLabel}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="0.00"
                className="tabular-nums h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[14px] font-semibold text-slate-900 placeholder:text-slate-300 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>
          </div>

          {/* Row 7: 备注 */}
          <div>
            <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
              {t.noteLabel}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.notePlaceholder}
              className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12px] text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
            />
          </div>

          {/* Row 8: 账单图片 (选填) — Expense only (or editing item with photo) */}
          {showBillUpload && (
            <div>
              <label className="mb-0.5 block whitespace-nowrap text-[11px] font-medium text-slate-500">
                {t.billImageLabel}
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImagePick}
              />
              {imageDataUrl ? (
                <div className="flex h-10 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5">
                  <div className="flex items-center gap-2">
                    <img
                      src={imageDataUrl}
                      alt="Receipt attachment"
                      className="h-7 w-7 shrink-0 rounded-md object-cover"
                    />
                    <span className="whitespace-nowrap text-[12px] font-medium text-slate-700">
                      {lang === 'zh' ? '已附单据照片' : 'Photo attached'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImageDataUrl(undefined)}
                    className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-medium text-[#B42336] hover:bg-[#FDF2F3]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.removeImage}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 text-[12px] font-medium text-slate-600 transition-colors hover:border-[#8F9A3C] hover:bg-[#F3F5E7] hover:text-[#5C6423]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[#8F9A3C]" />
                  <span>
                    {uploading
                      ? lang === 'zh'
                        ? '处理中...'
                        : 'Loading...'
                      : t.uploadImage}
                  </span>
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="whitespace-nowrap text-[11px] font-medium text-[#B42336]">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Compact Footer Buttons */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 shrink-0 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="h-9 shrink-0 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-slate-800"
          >
            {t.save}
          </button>
          {type === 'income' && (
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              className={`flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3.5 text-[12px] font-semibold transition-colors ${
                paymentMethod === 'credit'
                  ? 'bg-[#9B6A12] text-white hover:bg-[#82580E]'
                  : 'bg-[#8F9A3C] text-white hover:bg-[#7A8430]'
              }`}
            >
              {paymentMethod === 'credit' ? (
                <>
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.issueInvoice}</span>
                </>
              ) : (
                <>
                  <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.issueReceipt}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
