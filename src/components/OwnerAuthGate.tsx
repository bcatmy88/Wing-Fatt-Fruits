import { FormEvent, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { Language } from '../types';
import { apiUrl } from '../utils/api';
import { saveStoredAuthSession } from '../utils/auth';

interface OwnerAuthGateProps {
  lang: Language;
  missingSecret: boolean;
  initialError?: string;
  onAuthenticated: (token: string, expiresAt: number) => void;
  onViewMarketPrices: () => void;
}

export function OwnerAuthGate({
  lang,
  missingSecret,
  initialError = '',
  onAuthenticated,
  onViewMarketPrices,
}: OwnerAuthGateProps) {
  const zh = lang === 'zh';
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);
  const [serverMissingSecret, setServerMissingSecret] = useState(missingSecret);

  const isMissingSecret = missingSecret || serverMissingSecret;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isMissingSecret) {
      setErrorMsg(
        zh
          ? '服务器尚未设定 ADS_ADMIN_PASSWORD，请先到 Secrets 设定'
          : 'ADS_ADMIN_PASSWORD is not set in server Secrets'
      );
      return;
    }
    if (!password) {
      setErrorMsg(zh ? '请输入密码' : 'Please enter password');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const resp = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, rememberMe: true }),
      });
      const json = (await resp.json()) as {
        token?: string;
        expiresAt?: number;
        error?: string;
        errorCode?: string;
        missingSecret?: boolean;
      };
      if (json.missingSecret || json.errorCode === 'PASSWORD_NOT_CONFIGURED') {
        setServerMissingSecret(true);
      }
      if (!resp.ok || !json.token || !json.expiresAt) {
        setErrorMsg(
          json.error || (zh ? '登录失败，请重试' : 'Sign in failed, try again')
        );
        return;
      }
      saveStoredAuthSession(json.token, json.expiresAt);
      setPassword('');
      setErrorMsg('');
      onAuthenticated(json.token, json.expiresAt);
    } catch {
      setErrorMsg(
        zh
          ? '无法连接服务器，请检查网络后再登录'
          : 'Cannot reach server, check network and try again'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto mt-3 max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-col items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F5E7] text-[#5C6423]">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-3.5 text-[17px] font-bold text-slate-900">
          {zh ? '请先登录查看店铺资料' : 'Sign in to access store data'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
          {zh
            ? '客户、记账、欠款、产品、备份、设定与广告需登录后访问；同一部手机登录状态保持 30 天，无网络时仍可打开本机账目。'
            : 'Customers, accounting, debts, products, backup, settings, and ads require login. Session stays unlocked on this phone for 30 days (including offline).'}
        </p>
      </div>

      {isMissingSecret && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#F0C9CF] bg-[#FDF2F3] px-3.5 py-2.5 text-xs font-medium text-[#B42336]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {zh
              ? '服务器尚未设定 ADS_ADMIN_PASSWORD，已拒绝登录。请先前往服务器 Secrets 设定访问密码。'
              : 'ADS_ADMIN_PASSWORD is not configured in server Secrets. Login is disabled until configured.'}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
        <div>
          <label
            htmlFor="owner-auth-password"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            {zh ? '管理密码' : 'Owner Password'}
          </label>
          <div className="relative flex items-center">
            <input
              id="owner-auth-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              disabled={isMissingSecret || submitting}
              autoComplete="current-password"
              placeholder={zh ? '请输入管理密码' : 'Enter password'}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#8F9A3C] focus:outline-none disabled:opacity-55"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword
                  ? zh
                    ? '隐藏密码'
                    : 'Hide password'
                  : zh
                  ? '显示密码'
                  : 'Show password'
              }
              className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-[#F0C9CF] bg-[#FDF2F3] px-3 py-2 text-xs font-medium text-[#B42336]">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={isMissingSecret || submitting}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#8F9A3C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#7A8430] disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>
            {zh ? '登录解锁（保持 30 天）' : 'Sign In (Keep 30 Days)'}
          </span>
        </button>
      </form>

      <div className="mt-4 border-t border-slate-100 pt-3.5">
        <button
          type="button"
          onClick={onViewMarketPrices}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          <TrendingUp className="h-4 w-4 text-[#8F9A3C]" />
          <span>
            {zh ? '先查看每日行情（免登录）' : 'View Market Prices (No login)'}
          </span>
        </button>
      </div>
    </section>
  );
}
