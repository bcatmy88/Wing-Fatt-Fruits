import React, { useMemo, useState } from 'react';
import {
  Package,
  Pencil,
  Plus,
  PlusCircle,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_UNITS } from '../data/categories';
import { Language, ProductRecord, ProductUnit } from '../types';
import { formatRM, TEXT } from '../utils/i18n';

interface ProductsPageProps {
  products: ProductRecord[];
  lang: Language;
  onAddProduct: (payload: Omit<ProductRecord, 'id' | 'createdAt' | 'createdDate'>) => void;
  onUpdateProduct: (
    id: string,
    patch: Partial<Omit<ProductRecord, 'id' | 'createdAt' | 'createdDate'>>
  ) => void;
  onDeleteProduct: (id: string) => void;
}

export function ProductsPage({
  products,
  lang,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}: ProductsPageProps) {
  const t = TEXT[lang];
  const todayIso = new Date().toISOString().slice(0, 10);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<
    null | { kind: 'add' } | { kind: 'edit'; product: ProductRecord }
  >(null);

  const [name, setName] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<ProductUnit>('KG');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');

  const totalFruits = products.length;
  const addedToday = useMemo(
    () => products.filter((p) => p.createdDate === todayIso).length,
    [products, todayIso]
  );

  const sortedProducts = useMemo(
    () => [...products].sort((a, b) => b.createdAt - a.createdAt),
    [products]
  );

  const openAddModal = () => {
    setName('');
    setPriceInput('');
    setSelectedUnit('KG');
    setNote('');
    setFormError('');
    setModalMode({ kind: 'add' });
  };

  const openEditModal = (product: ProductRecord) => {
    setName(product.name);
    setPriceInput(product.price.toFixed(2));
    setSelectedUnit(product.units[0] ?? 'KG');
    setNote(product.note ?? '');
    setFormError('');
    setModalMode({ kind: 'edit', product });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = parseFloat(priceInput);
    if (!name.trim()) {
      setFormError(
        lang === 'zh' ? '请输入产品名称' : 'Please enter product name'
      );
      return;
    }
    if (Number.isNaN(numericPrice) || numericPrice <= 0) {
      setFormError(
        lang === 'zh' ? '请输入有效价钱' : 'Please enter a valid price'
      );
      return;
    }
    if (modalMode?.kind === 'edit') {
      onUpdateProduct(modalMode.product.id, {
        name: name.trim(),
        price: Math.round(numericPrice * 100) / 100,
        units: [selectedUnit],
        note: note.trim() || undefined,
      });
    } else {
      onAddProduct({
        name: name.trim(),
        price: Math.round(numericPrice * 100) / 100,
        units: [selectedUnit],
        note: note.trim() || undefined,
      });
    }
    setModalMode(null);
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Top Row: Two 50% width KPI columns — 总水果类 & 今日新增 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{t.totalFruitTypes}</span>
          </div>
          <div className="tabular-nums mt-1.5 flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {totalFruits}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {lang === 'zh' ? '种' : 'items'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-500">
            <PlusCircle className="h-4 w-4 shrink-0 text-[#8F9A3C]" />
            <span>{t.addedToday}</span>
          </div>
          <div className="tabular-nums mt-1.5 flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-2xl font-bold text-[#8F9A3C] sm:text-3xl">
              {addedToday}
            </span>
            <span className="text-xs font-medium text-[#8F9A3C]/80">
              {lang === 'zh' ? '种' : 'items'}
            </span>
          </div>
        </div>
      </div>

      {/* Product List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {sortedProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="whitespace-nowrap text-[13px] font-medium text-slate-500">
              {t.emptyProducts}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sortedProducts.map((product) => {
              const isConfirmingDelete = pendingDeleteId === product.id;
              return (
                <li
                  key={product.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="whitespace-nowrap text-[14px] font-semibold text-slate-900 sm:text-[15px]">
                        {product.name}
                      </span>
                      <span className="tabular-nums whitespace-nowrap text-[13px] font-bold text-[#5C6423] sm:text-sm">
                        {formatRM(product.price)} / {product.units[0] ?? 'PCS'}
                      </span>
                    </div>
                    {product.note && (
                      <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 sm:text-xs">
                        {product.note}
                      </div>
                    )}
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
                            onDeleteProduct(product.id);
                            setPendingDeleteId(null);
                          }}
                          className="min-h-[30px] whitespace-nowrap rounded-lg bg-[#B42336] px-2 text-[11px] font-semibold text-white hover:bg-[#991D2D]"
                        >
                          {t.delete}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(product)}
                          aria-label={t.editProduct}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#D9DFB2] hover:bg-[#F3F5E7] hover:text-[#5C6423]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(product.id)}
                          aria-label={t.delete}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#F0C9CF] hover:bg-[#FDF2F3] hover:text-[#B42336]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Floating Sticky Add Product Circular + Button (Bottom-Right) */}
      <button
        type="button"
        onClick={openAddModal}
        aria-label={t.addProduct}
        className="fixed bottom-6 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#8F9A3C] text-white shadow-lg transition-colors hover:bg-[#7A8430] active:scale-95"
      >
        <Plus className="h-6 w-6 stroke-[2.5]" />
      </button>

      {/* Add / Edit Product Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="whitespace-nowrap text-[15px] font-semibold text-slate-900">
                {modalMode.kind === 'edit' ? t.editProduct : t.addProduct}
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

            <div className="space-y-3.5 px-5 py-4">
              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.productNameField}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError('');
                  }}
                  placeholder={t.productNamePlaceholder}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.productPriceField}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(e) => {
                    setPriceInput(e.target.value);
                    setFormError('');
                  }}
                  placeholder="0.00"
                  className="tabular-nums h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-300 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.productUnitsField}
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {PRODUCT_UNITS.map((unit) => {
                    const active = selectedUnit === unit;
                    return (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setSelectedUnit(unit)}
                        className={`min-h-[40px] whitespace-nowrap rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#8F9A3C] bg-[#8F9A3C] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {unit}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {t.productNoteField}
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.productNotePlaceholder}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              {formError && (
                <p className="whitespace-nowrap text-xs font-medium text-[#B42336]">
                  {formError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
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
          </form>
        </div>
      )}
    </div>
  );
}
