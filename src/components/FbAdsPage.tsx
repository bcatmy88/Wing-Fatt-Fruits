import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  Language,
  MetaAdItem,
  MetaAdsDashboardResponse,
  MetaDatePreset,
} from '../types';
import { apiUrl } from '../utils/api';

interface FbAdsPageProps {
  lang: Language;
}

type MainTab = 'overview' | 'ads' | 'trends' | 'placements';
type AdFilter = 'all' | 'seeding' | 'sales' | 'active' | 'paused';
type TrendMetric = 'spend' | 'thruPlay' | 'waConv' | 'clicks' | 'impressions';

const HIDDEN_ADS_KEY = 'fruitledger_fb_ads_hidden_v1';
const ADS_SESSION_KEY = 'fruitledger_ads_session_v1';

interface StoredAdsSession {
  token: string;
  expiresAt: number;
}

function loadStoredSession(): string {
  try {
    const rawLocal = localStorage.getItem(ADS_SESSION_KEY);
    const rawSession = sessionStorage.getItem(ADS_SESSION_KEY);
    const raw = rawLocal || rawSession;
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Partial<StoredAdsSession>;
    if (
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      localStorage.removeItem(ADS_SESSION_KEY);
      sessionStorage.removeItem(ADS_SESSION_KEY);
      return '';
    }
    return parsed.token;
  } catch {
    return '';
  }
}

