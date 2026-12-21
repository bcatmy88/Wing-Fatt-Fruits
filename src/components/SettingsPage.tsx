import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Moon, Save, Sun, Trash2, Upload } from 'lucide-react';
import { Language, StoreSettings, ThemeMode } from '../types';
import { resizeImageToDataUrl } from '../utils/accounting';
import { TEXT } from '../utils/i18n';

interface SettingsPageProps {
  settings: StoreSettings;
  theme: ThemeMode;
  lang: Language;
  onChangeTheme: (theme: ThemeMode) => void;
  onSave: (next: StoreSettings) => void;
}

export function SettingsPage({
  settings,
  theme,
  lang,
  onChangeTheme,
  onSave,
}: SettingsPageProps) {
  const t = TEXT[lang];
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [storeNameZh, setStoreNameZh] = useState(settings.storeNameZh);
  const [storeNameEn, setStoreNameEn] = useState(settings.storeNameEn);
  const [address, setAddress] = useState(settings.address ?? '');
  const [ssmNumber, setSsmNumber] = useState(settings.ssmNumber ?? '');
  const [phone, setPhone] = useState(settings.phone ?? '');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(
    settings.logoDataUrl
  );
  const [bankName, setBankName] = useState(settings.bankName ?? '');
  const [bankAccountNumber, setBankAccountNumber] = useState(
    settings.bankAccountNumber ?? ''
  );
  const [bankAccountName, setBankAccountName] = useState(
    settings.bankAccountName ?? ''
  );
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setStoreNameZh(settings.storeNameZh);
    setStoreNameEn(settings.storeNameEn);
    setAddress(settings.address ?? '');
    setSsmNumber(settings.ssmNumber ?? '');
    setPhone(settings.phone ?? '');
    setLogoDataUrl(settings.logoDataUrl);
    setBankName(settings.bankName ?? '');
    setBankAccountNumber(settings.bankAccountNumber ?? '');
    setBankAccountName(settings.bankAccountName ?? '');
  }, [settings]);

  const handleLogoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 320);
      setLogoDataUrl(dataUrl);
    } catch {
      // Ignore invalid image
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      storeNameZh: storeNameZh.trim() || '鲜果记账',
      storeNameEn: storeNameEn.trim() || 'FruitLedger',
      address: address.trim(),
      ssmNumber: ssmNumber.trim(),
      phone: phone.trim(),
      logoDataUrl,
      bankName: bankName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankAccountName: bankAccountName.trim(),
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Appearance Card (Light / Dark Mode) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="whitespace-nowrap text-base font-semibold text-slate-900">
          {t.appearanceTitle}
        </h2>

        <div className="mt-3.5 grid grid-cols-2 gap-3">
          {/* Light Mode Option */}
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`group flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-all ${
              theme === 'light'
                ? 'border-[#8F9A3C] bg-[#F3F5E7]'
                : 'border-slate-200 bg-white hover:border-[#D9DFB2]'
            }`}
          >
            {/* Mini fixed light preview */}
            <div className="theme-swatch-light w-full border-b border-slate-200/80 p-2.5">
              <div className="h-2.5 w-full rounded-t bg-[#8F9A3C]" />
              <div className="mt-2 space-y-1.5 px-1">
                <div className="flex gap-1.5">
                  <div className="h-5 flex-1 rounded bg-white shadow-xs" />
                  <div className="h-5 flex-1 rounded bg-white shadow-xs" />
                </div>
                <div className="h-2.5 w-3/4 rounded bg-slate-200" />
                <div className="h-2.5 w-1/2 rounded bg-slate-200/70" />
              </div>
            </div>
            <div className="flex w-full items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    theme === 'light'
                      ? 'bg-[#8F9A3C] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Sun className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="whitespace-nowrap text-[13px] font-semibold text-slate-900">
                    {t.lightMode}
                  </div>
                  <div className="mt-0.5 hidden whitespace-nowrap text-[11px] text-slate-500 sm:block">
                    {t.lightModeDesc}
                  </div>
                </div>
              </div>
              {theme === 'light' && (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8F9A3C] text-white">
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}
            </div>
          </button>

          {/* Dark Mode Option */}
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`group flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-all ${
              theme === 'dark'
                ? 'border-[#8F9A3C] bg-[#F3F5E7]'
                : 'border-slate-200 bg-white hover:border-[#D9DFB2]'
            }`}
          >
            {/* Mini fixed warm olive-charcoal preview */}
            <div className="theme-swatch-dark w-full border-b border-slate-200/80 p-2.5">
              <div className="theme-swatch-dark-bar h-2.5 w-full rounded-t" />
              <div className="mt-2 space-y-1.5 px-1">
                <div className="flex gap-1.5">
                  <div className="theme-swatch-dark-card h-5 flex-1 rounded" />
                  <div className="theme-swatch-dark-card h-5 flex-1 rounded" />
                </div>
                <div className="theme-swatch-dark-line h-2.5 w-3/4 rounded" />
                <div className="theme-swatch-dark-line-dim h-2.5 w-1/2 rounded" />
              </div>
            </div>
            <div className="flex w-full items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    theme === 'dark'
                      ? 'bg-[#8F9A3C] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Moon className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="whitespace-nowrap text-[13px] font-semibold text-slate-900">
                    {t.darkMode}
                  </div>
                  <div className="mt-0.5 hidden whitespace-nowrap text-[11px] text-slate-500 sm:block">
                    {t.darkModeDesc}
                  </div>
                </div>
              </div>
              {theme === 'dark' && (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8F9A3C] text-white">
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}
            </div>
          </button>
        </div>
      </section>

      {/* Company Profile Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="whitespace-nowrap text-base font-semibold text-slate-900">
          {t.companyInfoTitle}
        </h2>

        <div className="mt-4 space-y-4">
          {/* Logo Upload */}
          <div>
            <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
              {lang === 'zh' ? '公司 Logo (选填，显示于 A4 报表)' : 'Company Logo (Optional)'}
            </label>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleLogoPick}
            />
            <div className="flex items-center gap-3">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="Company logo"
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#8F9A3C] text-lg font-bold text-white">
                  {(storeNameEn || storeNameZh || 'F').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>{lang === 'zh' ? '上传 Logo' : 'Upload Logo'}</span>
                </button>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl(undefined)}
                    className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-medium text-[#B42336] hover:bg-[#FDF2F3]"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.removeImage}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                {t.companyNameZhLabel}
              </label>
              <input
                type="text"
                value={storeNameZh}
                onChange={(e) => setStoreNameZh(e.target.value)}
                placeholder="鲜果记账"
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                {t.companyNameEnLabel}
              </label>
              <input
                type="text"
                value={storeNameEn}
                onChange={(e) => setStoreNameEn(e.target.value)}
                placeholder="FruitLedger Sdn Bhd"
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                {t.ssmNumberLabel}
              </label>
              <input
                type="text"
                value={ssmNumber}
                onChange={(e) => setSsmNumber(e.target.value)}
                placeholder={t.ssmNumberPlaceholder}
                className="tabular-nums min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                {lang === 'zh' ? '联系电话' : 'Phone / Tel'}
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+60123456789"
                className="tabular-nums min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
              {t.companyAddressLabel}
            </label>
            <textarea
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t.companyAddressPlaceholder}
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
            />
          </div>

          {/* Company Bank Details Subsection */}
          <div className="border-t border-slate-200 pt-4">
            <h3 className="mb-3 whitespace-nowrap text-sm font-semibold text-slate-800">
              {lang === 'zh' ? '公司银行资料' : 'Company Bank Details'}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {lang === 'zh' ? '银行名称' : 'Bank Name'}
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder={lang === 'zh' ? '例：Maybank / Public Bank' : 'e.g. Maybank / Public Bank'}
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                  {lang === 'zh' ? '账户号码' : 'Account Number'}
                </label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder={lang === 'zh' ? '例：5140 1234 5678' : 'e.g. 5140 1234 5678'}
                  className="tabular-nums min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block whitespace-nowrap text-xs font-medium text-slate-600">
                {lang === 'zh' ? '公司名称' : 'Account Holder / Company Name'}
              </label>
              <input
                type="text"
                value={bankAccountName}
                onChange={(e) => setBankAccountName(e.target.value)}
                placeholder={lang === 'zh' ? '例：WING FATT FRUITS SDN BHD' : 'e.g. WING FATT FRUITS SDN BHD'}
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Save Row */}
      <div className="flex items-center justify-end gap-3">
        {savedToast && (
          <div className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#2E6F36]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{t.savedSuccess}</span>
          </div>
        )}
        <button
          type="submit"
          className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430]"
        >
          <Save className="h-4 w-4 shrink-0" />
          <span className="whitespace-nowrap">{t.saveSettings}</span>
        </button>
      </div>
    </form>
  );
}