function saveStoredSession(
  token: string,
  expiresAt: number,
  rememberMe: boolean
): void {
  try {
    const payload = JSON.stringify({ token, expiresAt });
    if (rememberMe) {
      localStorage.setItem(ADS_SESSION_KEY, payload);
      sessionStorage.removeItem(ADS_SESSION_KEY);
    } else {
      sessionStorage.setItem(ADS_SESSION_KEY, payload);
      localStorage.removeItem(ADS_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function clearStoredSession(): void {
  try {
    localStorage.removeItem(ADS_SESSION_KEY);
    sessionStorage.removeItem(ADS_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function getMalaysiaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function formatDateSlash(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return '-- / -- / ----';
  const [y, m, d] = isoDate.split('-');
  return `${d} / ${m} / ${y}`;
}

function formatShortDate(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [, m, d] = isoDate.split('-');
  return `${m}/${d}`;
}

function currencyPrefix(code: string): string {
  return code === 'MYR' || !code ? 'RM' : code;
}

function formatMoney(value: number, currency: string): string {
  const p = currencyPrefix(currency);
  const abs = Math.abs(value).toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `-${p} ${abs}` : `${p} ${abs}`;
}

function formatInt(value: number): string {
  return Math.round(value).toLocaleString('en-MY');
}

function formatPct(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

function loadHiddenAds(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_ADS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveHiddenAds(ids: Set<string>): void {
  try {
    localStorage.setItem(HIDDEN_ADS_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage errors
  }
}

function computePresetRange(preset: MetaDatePreset): { since: string; until: string } {
  const today = getMalaysiaToday();
  if (preset === 'yesterday') {
    const y = shiftIsoDate(today, -1);
    return { since: y, until: y };
  }
  if (preset === 'last_7d') {
    return { since: shiftIsoDate(today, -6), until: today };
  }
  if (preset === 'this_month') {
    return { since: `${today.slice(0, 7)}-01`, until: today };
  }
  if (preset === 'last_30d') {
    return { since: shiftIsoDate(today, -29), until: today };
  }
  return { since: today, until: today };
}

function deltaPct(curr: number, prev: number): number | null {
  if (prev <= 0 && curr <= 0) return null;
  if (prev <= 0) return 100;
  return ((curr - prev) / prev) * 100;
}

export function FbAdsPage({ lang }: FbAdsPageProps) {
  const zh = lang === 'zh';
  const noDataLabel = zh ? '无数据' : 'N/A';

  const initialToday = useMemo(() => getMalaysiaToday(), []);
  const [preset, setPreset] = useState<MetaDatePreset>('today');
  const [since, setSince] = useState(initialToday);
  const [until, setUntil] = useState(initialToday);
  const [activeTab, setActiveTab] = useState<MainTab>('overview');

  // Ads tab state
  const [adFilter, setAdFilter] = useState<AdFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => loadHiddenAds());
  const [expandedAdIds, setExpandedAdIds] = useState<Set<string>>(() => new Set());

  // Trends tab state
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('spend');
  const [selectedTrendDate, setSelectedTrendDate] = useState<string | null>(null);

  // Auth state (token persisted 30d in localStorage if Remember me ticked, else sessionStorage)
  const [authToken, setAuthToken] = useState<string>(() => loadStoredSession());
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Data state
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState<MetaAdsDashboardResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const checkAuthStatus = useCallback(async (tokenToCheck: string) => {
    try {
      const headers: Record<string, string> = {};
      if (tokenToCheck) {
        headers['Authorization'] = `Bearer ${tokenToCheck}`;
      }
      const resp = await fetch(apiUrl('/api/auth/status'), { headers });
      const json = (await resp.json()) as {
        needsSetup?: boolean;
        authenticated?: boolean;
      };
      setNeedsSetup(Boolean(json.needsSetup));
      if (json.authenticated && tokenToCheck) {
        setAuthenticated(true);
      } else {
        setAuthenticated(false);
        if (tokenToCheck) {
          clearStoredSession();
          setAuthToken('');
        }
      }
    } catch {
      setAuthError(
        zh ? '无法连接服务器，请检查网络' : 'Cannot reach server, check network'
      );
    } finally {
      setAuthReady(true);
    }
  }, [zh]);

  useEffect(() => {
    checkAuthStatus(authToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [accountMenuOpen]);

  const loadAds = useCallback(async () => {
    if (!authenticated || !authToken) return;
    setLoading(true);
    setErrorCode('');
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (preset === 'maximum') {
        params.set('datePreset', 'maximum');
      } else {
        params.set('since', since);
        params.set('until', until);
      }
      const resp = await fetch(apiUrl(`/api/fb-ads?${params.toString()}`), {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const json = (await resp.json()) as Partial<MetaAdsDashboardResponse> & {
        errorCode?: string;
        error?: string;
        needsSetup?: boolean;
      };
      if (resp.status === 401 && json.errorCode !== 'TOKEN_EXPIRED') {
        clearStoredSession();
        setAuthToken('');
        setAuthenticated(false);
        setNeedsSetup(Boolean(json.needsSetup));
        setData(null);
        setAuthError(
          json.needsSetup
            ? zh
              ? '请先设置访问密码'
              : 'Please set an access password'
            : zh
            ? '登录已过期，请重新登录'
            : 'Session expired, please sign in again'
        );
        return;
      }
      if (!resp.ok) {
        setErrorCode(json.errorCode || 'API_ERROR');
        setErrorMsg(
          json.errorCode === 'TOKEN_EXPIRED'
            ? 'Token 已过期，请更换'
            : json.error || (zh ? '读取广告数据失败' : 'Failed to load ad data')
        );
        return;
      }
      const next = json as MetaAdsDashboardResponse;
      setData(next);
      if (preset === 'maximum' && next.range?.since && next.range?.until) {
        setSince(next.range.since);
        setUntil(next.range.until);
      }
    } catch {
      setErrorCode('NETWORK_ERROR');
      setErrorMsg(zh ? '网络错误，请重试' : 'Network error, please retry');
    } finally {
      setLoading(false);
    }
  }, [authenticated, authToken, preset, since, until, zh]);

  useEffect(() => {
    if (authenticated && authToken) {
      loadAds();
    }
  }, [authenticated, authToken, loadAds]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const pwd = passwordInput;
    if (needsSetup && pwd.trim().length < 6) {
      setAuthError(
        zh ? '密码至少需要 6 个字符' : 'Password must be at least 6 characters'
      );
      return;
    }
    if (!pwd) {
      setAuthError(zh ? '请输入密码' : 'Please enter password');
      return;
    }
    setAuthSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwd, rememberMe }),
      });
      const json = (await resp.json()) as {
        token?: string;
        expiresAt?: number;
        error?: string;
        needsSetup?: boolean;
      };
      if (!resp.ok || !json.token || !json.expiresAt) {
        if (json.needsSetup) setNeedsSetup(true);
        setAuthError(
          json.error || (zh ? '登录失败，请重试' : 'Sign in failed, try again')
        );
        return;
      }
      saveStoredSession(json.token, json.expiresAt, rememberMe);
      setAuthToken(json.token);
      setNeedsSetup(false);
      setAuthenticated(true);
      setPasswordInput('');
      setAuthError('');
    } catch {
      setAuthError(zh ? '网络错误，请重试' : 'Network error, please retry');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    try {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
    } catch {
      // ignore network error during sign out
    }
    clearStoredSession();
    setAuthToken('');
    setAuthenticated(false);
    setData(null);
    setErrorCode('');
    setErrorMsg('');
  };

  const handleSignOutAll = async () => {
    setAccountMenuOpen(false);
    try {
      await fetch(apiUrl('/api/auth/logout-all'), {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
    } catch {
      // ignore network error during sign out all
    }
    clearStoredSession();
    setAuthToken('');
    setAuthenticated(false);
    setData(null);
    setErrorCode('');
    setErrorMsg('');
    setAuthError(
      zh ? '已退出所有设备，请重新登录' : 'Signed out from all devices'
    );
  };

  const handleSelectPreset = (nextPreset: MetaDatePreset) => {
    setPreset(nextPreset);
    setSelectedTrendDate(null);
    if (nextPreset !== 'maximum') {
      const r = computePresetRange(nextPreset);
      setSince(r.since);
      setUntil(r.until);
    }
  };

  const handleSinceChange = (val: string) => {
    if (!val) return;
    setPreset('custom');
    setSince(val);
    if (val > until) setUntil(val);
    setSelectedTrendDate(null);
  };

  const handleUntilChange = (val: string) => {
    if (!val) return;
    setPreset('custom');
    setUntil(val);
    if (val < since) setSince(val);
    setSelectedTrendDate(null);
  };

  const toggleHideAd = (adId: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(adId)) next.delete(adId);
      else next.add(adId);
      saveHiddenAds(next);
      return next;
    });
  };

  const toggleExpandAd = (adId: string) => {
    setExpandedAdIds((prev) => {
      const next = new Set(prev);
      if (next.has(adId)) next.delete(adId);
      else next.add(adId);
      return next;
    });
  };

  const currency = data?.account?.currency || 'MYR';
  const summary = data?.summary;

  const filteredAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.items || []).filter((ad) => {
      const isHidden = hiddenIds.has(ad.id);
      if (showHiddenOnly ? !isHidden : isHidden) return false;

      if (adFilter === 'seeding' && ad.category !== 'seeding') return false;
      if (adFilter === 'sales' && ad.category !== 'sales') return false;
      if (adFilter === 'active' && ad.status.toUpperCase() !== 'ACTIVE') return false;
      if (adFilter === 'paused' && !ad.status.toUpperCase().includes('PAUSED')) return false;

      if (!q) return true;
      return [ad.name, ad.adsetName, ad.campaignName, ad.status]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [data?.items, hiddenIds, showHiddenOnly, adFilter, searchQuery]);

  const hiddenCount = useMemo(() => {
    const allIds = new Set((data?.items || []).map((a) => a.id));
    let count = 0;
    hiddenIds.forEach((id) => {
      if (allIds.has(id)) count += 1;
    });
    return count;
  }, [data?.items, hiddenIds]);

  const handleCopySummary = async () => {
    if (!summary) return;
    const lines = [
      `${zh ? '广告' : 'Ads'} (${data?.range?.since || since} ~ ${data?.range?.until || until})`,
      `${zh ? '花费' : 'Spend'}: ${formatMoney(summary.spend, currency)}`,
      `${zh ? '播种播放' : 'ThruPlay'}: ${formatInt(summary.thruPlay)}`,
      `${zh ? '销售对话' : 'WA Conv'}: ${formatInt(summary.waConv)}`,
      `${zh ? '覆盖' : 'Reach'}: ${formatInt(summary.reach)}`,
      `${zh ? '曝光' : 'Impr.'}: ${formatInt(summary.impressions)}`,
      `${zh ? '点击' : 'Clicks'}: ${formatInt(summary.clicks)} | CTR: ${formatPct(summary.ctr)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const presetOptions: { id: MetaDatePreset; label: string }[] = [
    { id: 'today', label: zh ? '今天' : 'Today' },
    { id: 'yesterday', label: zh ? '昨天' : 'Yest.' },
    { id: 'last_7d', label: zh ? '七天' : '7D' },
    { id: 'this_month', label: zh ? '整月' : 'Month' },
    { id: 'maximum', label: 'Max' },
  ];

  const tabOptions: { id: MainTab; label: string }[] = [
    { id: 'overview', label: zh ? '总览' : 'Overview' },
    { id: 'ads', label: zh ? '广告' : 'Ads' },
    { id: 'trends', label: zh ? '趋势' : 'Trends' },
    { id: 'placements', label: zh ? '版位' : 'Places' },
  ];

  const adFilterOptions: { id: AdFilter; label: string }[] = [
    { id: 'all', label: zh ? '全部' : 'All' },
    { id: 'seeding', label: zh ? '播种广告' : 'Seeding' },
    { id: 'sales', label: zh ? '销售广告' : 'Sales' },
    { id: 'active', label: zh ? '投放中' : 'Active' },
    { id: 'paused', label: zh ? '已暂停' : 'Paused' },
  ];

  const trendOptions: { id: TrendMetric; label: string; color: string; textColor: string }[] = [
    { id: 'spend', label: zh ? '花费' : 'Spend', color: 'bg-[#F59E0B]', textColor: 'text-amber-600 dark:text-[#F5B027]' },
    { id: 'thruPlay', label: zh ? '播种广告' : 'Seeding', color: 'bg-[#38BDF8]', textColor: 'text-sky-600 dark:text-[#38BDF8]' },
    { id: 'waConv', label: zh ? '销售广告' : 'Sales', color: 'bg-[#22C55E]', textColor: 'text-emerald-600 dark:text-[#34D399]' },
    { id: 'clicks', label: zh ? '点击' : 'Clicks', color: 'bg-slate-600 dark:bg-slate-300', textColor: 'text-slate-900 dark:text-slate-100' },
    { id: 'impressions', label: zh ? '曝光' : 'Impr.', color: 'bg-slate-400 dark:bg-slate-400', textColor: 'text-slate-900 dark:text-slate-100' },
  ];

  const activeTrendMeta =
    trendOptions.find((t) => t.id === trendMetric) || trendOptions[0];

  const formatTrendValue = (val: number, metric: TrendMetric) => {
    if (metric === 'spend') return formatMoney(val, currency);
    return val > 0 ? formatInt(val) : noDataLabel;
  };

  if (errorCode === 'TOKEN_EXPIRED') {
    return (
      <section className="flex flex-col items-center justify-center rounded-2xl border border-[#F0C9CF] bg-[#FDF2F3] px-6 py-14 text-center dark:border-rose-500/30 dark:bg-[#241619]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#B42336] dark:bg-rose-500/15 dark:text-rose-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 whitespace-nowrap text-[15px] font-semibold text-[#B42336] dark:text-rose-300">
          Token 已过期，请更换
        </h2>
        <button
          type="button"
          onClick={loadAds}
          className="mt-5 flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#F0C9CF] bg-white px-5 text-xs font-semibold text-[#B42336] transition-colors hover:bg-[#FCE9EC] dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{zh ? '重新载入' : 'Retry'}</span>
        </button>
      </section>
    );
  }

  if (errorCode === 'NOT_CONFIGURED') {
    return (
      <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-[#2e3428] dark:bg-[#191d16]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#F5B027]">
          <Megaphone className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-[15px] font-semibold text-slate-900 dark:text-[#f2f4ec]">
          {zh
            ? '请先在 Secrets 设定 META_ACCESS_TOKEN 与 META_AD_ACCOUNT_ID'
            : 'Set META_ACCESS_TOKEN and META_AD_ACCOUNT_ID in Secrets'}
        </h2>
        <button
          type="button"
          onClick={loadAds}
          className="mt-5 flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F59E0B] px-5 text-xs font-semibold text-[#111310] transition-colors hover:bg-[#E08E06]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{zh ? '重新载入' : 'Retry'}</span>
        </button>
      </section>
    );
  }

  const dailyPoints = data?.daily || [];
  const maxTrendVal = Math.max(
    1,
    ...dailyPoints.map((d) => Number(d[trendMetric] || 0))
  );
  const activeTrendPoint = selectedTrendDate
    ? dailyPoints.find((d) => d.date === selectedTrendDate)
    : dailyPoints[dailyPoints.length - 1];

  const maxPlacementSpend = Math.max(
    0.01,
    ...(data?.placements || []).map((p) => p.spend)
  );

  const compareRows: {
    label: string;
    sub: string;
    curr: number;
    prev: number;
    isMoney?: boolean;
    higherIsGood?: boolean;
  }[] = data?.compare7d
    ? [
        {
          label: zh ? '花费' : 'Spend',
          sub: 'Spend',
          curr: data.compare7d.current.spend,
          prev: data.compare7d.previous.spend,
          isMoney: true,
          higherIsGood: false,
        },
        {
          label: zh ? '对话' : 'Conv',
          sub: 'WA Conv',
          curr: data.compare7d.current.waConv,
          prev: data.compare7d.previous.waConv,
          higherIsGood: true,
        },
        {
          label: zh ? '播放' : 'Play',
          sub: 'ThruPlay',
          curr: data.compare7d.current.thruPlay,
          prev: data.compare7d.previous.thruPlay,
          higherIsGood: true,
        },
        {
          label: zh ? '覆盖' : 'Reach',
          sub: 'Reach',
          curr: data.compare7d.current.reach,
          prev: data.compare7d.previous.reach,
          higherIsGood: true,
        },
        {
          label: zh ? '点击' : 'Clicks',
          sub: 'Clicks',
          curr: data.compare7d.current.clicks,
          prev: data.compare7d.previous.clicks,
          higherIsGood: true,
        },
      ]
    : [];

  // Auth loading state
  if (!authReady) {
    return (
      <section className="flex min-h-[240px] items-center justify-center rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]">
        <Loader2 className="h-5 w-5 animate-spin text-amber-600 dark:text-[#F5B027]" />
      </section>
    );
  }

  // Server-enforced Login / First-run setup gate
  if (!authenticated) {
    return (
      <section className="mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-6 dark:border-[#2e3428] dark:bg-[#191d16]">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#F5B027]">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-[16px] font-bold text-slate-900 dark:text-white">
            {needsSetup
              ? zh
                ? '设置广告访问密码'
                : 'Set Ads Access Password'
              : zh
              ? '登录查看广告数据'
              : 'Sign in to View Ads'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {needsSetup
              ? zh
                ? '首次使用请先设置密码（至少 6 位）'
                : 'Create a password (min 6 characters) to protect your ads data'
              : zh
              ? '输入密码以读取服务器端广告数据'
              : 'Enter your password to load server-protected ad data'}
          </p>
        </div>

        <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
          <div>
            <label
              htmlFor="ads-auth-password"
              className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              {zh ? '访问密码' : 'Password'}
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-amber-500 dark:border-[#32382c] dark:bg-[#22261d]">
              <input
                id="ads-auth-password"
                type={showPassword ? 'text' : 'password'}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                placeholder={zh ? '请输入密码' : 'Enter password'}
                className="min-h-[42px] w-full min-w-0 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? zh
                      ? '隐藏密码'
                      : 'Hide password'
                    : zh
                    ? '显示密码'
                    : 'Show password'
                }
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer select-none items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-[#F59E0B]"
            />
            <span>{zh ? '记住我' : 'Remember me'}</span>
          </label>

          {authError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-4 text-[13px] font-bold text-[#111310] transition-colors hover:bg-[#E08E06] disabled:opacity-60"
          >
            {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {needsSetup
                ? zh
                  ? '保存并进入'
                  : 'Save & Sign in'
                : zh
                ? '登录'
                : 'Sign in'}
            </span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Compact Account & Actions Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-[#f2f4ec]">
          <Megaphone className="h-4 w-4 shrink-0 text-amber-600 dark:text-[#F5B027]" />
          <span className="truncate">
            {data?.account?.name || (zh ? '广告' : 'Ads')}
          </span>
          <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
            · {currency}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            disabled={!summary}
            aria-label={zh ? '复制摘要' : 'Copy summary'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-50/70 text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-40 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-[#F5B027] dark:hover:bg-amber-500/20"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={loadAds}
            disabled={loading}
            aria-label={zh ? '刷新' : 'Refresh'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-50/70 text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-[#F5B027] dark:hover:bg-amber-500/20"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* Sign out / Sign out all devices menu */}
          <div ref={accountMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              aria-label={zh ? '退出选项' : 'Sign out options'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-slate-300 dark:hover:bg-[#23281f]"
            >
              <LogOut className="h-4 w-4" />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-30 min-w-[180px] overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-lg dark:border-[#32382c] dark:bg-[#1f241a]">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2 whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-[#2a3023]"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>{zh ? '退出登录' : 'Sign out'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOutAll}
                  className="flex w-full items-center gap-2 whitespace-nowrap border-t border-slate-100 px-4 py-2.5 text-left text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-[#2a3023] dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{zh ? '退出所有设备' : 'Sign out all devices'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Date Range Inputs Row */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <label className="relative flex h-[44px] cursor-pointer items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-900 transition-colors hover:border-amber-500/50 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-[#f2f4ec] dark:hover:border-amber-500/50">
          <span className="tabular-nums whitespace-nowrap">
            {formatDateSlash(since)}
          </span>
          <Calendar className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-400" />
          <input
            type="date"
            value={since}
            onChange={(e) => handleSinceChange(e.target.value)}
            aria-label={zh ? '开始日期' : 'Start date'}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>

        <span className="text-slate-400 dark:text-slate-500">–</span>

        <label className="relative flex h-[44px] cursor-pointer items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-900 transition-colors hover:border-amber-500/50 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-[#f2f4ec] dark:hover:border-amber-500/50">
          <span className="tabular-nums whitespace-nowrap">
            {formatDateSlash(until)}
          </span>
          <Calendar className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-400" />
          <input
            type="date"
            value={until}
            onChange={(e) => handleUntilChange(e.target.value)}
            aria-label={zh ? '结束日期' : 'End date'}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      {/* Quick Date Presets Row (今天 | 昨天 | 七天 | 整月 | Max) */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {presetOptions.map((opt) => {
          const active = preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectPreset(opt.id)}
              className={`min-h-[40px] whitespace-nowrap rounded-xl border px-1 text-[12px] font-semibold transition-colors sm:text-[13px] ${
                active
                  ? 'border-[#F59E0B] bg-[#F59E0B] text-[#111310]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-slate-200 dark:hover:bg-[#23281f]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Main 4-Tab Segmented Bar (总览 | 广告 | 趋势 | 版位) */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-[#2e3428] dark:bg-[#171b14]">
        {tabOptions.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] whitespace-nowrap rounded-xl px-1 text-[11px] font-semibold transition-colors sm:text-[13px] ${
                active
                  ? 'bg-[#F59E0B] text-[#111310]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Inline non-fatal error notice */}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={loadAds}
            className="shrink-0 whitespace-nowrap underline"
          >
            {zh ? '重试' : 'Retry'}
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !data && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]" />
            <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]" />
          </div>
          <div className="h-14 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]" />
          <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]" />
        </div>
      )}

      {/* ================= TAB 1: 总览 (OVERVIEW) ================= */}
      {activeTab === 'overview' && summary && (
        <div className="space-y-3.5">
          {/* 2-Column Hero Cards: 播种广告 | 销售广告 */}
          <div className="grid grid-cols-2 items-stretch gap-3">
            {/* 播种广告 (Seeding / ThruPlay) */}
            <section className="flex flex-col rounded-2xl border border-slate-200 border-t-2 border-t-[#38BDF8] bg-white p-3.5 sm:p-4 dark:border-[#2e3428] dark:border-t-[#38BDF8] dark:bg-[#191d16]">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-sky-600 dark:text-[#38BDF8]">
                <PlayCircle className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {zh ? '播种广告' : 'Seeding'}
                </span>
              </div>
              <div className="tabular-nums mt-2 text-[22px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
                {summary.thruPlay > 0 ? formatInt(summary.thruPlay) : noDataLabel}
              </div>
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-[11px] sm:text-xs dark:border-[#272c22]">
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '单次成本' : 'Cost'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-sky-600 dark:text-[#38BDF8]">
                    {summary.thruPlay > 0
                      ? formatMoney(summary.costPerThruPlay, currency)
                      : noDataLabel}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '播放率' : 'Rate'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                    {summary.thruPlay > 0
                      ? formatPct(summary.thruPlayRate)
                      : noDataLabel}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '同类花费' : 'Spend'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                    {formatMoney(summary.seedingSpend, currency)}
                  </span>
                </div>
              </div>
            </section>

            {/* 销售广告 (Sales / WA Conv) */}
            <section className="flex flex-col rounded-2xl border border-slate-200 border-t-2 border-t-[#22C55E] bg-white p-3.5 sm:p-4 dark:border-[#2e3428] dark:border-t-[#22C55E] dark:bg-[#191d16]">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-600 dark:text-[#34D399]">
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {zh ? '销售广告' : 'Sales'}
                </span>
              </div>
              <div className="tabular-nums mt-2 text-[22px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
                {summary.waConv > 0 ? formatInt(summary.waConv) : noDataLabel}
              </div>
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-[11px] sm:text-xs dark:border-[#272c22]">
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '单次成本' : 'Cost'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-emerald-600 dark:text-[#34D399]">
                    {summary.waConv > 0
                      ? formatMoney(summary.costPerConv, currency)
                      : noDataLabel}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '对话率' : 'Rate'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-emerald-600 dark:text-[#34D399]">
                    {summary.waConv > 0
                      ? formatPct(summary.convRate)
                      : noDataLabel}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {zh ? '总成本/对话' : 'All/Conv'}
                  </span>
                  <span className="tabular-nums whitespace-nowrap font-semibold text-amber-600 dark:text-[#F5B027]">
                    {summary.waConv > 0
                      ? formatMoney(summary.totalCostPerConv, currency)
                      : noDataLabel}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Core Metrics 2x4 Grid Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#2e3428] dark:bg-[#191d16]">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <div>
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '花费' : 'Spend'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Spend</span>}
                </div>
                <div className="tabular-nums mt-1 text-[20px] font-bold text-amber-600 dark:text-[#F5B027]">
                  {formatMoney(summary.spend, currency)}
                </div>
              </div>

              <div>
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '覆盖' : 'Reach'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Reach</span>}
                </div>
                <div className="tabular-nums mt-1 text-[20px] font-bold text-slate-900 dark:text-white">
                  {formatInt(summary.reach)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '频次' : 'Freq.'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Freq.</span>}
                </div>
                <div className="tabular-nums mt-1 text-[19px] font-bold text-slate-900 dark:text-white">
                  {summary.frequency.toFixed(2)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '曝光' : 'Impr.'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Impr.</span>}
                </div>
                <div className="tabular-nums mt-1 text-[19px] font-bold text-slate-900 dark:text-white">
                  {formatInt(summary.impressions)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '点击' : 'Clicks'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Clicks</span>}
                </div>
                <div className="tabular-nums mt-1 text-[19px] font-bold text-slate-900 dark:text-white">
                  {formatInt(summary.clicks)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {zh ? '链接点击' : 'Link'}
                  </span>
                  {zh && <span className="text-[11px] text-slate-400">Link</span>}
                </div>
                <div className="tabular-nums mt-1 text-[19px] font-bold text-slate-900 dark:text-white">
                  {formatInt(summary.linkClicks)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="text-xs text-slate-600 dark:text-slate-300">CTR</div>
                <div className="tabular-nums mt-1 text-[18px] font-bold text-slate-900 dark:text-white">
                  {formatPct(summary.ctr)}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-[#272c22]">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  CPM / CPC
                </div>
                <div className="tabular-nums mt-1 flex flex-wrap items-baseline gap-x-1 text-[13px] font-bold text-slate-900 sm:text-[15px] dark:text-white">
                  <span>{formatMoney(summary.cpm, currency)}</span>
                  <span className="text-slate-400">/</span>
                  <span>{formatMoney(summary.cpc, currency)}</span>
                </div>
              </div>
            </div>
          </section>

          {/* 7 Days vs Previous 7 Days Comparison Card */}
          {data?.compare7d && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#2e3428] dark:bg-[#191d16]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
                <h3 className="text-[14px] font-semibold text-slate-900 dark:text-white">
                  {zh ? '最近 7 天 vs 之前 7 天' : 'Last 7d vs Prev 7d'}
                </h3>
                <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {data.compare7d.currentLabel} vs {data.compare7d.previousLabel}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-[#272c22]">
                {compareRows.map((row) => {
                  const pct = deltaPct(row.curr, row.prev);
                  const up = pct !== null && pct >= 0;
                  const good =
                    pct === null
                      ? false
                      : row.higherIsGood === false
                      ? pct <= 0
                      : pct >= 0;
                  return (
                    <div
                      key={row.sub}
                      className="grid grid-cols-[1.05fr_1fr_0.9fr_0.95fr] items-center gap-1.5 py-2.5 text-[11px] sm:grid-cols-[1.3fr_1fr_0.9fr_0.9fr] sm:gap-2 sm:text-[13px]"
                    >
                      <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {row.label}
                        </span>
                        {zh && (
                          <span className="text-[11px] text-slate-400">{row.sub}</span>
                        )}
                      </div>
                      <div className="tabular-nums whitespace-nowrap text-right font-bold text-slate-900 dark:text-white">
                        {row.isMoney
                          ? formatMoney(row.curr, currency)
                          : formatInt(row.curr)}
                      </div>
                      <div className="tabular-nums whitespace-nowrap text-right text-slate-500 dark:text-slate-400">
                        {row.isMoney
                          ? formatMoney(row.prev, currency)
                          : formatInt(row.prev)}
                      </div>
                      <div className="tabular-nums flex items-center justify-end gap-0.5 whitespace-nowrap font-semibold">
                        {pct === null ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              good
                                ? 'text-emerald-600 dark:text-[#34D399]'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {up ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {up ? '+' : ''}
                              {pct.toFixed(1)}%
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Custom Audiences Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#2e3428] dark:bg-[#191d16]">
            <div className="flex items-center gap-2 pb-3 text-[14px] font-semibold text-slate-900 dark:text-white">
              <Users className="h-4 w-4 shrink-0 text-amber-600 dark:text-[#F5B027]" />
              <span>{zh ? '自定义受众' : 'Custom Audiences'}</span>
            </div>
            {(data?.audiences || []).length === 0 ? (
              <div className="py-2 text-xs text-slate-500 dark:text-slate-400">
                {zh ? '暂无受众数据或当前 Token 无权限读取' : 'No audiences available'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#272c22]">
                {data!.audiences.map((aud) => {
                  const hasRange =
                    aud.lowerBound !== null &&
                    aud.upperBound !== null &&
                    (aud.lowerBound > 0 || aud.upperBound > 0);
                  return (
                    <div
                      key={aud.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                    >
                      <span className="break-words font-medium text-slate-800 dark:text-slate-100">
                        {aud.name}
                      </span>
                      <span
                        className={`tabular-nums shrink-0 whitespace-nowrap font-semibold ${
                          hasRange
                            ? 'text-amber-600 dark:text-[#F5B027]'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {hasRange
                          ? `${formatInt(aud.lowerBound!)} ~ ${formatInt(aud.upperBound!)}`
                          : zh
                          ? '不适用'
                          : 'N/A'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================= TAB 2: 广告 (ADS) ================= */}
      {activeTab === 'ads' && (
        <div className="space-y-3">
          {/* 5 Filter Tabs */}
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-[#2e3428] dark:bg-[#171b14]">
            {adFilterOptions.map((opt) => {
              const active = adFilter === opt.id && !showHiddenOnly;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setShowHiddenOnly(false);
                    setAdFilter(opt.id);
                  }}
                  className={`flex min-h-[36px] shrink-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-semibold transition-colors sm:text-xs ${
                    active
                      ? 'bg-[#F59E0B] text-[#111310]'
                      : opt.id === 'seeding'
                      ? 'text-sky-600 hover:bg-white/60 dark:text-[#38BDF8] dark:hover:bg-[#23281f]'
                      : opt.id === 'sales'
                      ? 'text-emerald-600 hover:bg-white/60 dark:text-[#34D399] dark:hover:bg-[#23281f]'
                      : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-[#23281f]'
                  }`}
                >
                  {opt.id === 'seeding' && <PlayCircle className="h-3.5 w-3.5 shrink-0" />}
                  {opt.id === 'sales' && <MessageCircle className="h-3.5 w-3.5 shrink-0" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search + Hidden Counter Row */}
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 focus-within:border-amber-500 dark:border-[#2e3428] dark:bg-[#191d16] dark:focus-within:border-amber-500">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={zh ? '搜索广告' : 'Search ads'}
                className="min-h-[42px] w-full min-w-0 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowHiddenOnly((v) => !v)}
              aria-label={zh ? '切换已隐藏广告' : 'Toggle hidden ads'}
              className={`flex h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl border px-3.5 text-[13px] font-semibold transition-colors ${
                showHiddenOnly
                  ? 'border-amber-500 bg-amber-50 text-amber-700 dark:border-amber-500 dark:bg-amber-500/15 dark:text-[#F5B027]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-slate-300 dark:hover:bg-[#23281f]'
              }`}
            >
              {showHiddenOnly ? (
                <Eye className="h-4 w-4 shrink-0" />
              ) : (
                <EyeOff className="h-4 w-4 shrink-0" />
              )}
              <span className="tabular-nums">{hiddenCount}</span>
            </button>
          </div>

          {showHiddenOnly && (
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <span>
                {zh ? `正在查看已隐藏广告（${hiddenCount}）` : `Viewing hidden ads (${hiddenCount})`}
              </span>
              <button
                type="button"
                onClick={() => setShowHiddenOnly(false)}
                className="font-semibold underline"
              >
                {zh ? '返回列表' : 'Back'}
              </button>
            </div>
          )}

          {/* Ad Cards List */}
          {filteredAds.length === 0 ? (
            <section className="flex min-h-[140px] items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-center text-[13px] text-slate-500 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-slate-400">
              {showHiddenOnly
                ? zh
                  ? '没有已隐藏的广告'
                  : 'No hidden ads'
                : zh
                ? '暂无匹配的广告'
                : 'No matching ads'}
            </section>
          ) : (
            <ul className="space-y-3">
              {filteredAds.map((ad: MetaAdItem) => {
                const isSales = ad.category === 'sales';
                const isActive = ad.status.toUpperCase() === 'ACTIVE';
                const expanded = expandedAdIds.has(ad.id);
                const isHidden = hiddenIds.has(ad.id);

                return (
                  <li
                    key={ad.id}
                    className={`rounded-2xl border border-t-2 bg-white px-4 py-3.5 dark:bg-[#191d16] ${
                      isSales
                        ? 'border-slate-200 border-t-[#22C55E] dark:border-[#2e3428] dark:border-t-[#22C55E]'
                        : 'border-slate-200 border-t-[#38BDF8] dark:border-[#2e3428] dark:border-t-[#38BDF8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
                          {ad.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap font-semibold ${
                              isSales
                                ? 'text-emerald-600 dark:text-[#34D399]'
                                : 'text-sky-600 dark:text-[#38BDF8]'
                            }`}
                          >
                            {isSales ? (
                              <MessageCircle className="h-3 w-3 shrink-0" />
                            ) : (
                              <PlayCircle className="h-3 w-3 shrink-0" />
                            )}
                            <span>{isSales ? (zh ? '销售广告' : 'Sales') : zh ? '播种广告' : 'Seeding'}</span>
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="break-words text-slate-500 dark:text-slate-400">
                            {ad.adsetName}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className={`whitespace-nowrap pr-1 text-xs font-semibold ${
                            isActive
                              ? 'text-emerald-600 dark:text-[#34D399]'
                              : 'text-amber-600 dark:text-[#F5B027]'
                          }`}
                        >
                          {isActive ? 'Active' : ad.status.toUpperCase().includes('PAUSED') ? 'Paused' : ad.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleHideAd(ad.id)}
                          aria-label={isHidden ? (zh ? '取消隐藏' : 'Unhide') : zh ? '隐藏' : 'Hide'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                        >
                          {isHidden ? (
                            <Eye className="h-4 w-4" />
                          ) : (
                            <EyeOff className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleExpandAd(ad.id)}
                          aria-label={zh ? '展开详情' : 'Toggle details'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                        >
                          {expanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Primary 3-column metrics strip */}
                    <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-3 sm:gap-2 dark:border-[#272c22]">
                      <div>
                        <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                          {zh ? '花费 Spend' : 'Spend'}
                        </div>
                        <div className="tabular-nums mt-0.5 whitespace-nowrap text-[12px] font-bold text-amber-600 sm:text-[14px] dark:text-[#F5B027]">
                          {formatMoney(ad.spend, currency)}
                        </div>
                      </div>

                      <div>
                        <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                          {isSales
                            ? zh
                              ? '对话 WA Conv'
                              : 'WA Conv'
                            : zh
                            ? '播放 ThruPlay'
                            : 'ThruPlay'}
                        </div>
                        <div
                          className={`tabular-nums mt-0.5 whitespace-nowrap text-[12px] font-bold sm:text-[14px] ${
                            isSales
                              ? 'text-emerald-600 dark:text-[#34D399]'
                              : 'text-sky-600 dark:text-[#38BDF8]'
                          }`}
                        >
                          {isSales
                            ? ad.waConv > 0
                              ? formatInt(ad.waConv)
                              : noDataLabel
                            : ad.thruPlay > 0
                            ? formatInt(ad.thruPlay)
                            : noDataLabel}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                          {isSales
                            ? zh
                              ? '单次成本'
                              : 'Cost/Conv'
                            : zh
                            ? '单次成本'
                            : 'Cost/TP'}
                        </div>
                        <div className="tabular-nums mt-0.5 whitespace-nowrap text-[12px] font-bold text-slate-900 sm:text-[14px] dark:text-white">
                          {isSales
                            ? ad.waConv > 0
                              ? formatMoney(ad.costPerConv, currency)
                              : noDataLabel
                            : ad.thruPlay > 0
                            ? formatMoney(ad.costPerThruPlay, currency)
                            : noDataLabel}
                        </div>
                      </div>
                    </div>

                    {/* Expandable full breakdown */}
                    {expanded && (
                      <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2.5 border-t border-slate-100 pt-3 text-xs sm:grid-cols-4 dark:border-[#272c22]">
                        <div>
                          <div className="text-slate-400">{zh ? '曝光' : 'Impr.'}</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatInt(ad.impressions)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">{zh ? '覆盖' : 'Reach'}</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatInt(ad.reach)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">{zh ? '频次' : 'Freq.'}</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {ad.frequency.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">{zh ? '点击' : 'Clicks'}</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatInt(ad.clicks)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">{zh ? '链接点击' : 'Link'}</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatInt(ad.linkClicks)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">CTR</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatPct(ad.ctr)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">CPC</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatMoney(ad.cpc, currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">CPM</div>
                          <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {formatMoney(ad.cpm, currency)}
                          </div>
                        </div>
                        {ad.budget > 0 && (
                          <div>
                            <div className="text-slate-400">{zh ? '预算' : 'Budget'}</div>
                            <div className="tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                              {formatMoney(ad.budget, currency)}
                            </div>
                          </div>
                        )}
                        <div className="col-span-2 sm:col-span-3">
                          <div className="text-slate-400">{zh ? '广告系列' : 'Campaign'}</div>
                          <div className="break-words font-medium text-slate-700 dark:text-slate-200">
                            {ad.campaignName}
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ================= TAB 3: 趋势 (TRENDS) ================= */}
      {activeTab === 'trends' && (
        <div className="space-y-3.5">
          {/* Metric Selector Tabs */}
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-[#2e3428] dark:bg-[#171b14]">
            {trendOptions.map((opt) => {
              const active = trendMetric === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTrendMetric(opt.id)}
                  className={`min-h-[36px] shrink-0 flex-1 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-semibold transition-colors sm:text-xs ${
                    active
                      ? 'bg-[#1E221A] text-[#F7F9F2] dark:bg-[#F2F4EC] dark:text-[#111310]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Daily Trend Bar Chart Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#2e3428] dark:bg-[#191d16]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold text-slate-900 dark:text-white">
                  {zh ? '每日趋势' : 'Daily Trend'}
                </h3>
                <div className="tabular-nums mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {preset === 'maximum'
                    ? `${data?.range?.since || ''} – ${data?.range?.until || ''}`
                    : since === until
                    ? since
                    : `${since} – ${until}`}
                </div>
              </div>
              {activeTrendPoint && (
                <div className="text-right">
                  <div className="tabular-nums text-[11px] text-slate-400">
                    {activeTrendPoint.date}
                  </div>
                  <div className={`tabular-nums text-[15px] font-bold ${activeTrendMeta.textColor}`}>
                    {formatTrendValue(Number(activeTrendPoint[trendMetric] || 0), trendMetric)}
                  </div>
                </div>
              )}
            </div>

            {dailyPoints.length === 0 ? (
              <div className="flex h-52 items-center justify-center text-xs text-slate-400">
                {noDataLabel}
              </div>
            ) : (
              <div className="mt-5 flex h-56 items-end justify-center gap-2 overflow-x-auto pb-1">
                {dailyPoints.map((pt) => {
                  const val = Number(pt[trendMetric] || 0);
                  const heightPct = val > 0 ? Math.max(6, (val / maxTrendVal) * 100) : 2;
                  const isSelected = activeTrendPoint?.date === pt.date;
                  return (
                    <button
                      key={pt.date}
                      type="button"
                      onClick={() => setSelectedTrendDate(pt.date)}
                      className={`group flex h-full min-w-[34px] flex-1 max-w-[76px] flex-col items-center justify-end gap-2 focus:outline-none`}
                    >
                      <div className="flex w-full flex-1 items-end justify-center">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full max-w-[44px] rounded-t-lg transition-opacity ${
                            val > 0
                              ? activeTrendMeta.color
                              : 'bg-slate-200 dark:bg-slate-700'
                          } ${isSelected ? 'opacity-100' : 'opacity-75 group-hover:opacity-100'}`}
                        />
                      </div>
                      <span
                        className={`tabular-nums whitespace-nowrap text-[11px] ${
                          isSelected
                            ? 'font-semibold text-slate-900 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatShortDate(pt.date)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Daily Trend Data Table Card */}
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-[#2e3428] dark:bg-[#191d16]">
            <table className="w-full min-w-[340px] border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-[#272c22] dark:text-slate-400">
                  <th className="px-4 py-3 text-left font-medium">{zh ? '日期' : 'Date'}</th>
                  <th className="px-3 py-3 text-right font-medium">{zh ? '花费' : 'Spend'}</th>
                  <th className="px-3 py-3 text-right font-medium">{zh ? '播种广告' : 'Seeding'}</th>
                  <th className="px-3 py-3 text-right font-medium">{zh ? '销售广告' : 'Sales'}</th>
                  <th className="px-4 py-3 text-right font-medium">{zh ? '点击' : 'Clicks'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#272c22]">
                {dailyPoints.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      {noDataLabel}
                    </td>
                  </tr>
                ) : (
                  [...dailyPoints].reverse().map((pt) => (
                    <tr
                      key={pt.date}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                    >
                      <td className="tabular-nums whitespace-nowrap px-4 py-3 font-medium text-slate-800 dark:text-slate-100">
                        {pt.date}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 text-right font-semibold text-amber-600 dark:text-[#F5B027]">
                        {formatMoney(pt.spend, currency)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 text-right font-semibold text-sky-600 dark:text-[#38BDF8]">
                        {pt.thruPlay > 0 ? formatInt(pt.thruPlay) : noDataLabel}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 text-right font-semibold text-emerald-600 dark:text-[#34D399]">
                        {pt.waConv > 0 ? formatInt(pt.waConv) : noDataLabel}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-800 dark:text-slate-100">
                        {formatInt(pt.clicks)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* ================= TAB 4: 版位 (PLACEMENTS) ================= */}
      {activeTab === 'placements' && (
        <div className="space-y-2.5">
          {(data?.placements || []).length === 0 ? (
            <section className="flex min-h-[160px] items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-center text-[13px] text-slate-500 dark:border-[#2e3428] dark:bg-[#191d16] dark:text-slate-400">
              {noDataLabel}
            </section>
          ) : (
            data!.placements.map((pl) => {
              const barPct = pl.spend > 0 ? Math.max(3, (pl.spend / maxPlacementSpend) * 100) : 0;
              return (
                <section
                  key={pl.key}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 dark:border-[#2e3428] dark:bg-[#191d16]"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="break-words text-[14px] font-bold text-slate-900 dark:text-white">
                      {pl.label}
                    </h3>
                    <span className="tabular-nums shrink-0 whitespace-nowrap text-[14px] font-bold text-amber-600 dark:text-[#F5B027]">
                      {formatMoney(pl.spend, currency)}
                    </span>
                  </div>

                  {/* Proportional Spend Bar */}
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#2a2f24]">
                    <div
                      style={{ width: `${barPct}%` }}
                      className="h-full rounded-full bg-[#F59E0B]"
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
                    <div>
                      <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        {zh ? '对话' : 'WA Conv'}
                      </div>
                      <div className="tabular-nums mt-0.5 whitespace-nowrap font-semibold text-emerald-600 dark:text-[#34D399]">
                        {pl.waConv > 0 ? formatInt(pl.waConv) : noDataLabel}
                      </div>
                    </div>
                    <div>
                      <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        {zh ? '播放' : 'ThruPlay'}
                      </div>
                      <div className="tabular-nums mt-0.5 whitespace-nowrap font-semibold text-sky-600 dark:text-[#38BDF8]">
                        {pl.thruPlay > 0 ? formatInt(pl.thruPlay) : noDataLabel}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        {zh ? '点击' : 'Clicks'}
                      </div>
                      <div className="tabular-nums mt-0.5 whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                        {formatInt(pl.clicks)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        {zh ? '曝光' : 'Impr.'}
                      </div>
                      <div className="tabular-nums mt-0.5 whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                        {formatInt(pl.impressions)}
                      </div>
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

    </div>
  );
}
