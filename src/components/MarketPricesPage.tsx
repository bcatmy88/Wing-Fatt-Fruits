import { ReactNode, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Minus,
  RefreshCw,
  Search,
  ShoppingBasket,
  Star,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { FruitIcon } from './FruitIcon';
import {
  KlMarketDashboardResult,
  KlPairedFruitCard,
  loadKlMarketDashboard,
  loadMarketFavorites,
  RetailKlQuote,
  saveMarketFavorites,
} from '../services/klMarketService';
import {
  PremiseChannel,
  StoreQuote,
  TrendPoint,
} from '../services/marketPriceService';
import { Language } from '../types';

interface MarketPricesPageProps {
  lang: Language;
}

type FilterTab = 'favorites' | 'all' | 'movers';
type StoreChannelFilter = 'all' | 'hypermarket' | 'supermarket' | 'wet_market' | 'other';

type FruitCategoryKey =
  | 'banana'
  | 'melon'
  | 'citrus'
  | 'apple_pear'
  | 'grape'
  | 'papaya_guava'
  | 'pineapple'
  | 'mango'
  | 'dragonfruit'
  | 'durian'
  | 'jackfruit'
  | 'tropical_cluster'
  | 'other';

const CATEGORY_ORDER: Array<{ key: FruitCategoryKey; zh: string; en: string }> = [
  { key: 'banana', zh: '香蕉', en: 'Bananas' },
  { key: 'melon', zh: '西瓜蜜瓜', en: 'Melons' },
  { key: 'citrus', zh: '橙柑酸柑', en: 'Citrus & Limes' },
  { key: 'apple_pear', zh: '苹果梨', en: 'Apples & Pears' },
  { key: 'grape', zh: '葡萄', en: 'Grapes' },
  { key: 'papaya_guava', zh: '木瓜番石榴', en: 'Papaya & Guava' },
  { key: 'pineapple', zh: '黄梨', en: 'Pineapple' },
  { key: 'mango', zh: '芒果', en: 'Mango' },
  { key: 'dragonfruit', zh: '火龙果', en: 'Dragon Fruit' },
  { key: 'durian', zh: '榴莲', en: 'Durian' },
  { key: 'jackfruit', zh: '菠萝蜜尖不辣', en: 'Jackfruit & Cempedak' },
  { key: 'tropical_cluster', zh: '红毛丹龙眼山竹', en: 'Rambutan, Longan & Mangosteen' },
  { key: 'other', zh: '其他', en: 'Others' },
];

function classifyFruitCategory(card: KlPairedFruitCard): FruitCategoryKey {
  const hay = `${card.nameMs} ${card.nameZh} ${card.id}`.toUpperCase();

  // Check exceptions first so Pisang Nangka -> banana and Durian Belanda (soursop) -> other
  if (/\bPISANG\b/.test(hay)) return 'banana';
  if (/DURIAN\s+BELANDA|DURIAN-BELANDA|红毛榴/.test(hay)) return 'other';

  if (/TEMBIKAI|HONEY\s*DEW|ROCK\s*MELON|西瓜|蜜瓜|哈密瓜/.test(hay)) return 'melon';
  if (/\bMANGGA\b|芒果/.test(hay)) return 'mango';
  if (/\b(OREN|LIMAU|MANDARIN|BALI|PAMELO|KASTURI|NIPIS|LEMON)\b|酸柑|青柠|芦柑|甜柑|柚子|柠檬/.test(hay)) {
    return 'citrus';
  }
  if (/\b(NANAS|NENAS)\b|黄梨/.test(hay)) return 'pineapple';
  if (/\b(EPAL|LAI|PEAR)\b|苹果|梨/.test(hay)) return 'apple_pear';
  if (/\b(RAMBUTAN|LONGAN|MATA\s+KUCING|MANGGIS|PULASAN)\b|红毛丹|龙眼|山竹|葡萄桑/.test(hay)) {
    return 'tropical_cluster';
  }
  if (/\bANGGUR\b|葡萄/.test(hay)) return 'grape';
  if (/\b(BETIK|JAMBU)\b|木瓜|番石榴|莲雾|水翁/.test(hay)) return 'papaya_guava';
  if (/BUAH\s+NAGA|PITAYA|DRAGON\s*FRUIT|火龙果/.test(hay)) return 'dragonfruit';
  if (/\bDURIAN\b|榴莲|榴梿/.test(hay)) return 'durian';
  if (/\b(NANGKA|CEMPEDAK)\b|菠萝蜜|尖不辣/.test(hay)) return 'jackfruit';
  return 'other';
}

function isFreshCard(card: KlPairedFruitCard): boolean {
  return card.quoteGroup === 'both_fresh' || card.quoteGroup === 'one_fresh';
}

function hasFreshPriceChange(card: KlPairedFruitCard): boolean {
  if (
    card.wholesale &&
    card.wholesale.price !== null &&
    !card.wholesale.isLastQuote &&
    card.wholesale.wow !== null &&
    Math.abs(card.wholesale.wow) >= 0.005
  ) {
    return true;
  }
  if (
    card.retail &&
    card.retail.source === 'fama_runcit' &&
    !card.retail.isLastQuote &&
    card.retail.wow !== null &&
    card.retail.wow !== undefined &&
    Math.abs(card.retail.wow) >= 0.005
  ) {
    return true;
  }
  return false;
}

function formatRm(value: number): string {
  return `RM ${value.toFixed(2)}`;
}

function formatNum(value: number): string {
  return value.toFixed(2);
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '--';
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
}

function formatRegionShort(region: 'KL' | 'Selangor' | null | undefined): string {
  if (region === 'Selangor') return 'SEL';
  return 'KL';
}

function formatRowUnitLabel(unit: string | undefined, lang: Language): string {
  const clean = (unit || '').trim().toLowerCase();
  if (clean === '1 pc' || clean === 'biji' || clean === '1 biji' || clean === 'sebiji') {
    return lang === 'zh' ? '每粒' : 'per pc';
  }
  return lang === 'zh' ? '每 kg' : 'per kg';
}

function formatModalUnitLabel(unit: string, lang: Language): string {
  const clean = (unit || '').trim().toLowerCase();
  if (clean === '1 pc' || clean === 'biji' || clean === '1 biji' || clean === 'sebiji') {
    return lang === 'zh' ? '每粒' : 'per pc';
  }
  return lang === 'zh' ? '每 kg' : 'per kg';
}

function formatSignedRm(value: number): string {
  if (Math.abs(value) < 0.005) return '0.00';
  return `${value > 0 ? '+' : '-'}${Math.abs(value).toFixed(2)}`;
}

function dateDiffDays(laterIso: string | null, earlierIso: string | null): number {
  if (!laterIso || !earlierIso) return 0;
  const a = Date.parse(`${laterIso}T00:00:00Z`);
  const b = Date.parse(`${earlierIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return (a - b) / 86_400_000;
}

function renderWowDetailText(
  wow: number | null,
  date: string | null,
  wowFrom: string | null,
  lang: Language
): string | null {
  if (wow === null || !Number.isFinite(wow)) return null;
  const isOver10Days = Boolean(wowFrom && date && dateDiffDays(date, wowFrom) > 10);
  if (isOver10Days && wowFrom) {
    const compareLabel =
      lang === 'zh'
        ? `比 ${formatShortDate(wowFrom)}`
        : `vs ${formatShortDate(wowFrom)}`;
    if (Math.abs(wow) < 0.005) {
      return lang === 'zh' ? `持平 ${compareLabel}` : `Flat ${compareLabel}`;
    }
    return `${formatSignedRm(wow)} ${compareLabel}`;
  }
  const label = lang === 'zh' ? '较上周' : 'WoW';
  if (Math.abs(wow) < 0.005) {
    return lang === 'zh' ? `${label}持平` : `${label} flat`;
  }
  return `${label} ${formatSignedRm(wow)}`;
}

function formatTrend(pct: number): string {
  if (Math.abs(pct) < 0.05) return '0.0%';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function formatChannelLabel(store: StoreQuote, lang: Language): string {
  if (store.channel === 'hypermarket') {
    return lang === 'zh' ? '霸级市场' : 'Hypermarket';
  }
  if (store.channel === 'supermarket') {
    return lang === 'zh' ? '超市' : 'Supermarket';
  }
  if (store.channel === 'wet_market') {
    return lang === 'zh' ? '巴刹' : 'Pasar Basah';
  }
  return store.premiseType || (lang === 'zh' ? '其他' : 'Other');
}

function channelMatchesFilter(
  channel: PremiseChannel,
  filter: StoreChannelFilter
): boolean {
  if (filter === 'all') return true;
  return channel === filter;
}

function TrendBadge({ pct }: { pct: number }) {
  const isUp = pct > 0.05;
  const isDown = pct < -0.05;
  return (
    <span
      className={`tabular-nums inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold ${
        isUp
          ? 'text-[#B42336]'
          : isDown
          ? 'text-[#2E6F36]'
          : 'text-slate-500'
      }`}
    >
      {isUp ? (
        <ArrowUp className="h-3.5 w-3.5 shrink-0" />
      ) : isDown ? (
        <ArrowDown className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Minus className="h-3.5 w-3.5 shrink-0" />
      )}
      {formatTrend(pct)}
    </span>
  );
}

function PriceTrendChart({
  points,
  lang,
}: {
  points: TrendPoint[];
  lang: Language;
}) {
  const [selectedIdx, setSelectedIdx] = useState(
    Math.max(0, points.length - 1)
  );

  useEffect(() => {
    setSelectedIdx(Math.max(0, points.length - 1));
  }, [points]);

  const chart = useMemo(() => {
    const width = 340;
    const height = 148;
    const padX = 28;
    const padTop = 18;
    const padBottom = 30;
    const values = points.map((p) => p.avg);
    const rawMin = values.length > 0 ? Math.min(...values) : 0;
    const rawMax = values.length > 0 ? Math.max(...values) : 0;
    const spread = rawMax - rawMin;
    const min = spread < 0.1 ? rawMin - 0.5 : rawMin - spread * 0.25;
    const max = spread < 0.1 ? rawMax + 0.5 : rawMax + spread * 0.25;
    const range = max - min || 1;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const coords = points.map((p, idx) => {
      const x =
        points.length > 1
          ? padX + (idx / (points.length - 1)) * plotW
          : width / 2;
      const y = padTop + (1 - (p.avg - min) / range) * plotH;
      return { ...p, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`
        : '';

    return { width, height, padX, padTop, padBottom, coords, linePath, areaPath, rawMin, rawMax };
  }, [points]);

  if (points.length === 0) return null;

  const active =
    chart.coords[Math.min(selectedIdx, chart.coords.length - 1)] ??
    chart.coords[chart.coords.length - 1];

  // Show at most 5 evenly spaced x-axis labels so 12px labels never collide
  const labelStride = Math.max(1, Math.ceil(chart.coords.length / 5));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="whitespace-nowrap text-xs font-semibold text-slate-700">
          {lang === 'zh' ? '价格走势' : 'Price Trend'}
        </span>
        {active && (
          <span className="tabular-nums whitespace-nowrap text-xs font-semibold text-[#5C6423]">
            {active.label} · {formatRm(active.avg)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="h-36 w-full overflow-visible"
        role="img"
        aria-label={lang === 'zh' ? '价格走势图' : 'Price trend chart'}
      >
        <defs>
          <linearGradient id="marketTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8F9A3C" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#8F9A3C" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((step) => {
          const y =
            chart.padTop + step * (chart.height - chart.padTop - chart.padBottom);
          return (
            <line
              key={step}
              x1={chart.padX}
              x2={chart.width - chart.padX}
              y1={y}
              y2={y}
              stroke="#8F9A3C"
              strokeOpacity="0.18"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        {chart.areaPath && <path d={chart.areaPath} fill="url(#marketTrendFill)" />}

        {chart.coords.length > 1 && (
          <path
            d={chart.linePath}
            fill="none"
            stroke="#8F9A3C"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {chart.coords.map((c, idx) => {
          const isSelected = idx === selectedIdx;
          const showLabel =
            isSelected ||
            idx === 0 ||
            idx === chart.coords.length - 1 ||
            idx % labelStride === 0;
          return (
            <g
              key={c.date}
              onClick={() => setSelectedIdx(idx)}
              className="cursor-pointer"
            >
              <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5 : 3.2}
                fill={isSelected ? '#8F9A3C' : 'currentColor'}
                className={isSelected ? '' : 'text-white dark:text-[#1b1e17]'}
                stroke="#8F9A3C"
                strokeWidth="2"
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={chart.height - 8}
                  textAnchor="middle"
                  className={`text-[12px] ${
                    isSelected
                      ? 'fill-[#5C6423] font-semibold'
                      : 'fill-slate-500 font-medium'
                  }`}
                >
                  {c.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
        <span className="tabular-nums">
          {lang === 'zh' ? '低' : 'Min'} {formatRm(chart.rawMin)}
        </span>
        <span className="tabular-nums">
          {lang === 'zh' ? '高' : 'Max'} {formatRm(chart.rawMax)}
        </span>
      </div>
    </div>
  );
}

function RetailSummaryCard({
  quote,
  label,
  lang,
}: {
  quote: RetailKlQuote;
  label: string;
  lang: Language;
}) {
  const isKpdn = quote.source === 'kpdn';
  const regionCode = formatRegionShort(quote.region);
  const countText = isKpdn
    ? lang === 'zh'
      ? `${quote.summary.count} 店`
      : `${quote.summary.count} stores`
    : quote.n !== null && quote.n !== undefined
    ? lang === 'zh'
      ? `${quote.n} 个报价`
      : `${quote.n} quotes`
    : null;
  const wowText =
    !isKpdn && !quote.isLastQuote
      ? renderWowDetailText(quote.wow ?? null, quote.updatedDate, quote.wowFrom ?? null, lang)
      : null;

  return (
    <div
      className={`flex h-full flex-col justify-between rounded-xl border p-3 sm:p-3.5 ${
        isKpdn
          ? 'border-[#C6DFEE] bg-[#EDF5FA]'
          : 'border-[#E5D39E] bg-[#FFFBF0]'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold ${
              isKpdn ? 'text-[#1B5E8A]' : 'text-[#9B6A12]'
            }`}
          >
            {isKpdn ? (
              <Store className="h-3.5 w-3.5 shrink-0 text-[#1B5E8A]" />
            ) : (
              <ShoppingBasket className="h-3.5 w-3.5 shrink-0 text-[#9B6A12]" />
            )}
            <span>{label}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-xs font-medium text-slate-500">
            {isKpdn ? 'KPDN' : 'FAMA'} · {regionCode}
          </span>
        </div>

        <div className="mt-2 flex items-baseline gap-1 whitespace-nowrap">
          <span
            className={`tabular-nums text-[19px] sm:text-[22px] font-bold leading-none tracking-tight ${
              quote.isLastQuote
                ? 'text-slate-500'
                : isKpdn
                ? 'text-[#1B5E8A]'
                : 'text-[#9B6A12]'
            }`}
          >
            {formatRm(quote.summary.avg)}
          </span>
          <span className="text-xs text-slate-500">
            {formatModalUnitLabel(quote.unit, lang)}
          </span>
        </div>
      </div>

      <div className="mt-2 space-y-0.5 tabular-nums text-xs leading-snug text-slate-600">
        <div className="truncate whitespace-nowrap">
          {quote.isLastQuote
            ? lang === 'zh'
              ? `旧价 ${formatShortDate(quote.updatedDate)}`
              : `Old ${formatShortDate(quote.updatedDate)}`
            : formatShortDate(quote.updatedDate)}
          {countText ? ` · ${countText}` : ''}
        </div>

        {isKpdn && (
          <div className="truncate whitespace-nowrap text-slate-500">
            {lang === 'zh' ? '区间 ' : 'Range '}
            {quote.summary.min.toFixed(2)}–{quote.summary.max.toFixed(2)}
          </div>
        )}

        {wowText && (
          <div
            className={`truncate whitespace-nowrap font-medium ${
              quote.wow !== null && quote.wow !== undefined && quote.wow > 0.005
                ? 'text-[#B42336]'
                : quote.wow !== null && quote.wow !== undefined && quote.wow < -0.005
                ? 'text-[#2E6F36]'
                : 'text-slate-500'
            }`}
          >
            {quote.wow !== null && quote.wow !== undefined && quote.wow > 0.005
              ? '▲ '
              : quote.wow !== null && quote.wow !== undefined && quote.wow < -0.005
              ? '▼ '
              : ''}
            {wowText}
          </div>
        )}
      </div>
    </div>
  );
}

export function MarketPricesPage({ lang }: MarketPricesPageProps) {
  const [dashboard, setDashboard] = useState<KlMarketDashboardResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    loadMarketFavorites()
  );
  const [showNoData, setShowNoData] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  // Detail modal
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [showTrendChart, setShowTrendChart] = useState(false);
  const [storeFilter, setStoreFilter] = useState<StoreChannelFilter>('all');
  const [storeSearch, setStoreSearch] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setIsLoading(true);
      const res = await loadKlMarketDashboard();
      if (!active) return;
      setDashboard(res);
      setIsLoading(false);
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    const res = await loadKlMarketDashboard({ force: true });
    setDashboard(res);
    setIsRefreshing(false);
  };

  const toggleFavorite = (cardId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      saveMarketFavorites(next);
      return next;
    });
  };

  const cards = dashboard?.cards ?? [];
  const hasSearch = searchQuery.trim().length > 0;

  const updatedDateShort = useMemo(() => {
    if (!dashboard) return '--';
    const d1 = dashboard.famaDate || '';
    const d2 = dashboard.kpdnDate || '';
    const latest = d1 >= d2 ? d1 : d2;
    return latest ? formatShortDate(latest) : '--';
  }, [dashboard]);

  const handleCopyAllMarketText = async () => {
    if (!dashboard?.hasAnyCache || cards.length === 0) return;

    const activeCards: KlPairedFruitCard[] = [];
    const noneCards: KlPairedFruitCard[] = [];
    for (const c of cards) {
      if (c.quoteGroup === 'none') noneCards.push(c);
      else activeCards.push(c);
    }

    const bucketMap = new Map<FruitCategoryKey, KlPairedFruitCard[]>();
    for (const cat of CATEGORY_ORDER) bucketMap.set(cat.key, []);
    for (const c of activeCards) bucketMap.get(classifyFruitCategory(c))?.push(c);

    const lines: string[] = [
      lang === 'zh'
        ? `今日行情 KL（更新 ${updatedDateShort}）`
        : `Market · KL (Upd ${updatedDateShort})`,
    ];

    for (const cat of CATEGORY_ORDER) {
      const items = bucketMap.get(cat.key) ?? [];
      if (items.length === 0) continue;
      items.sort((a, b) => Number(isFreshCard(b)) - Number(isFreshCard(a)));

      lines.push('');
      lines.push(`【${lang === 'zh' ? cat.zh : cat.en}】`);
      for (const card of items) {
        const w = card.wholesale && card.wholesale.price !== null ? card.wholesale : null;
        const r = card.retail;
        const unitLabel = formatRowUnitLabel(w?.unit ?? r?.unit, lang);
        const name = lang === 'zh' ? card.nameZh : card.nameEn;

        let wText = lang === 'zh' ? '批发 没数据' : 'Whsl No data';
        if (w && w.price !== null) {
          const sel = w.region === 'Selangor' ? ' SEL' : '';
          if (w.isLastQuote) {
            wText =
              lang === 'zh'
                ? `批发 RM ${formatNum(w.price)}（旧价 ${formatShortDate(w.date)}${sel}）`
                : `Whsl RM ${formatNum(w.price)} (Old ${formatShortDate(w.date)}${sel})`;
          } else {
            const isOver10Days = Boolean(
              w.wowFrom && w.date && dateDiffDays(w.date, w.wowFrom) > 10
            );
            const compareNote =
              isOver10Days && w.wowFrom
                ? lang === 'zh'
                  ? ` 比 ${formatShortDate(w.wowFrom)}`
                  : ` vs ${formatShortDate(w.wowFrom)}`
                : '';
            const wowPart =
              w.wow !== null && Math.abs(w.wow) >= 0.005
                ? `${w.wow > 0 ? '▲' : '▼'}${Math.abs(w.wow).toFixed(2)}${compareNote}`
                : w.wow !== null
                ? `${lang === 'zh' ? '持平' : 'Flat'}${compareNote}`
                : formatShortDate(w.date);
            wText =
              lang === 'zh'
                ? `批发 RM ${formatNum(w.price)}（${wowPart}${sel}）`
                : `Whsl RM ${formatNum(w.price)} (${wowPart}${sel})`;
          }
        }

        let rText = lang === 'zh' ? '零售 没数据' : 'Rtl No data';
        if (r) {
          const sel = r.region === 'Selangor' ? ' SEL' : '';
          const channel =
            r.source === 'fama_runcit'
              ? lang === 'zh'
                ? '巴刹'
                : 'Market'
              : lang === 'zh'
              ? '超市'
              : 'Super';
          if (r.isLastQuote) {
            rText =
              lang === 'zh'
                ? `零售 RM ${formatNum(r.summary.avg)}（旧价 ${formatShortDate(r.updatedDate)}${sel}）`
                : `Rtl RM ${formatNum(r.summary.avg)} (Old ${formatShortDate(r.updatedDate)}${sel})`;
          } else {
            const isOver10Days = Boolean(
              r.source === 'fama_runcit' &&
                r.wow !== null &&
                r.wow !== undefined &&
                r.wowFrom &&
                r.updatedDate &&
                dateDiffDays(r.updatedDate, r.wowFrom) > 10
            );
            const rWowNote =
              isOver10Days && r.wowFrom && r.wow !== null && r.wow !== undefined
                ? ` ${
                    Math.abs(r.wow) >= 0.005
                      ? `${r.wow > 0 ? '▲' : '▼'}${Math.abs(r.wow).toFixed(2)}`
                      : lang === 'zh'
                      ? '持平'
                      : 'Flat'
                  } ${lang === 'zh' ? '比' : 'vs'} ${formatShortDate(r.wowFrom)}`
                : '';
            rText =
              lang === 'zh'
                ? `零售 RM ${formatNum(r.summary.avg)}（${channel}${rWowNote}${sel}）`
                : `Rtl RM ${formatNum(r.summary.avg)} (${channel}${rWowNote}${sel})`;
          }
        }

        lines.push(`${name}（${unitLabel}）| ${wText} | ${rText}`);
      }
    }

    if (noneCards.length > 0) {
      lines.push('');
      lines.push(
        lang === 'zh'
          ? `【暂无报价（${noneCards.length} 种）】`
          : `【No quotes (${noneCards.length})】`
      );
      lines.push(
        noneCards
          .map((c) => (lang === 'zh' ? c.nameZh : c.nameEn))
          .join(lang === 'zh' ? '、' : ', ')
      );
    }

    const fullText = lines.join('\n');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(fullText);
      } else {
        throw new Error('fallback');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = fullText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 2000);
  };

  const { groupedSections, searchResultCards, noDataCards } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = cards.filter((card) => {
      if (filterTab === 'favorites' && !favorites.has(card.id)) return false;
      if (filterTab === 'movers' && !hasFreshPriceChange(card)) return false;
      if (!q) return true;
      return card.searchText.includes(q);
    });

    // When searching, show ALL matches flat (including 暂无报价 items); keep Valencia first for "橙"
    if (q) {
      const sortedSearch =
        q === '橙' || q === 'orange' || (q.includes('橙') && !q.includes('valencia'))
          ? [...filtered].sort((a, b) => {
              const aVal = a.id.includes('limau-oren-valencia') ? 0 : 1;
              const bVal = b.id.includes('limau-oren-valencia') ? 0 : 1;
              return aVal - bVal;
            })
          : filtered;
      return {
        groupedSections: [] as Array<{
          key: FruitCategoryKey;
          label: string;
          items: KlPairedFruitCard[];
        }>,
        searchResultCards: sortedSearch,
        noDataCards: [] as KlPairedFruitCard[],
      };
    }

    const active: KlPairedFruitCard[] = [];
    const none: KlPairedFruitCard[] = [];
    for (const c of filtered) {
      if (c.quoteGroup === 'none') none.push(c);
      else active.push(c);
    }

    const bucketMap = new Map<FruitCategoryKey, KlPairedFruitCard[]>();
    for (const cat of CATEGORY_ORDER) {
      bucketMap.set(cat.key, []);
    }
    for (const card of active) {
      const key = classifyFruitCategory(card);
      bucketMap.get(key)?.push(card);
    }

    const sections: Array<{
      key: FruitCategoryKey;
      label: string;
      items: KlPairedFruitCard[];
    }> = [];
    for (const cat of CATEGORY_ORDER) {
      const items = bucketMap.get(cat.key) ?? [];
      if (items.length === 0) continue;
      // Within each group, fresh quotes (<=14d) come first
      items.sort((a, b) => {
        const freshDiff = Number(isFreshCard(b)) - Number(isFreshCard(a));
        if (freshDiff !== 0) return freshDiff;
        return 0;
      });
      sections.push({
        key: cat.key,
        label: lang === 'zh' ? cat.zh : cat.en,
        items,
      });
    }

    return {
      groupedSections: sections,
      searchResultCards: [] as KlPairedFruitCard[],
      noDataCards: none,
    };
  }, [cards, filterTab, favorites, searchQuery, lang]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId]
  );

  const openCardDetail = (card: KlPairedFruitCard) => {
    if (card.quoteGroup === 'none') return;
    setSelectedCardId(card.id);
    setShowTrendChart(Boolean(card.kpdnRetail && card.kpdnRetail.stores.length === 0));
    setStoreFilter('all');
    setStoreSearch('');
  };

  const selectedKpdn = selectedCard?.kpdnRetail ?? null;
  const selectedRuncit = selectedCard?.famaRuncitRetail ?? null;
  const hasDualRetail = Boolean(selectedKpdn && selectedRuncit);

  const storeChannelCounts = useMemo(() => {
    const c = { all: 0, hypermarket: 0, supermarket: 0, wet_market: 0, other: 0 };
    const stores = selectedKpdn?.stores ?? [];
    c.all = stores.length;
    for (const s of stores) {
      if (s.channel === 'hypermarket') c.hypermarket += 1;
      else if (s.channel === 'supermarket') c.supermarket += 1;
      else if (s.channel === 'wet_market') c.wet_market += 1;
      else c.other += 1;
    }
    return c;
  }, [selectedKpdn]);

  const filteredStores = useMemo(() => {
    const stores = selectedKpdn?.stores ?? [];
    const q = storeSearch.trim().toLowerCase();
    return stores.filter((s) => {
      if (!channelMatchesFilter(s.channel, storeFilter)) return false;
      if (!q) return true;
      return [s.premiseName, s.address, s.district, s.premiseType]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [selectedKpdn, storeFilter, storeSearch]);

  const anyStale = Boolean(
    dashboard &&
      dashboard.hasAnyCache &&
      (!isOnline || !dashboard.famaUpdated || !dashboard.kpdnUpdated)
  );

  const filterTabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'favorites', label: lang === 'zh' ? '常用' : 'Fav' },
    { id: 'all', label: lang === 'zh' ? '全部' : 'All' },
    { id: 'movers', label: lang === 'zh' ? '有涨跌' : 'Changed' },
  ];

  const storeFilterTabs: Array<{
    id: StoreChannelFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: lang === 'zh' ? '全部' : 'All', count: storeChannelCounts.all },
    { id: 'hypermarket', label: lang === 'zh' ? '霸级市场' : 'Hyper', count: storeChannelCounts.hypermarket },
    { id: 'supermarket', label: lang === 'zh' ? '超市' : 'Super', count: storeChannelCounts.supermarket },
    { id: 'wet_market', label: lang === 'zh' ? '巴刹' : 'Market', count: storeChannelCounts.wet_market },
    { id: 'other', label: lang === 'zh' ? '其他' : 'Other', count: storeChannelCounts.other },
  ];

  const lowestStorePrice = selectedKpdn?.summary.min ?? null;

  const renderPriceRow = (card: KlPairedFruitCard) => {
    const isFav = favorites.has(card.id);
    const w = card.wholesale && card.wholesale.price !== null ? card.wholesale : null;
    const r = card.retail;
    const unitSource = w?.unit ?? r?.unit;
    const clickable = card.quoteGroup !== 'none';

    const wholesaleIsSel = w?.region === 'Selangor';
    const retailIsSel = r?.region === 'Selangor';

    let wSubNode: ReactNode = null;
    if (w) {
      if (w.isLastQuote) {
        wSubNode = (
          <span className="inline-flex items-center justify-center gap-0.5 text-xs leading-tight tabular-nums whitespace-nowrap text-slate-500">
            <span>
              {lang === 'zh'
                ? `旧价 ${formatShortDate(w.date)}`
                : `Old ${formatShortDate(w.date)}`}
            </span>
            {wholesaleIsSel && (
              <span className="font-semibold text-[#9B6A12]">SEL</span>
            )}
          </span>
        );
      } else {
        const isOver10Days = Boolean(
          w.wowFrom && w.date && dateDiffDays(w.date, w.wowFrom) > 10
        );
        const compareShort =
          isOver10Days && w.wowFrom
            ? lang === 'zh'
              ? `比 ${formatShortDate(w.wowFrom)}`
              : `vs ${formatShortDate(w.wowFrom)}`
            : null;

        if (w.wow !== null && Math.abs(w.wow) >= 0.005) {
          const isUp = w.wow > 0;
          wSubNode = (
            <div className="flex flex-col items-center justify-center leading-tight tabular-nums sm:flex-row sm:gap-1">
              <span className="inline-flex items-center justify-center gap-0.5 text-xs font-semibold whitespace-nowrap">
                <span className={isUp ? 'text-[#B42336]' : 'text-[#2E6F36]'}>
                  {isUp ? '▲' : '▼'}
                  {Math.abs(w.wow).toFixed(2)}
                </span>
                {wholesaleIsSel && (
                  <span className="font-semibold text-[#9B6A12]">SEL</span>
                )}
              </span>
              {compareShort && (
                <span className="whitespace-nowrap text-xs font-medium text-slate-500">
                  {compareShort}
                </span>
              )}
            </div>
          );
        } else {
          wSubNode = (
            <div className="flex flex-col items-center justify-center leading-tight tabular-nums sm:flex-row sm:gap-1">
              <span className="inline-flex items-center justify-center gap-0.5 text-xs whitespace-nowrap text-slate-500">
                <span>
                  {w.wow !== null
                    ? lang === 'zh'
                      ? '持平'
                      : 'Flat'
                    : formatShortDate(w.date)}
                </span>
                {wholesaleIsSel && (
                  <span className="font-semibold text-[#9B6A12]">SEL</span>
                )}
              </span>
              {compareShort && (
                <span className="whitespace-nowrap text-xs font-medium text-slate-500">
                  {compareShort}
                </span>
              )}
            </div>
          );
        }
      }
    }

    let rSubNode: ReactNode = null;
    if (r) {
      const isMarket = r.source === 'fama_runcit';
      const baseLabel = r.isLastQuote
        ? lang === 'zh'
          ? `旧价 ${formatShortDate(r.updatedDate)}`
          : `Old ${formatShortDate(r.updatedDate)}`
        : isMarket
        ? lang === 'zh'
          ? '巴刹'
          : 'Market'
        : lang === 'zh'
        ? '超市'
        : 'Super';

      rSubNode = (
        <span
          className={`inline-flex items-center justify-center gap-0.5 text-xs leading-tight tabular-nums whitespace-nowrap ${
            r.isLastQuote
              ? 'text-slate-500'
              : isMarket
              ? 'font-medium text-[#9B6A12]'
              : 'font-medium text-[#1B5E8A]'
          }`}
        >
          {isMarket ? (
            <ShoppingBasket
              className={`h-3.5 w-3.5 shrink-0 ${
                r.isLastQuote ? 'text-slate-500' : 'text-[#9B6A12]'
              }`}
            />
          ) : (
            <Store
              className={`h-3.5 w-3.5 shrink-0 ${
                r.isLastQuote ? 'text-slate-500' : 'text-[#1B5E8A]'
              }`}
            />
          )}
          <span>{baseLabel}</span>
          {retailIsSel && (
            <span className="font-semibold text-[#9B6A12]">SEL</span>
          )}
        </span>
      );
    }

    const displayName = lang === 'zh' ? card.nameZh : card.nameEn;
    const titleSizeClass =
      displayName.length >= 21
        ? 'text-[12px] tracking-tighter sm:text-[15px] sm:tracking-tight'
        : displayName.length >= 16
        ? 'text-[12.5px] tracking-tight sm:text-[15px]'
        : displayName.length >= 13
        ? 'text-[13.5px] tracking-tight sm:text-[16px]'
        : 'text-[14.5px] tracking-tight sm:text-[16px]';

    return (
      <div
        key={card.id}
        data-fruit-id={card.id}
        data-quote-group={card.quoteGroup}
        onClick={() => openCardDetail(card)}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        onKeyDown={(e) => {
          if (clickable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openCardDetail(card);
          }
        }}
        className={`group grid min-h-[64px] grid-cols-[minmax(0,1fr)_76px_76px] items-stretch border-b border-slate-200 sm:grid-cols-[minmax(0,1fr)_122px_114px] ${
          clickable ? 'cursor-pointer' : ''
        }`}
      >
        {/* Left column: Fruit icon + full single-line name + unit */}
        <div
          className={`flex min-w-0 items-center gap-1.5 bg-white pl-2 pr-1 py-2 transition-colors sm:gap-2.5 sm:px-4 ${
            clickable ? 'group-hover:bg-slate-50' : ''
          }`}
        >
          <FruitIcon
            id={card.id}
            nameMs={card.nameMs}
            nameZh={card.nameZh}
            size={34}
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1">
              <span
                className={`whitespace-nowrap font-bold leading-snug text-slate-900 ${titleSizeClass}`}
              >
                {displayName}
              </span>
              {isFav && (
                <Star className="h-3.5 w-3.5 shrink-0 fill-[#9B6A12] text-[#9B6A12]" />
              )}
            </div>
            <div className="mt-0.5 text-xs font-medium leading-tight text-slate-500">
              {formatRowUnitLabel(unitSource, lang)}
            </div>
          </div>
        </div>

        {/* Middle column: Wholesale (centered, soft green surface) */}
        <div
          data-col="wholesale"
          className={`flex flex-col items-center justify-center border-l border-[#CBE2CF] bg-[#F3F9F4] px-1 py-2 text-center transition-colors sm:px-3.5 ${
            clickable ? 'group-hover:bg-[#E7F5E9]' : ''
          }`}
        >
          {w && w.price !== null ? (
            <div className="flex flex-col items-center justify-center gap-0.5">
              <span
                className={`tabular-nums whitespace-nowrap text-[18px] sm:text-[20px] leading-tight ${
                  w.isLastQuote
                    ? 'font-semibold text-slate-500'
                    : 'font-bold text-[#225729]'
                }`}
              >
                {formatNum(w.price)}
              </span>
              {wSubNode}
            </div>
          ) : (
            <span className="whitespace-nowrap text-[12px] font-medium text-slate-400">
              {lang === 'zh' ? '没数据' : 'No data'}
            </span>
          )}
        </div>

        {/* Right column: Retail (centered, soft cool blue surface) */}
        <div
          data-col="retail"
          className={`flex flex-col items-center justify-center border-l border-[#C6DFEE] bg-[#EDF5FA] px-1 py-2 text-center transition-colors sm:px-3.5 ${
            clickable ? 'group-hover:bg-[#DCECF5]' : ''
          }`}
        >
          {r ? (
            <div className="flex flex-col items-center justify-center gap-0.5">
              <span
                className={`tabular-nums whitespace-nowrap text-[16px] sm:text-[17px] leading-tight ${
                  r.isLastQuote
                    ? 'font-semibold text-slate-500'
                    : 'font-bold text-[#1B5E8A]'
                }`}
              >
                {formatNum(r.summary.avg)}
              </span>
              {rSubNode}
            </div>
          ) : (
            <span className="whitespace-nowrap text-[12px] font-medium text-slate-400">
              {lang === 'zh' ? '没数据' : 'No data'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2 pb-8">
      {/* 1. Compact Title Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[18px] font-bold tracking-tight text-slate-900">
            {lang === 'zh' ? '今日行情 KL' : 'Market · KL'}
          </h2>
          <button
            type="button"
            onClick={handleCopyAllMarketText}
            disabled={isLoading || !dashboard?.hasAnyCache || cards.length === 0}
            aria-label={lang === 'zh' ? '复制全部行情文字' : 'Copy all prices as text'}
            title={lang === 'zh' ? '复制全部行情文字' : 'Copy all prices as text'}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
              copiedAll
                ? 'bg-[#EEF6EF] text-[#2E6F36]'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {copiedAll ? (
              <>
                <Check className="h-4 w-4 shrink-0" />
                <span>{lang === 'zh' ? '已复制' : 'Copied'}</span>
              </>
            ) : (
              <Copy className="h-4 w-4 shrink-0" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`tabular-nums whitespace-nowrap text-xs font-medium ${
              !isLoading && anyStale ? 'text-[#9B6A12]' : 'text-slate-600'
            }`}
          >
            {isLoading
              ? lang === 'zh'
                ? '读取中…'
                : 'Loading…'
              : anyStale
              ? lang === 'zh'
                ? `未更新 · ${updatedDateShort}`
                : `Not updated · ${updatedDateShort}`
              : lang === 'zh'
              ? `更新 ${updatedDateShort}`
              : `Upd ${updatedDateShort}`}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            aria-label={lang === 'zh' ? '刷新行情' : 'Refresh prices'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing || isLoading ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Stale warning banner */}
      {anyStale && dashboard && (
        <div className="flex items-start gap-2 rounded-xl border border-[#E5D39E] bg-[#FFF7E6] px-3 py-2 text-xs text-[#9B6A12]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {lang === 'zh' ? (
              <>
                {!isOnline
                  ? '没有网络，显示上次价格（'
                  : '部分来源读取失败，显示上次价格（'}
                <strong>未更新</strong>）
                {(!isOnline || !dashboard.famaUpdated) && dashboard.famaDate
                  ? ` · FAMA ${formatShortDate(dashboard.famaDate)}`
                  : ''}
                {(!isOnline || !dashboard.kpdnUpdated) && dashboard.kpdnDate
                  ? ` · KPDN ${formatShortDate(dashboard.kpdnDate)}`
                  : ''}
              </>
            ) : (
              <>
                {!isOnline
                  ? 'Offline; showing saved prices ('
                  : 'Some sources failed; showing saved prices ('}
                <strong>Not updated</strong>)
              </>
            )}
          </span>
        </div>
      )}

      {/* Duplicate-name warning banner */}
      {dashboard && dashboard.duplicateWarnings.length > 0 && (
        <div className="rounded-xl border border-[#E5D39E] bg-[#FFF7E6] px-3 py-2 text-xs text-[#9B6A12]">
          {lang === 'zh'
            ? `发现疑似重复名称（未自动合并）：${dashboard.duplicateWarnings
                .map((w) => w.names.join(' / '))
                .join('；')}`
            : `Possible duplicate names (not auto-merged): ${dashboard.duplicateWarnings
                .map((w) => w.names.join(' / '))
                .join('; ')}`}
        </div>
      )}

      {/* 2. Always-Visible Search Bar */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 focus-within:border-[#8F9A3C]">
        <Search className="h-4 w-4 shrink-0 text-slate-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={lang === 'zh' ? '搜索水果' : 'Search fruits'}
          className="min-h-[40px] w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={lang === 'zh' ? '清除' : 'Clear'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* 3. Filter Row: 常用 / 全部 / 有涨跌 */}
      <div className="inline-flex w-full items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 sm:w-auto">
        {filterTabs.map((tab) => {
          const active = filterTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`min-h-[34px] flex-1 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors sm:flex-initial ${
                active
                  ? 'bg-[#8F9A3C] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 4. Full-bleed (mobile) compact price table */}
      <div className="-mx-4 bg-white sm:mx-0 sm:rounded-2xl sm:border sm:border-slate-200">
        {/* Sticky Table Header docked directly under App.tsx h-16 header */}
        <div className="sticky top-16 z-20 grid grid-cols-[minmax(0,1fr)_76px_76px] items-stretch border-y border-slate-200 text-xs font-bold sm:grid-cols-[minmax(0,1fr)_122px_114px] sm:rounded-t-2xl sm:border-t-0">
          <div className="flex items-center bg-slate-50 pl-2.5 pr-1.5 py-2.5 text-slate-700 sm:rounded-tl-2xl sm:px-4">
            <span>{lang === 'zh' ? '水果' : 'Fruit'}</span>
          </div>
          <div className="flex items-center justify-center gap-1 border-l border-[#CBE2CF] bg-[#EEF6EF] px-2 py-2.5 text-[#225729] whitespace-nowrap sm:gap-1.5 sm:px-3.5">
            <Truck className="h-3 w-3 shrink-0 text-[#2E6F36] sm:h-3.5 sm:w-3.5" />
            <span>{lang === 'zh' ? '批发 RM' : 'Whsl RM'}</span>
          </div>
          <div className="flex items-center justify-center gap-1 border-l border-[#C6DFEE] bg-[#E3EFF7] px-2 py-2.5 text-[#1B5E8A] whitespace-nowrap sm:gap-1.5 sm:rounded-tr-2xl sm:px-3.5">
            <Store className="h-3 w-3 shrink-0 text-[#1B5E8A] sm:h-3.5 sm:w-3.5" />
            <span>{lang === 'zh' ? '零售 RM' : 'Rtl RM'}</span>
          </div>
        </div>

        {/* Body */}
        {isLoading ? (
          <div>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <div
                key={idx}
                className="grid min-h-[64px] animate-pulse grid-cols-[minmax(0,1fr)_76px_76px] items-stretch border-b border-slate-200 sm:grid-cols-[minmax(0,1fr)_122px_114px]"
              >
                <div className="flex items-center gap-1.5 bg-white pl-2 pr-1 py-2 sm:gap-2.5 sm:px-4">
                  <div className="h-[34px] w-[34px] shrink-0 rounded-xl bg-slate-100" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-24 rounded bg-slate-100" />
                    <div className="h-3 w-12 rounded bg-slate-100" />
                  </div>
                </div>
                <div className="flex flex-col items-center justify-center gap-1.5 border-l border-[#CBE2CF] bg-[#F3F9F4] px-1 py-2 sm:px-3.5">
                  <div className="h-5 w-12 rounded bg-slate-100" />
                  <div className="h-3 w-10 rounded bg-slate-100" />
                </div>
                <div className="flex flex-col items-center justify-center gap-1.5 border-l border-[#C6DFEE] bg-[#EDF5FA] px-1 py-2 sm:px-3.5">
                  <div className="h-4 w-11 rounded bg-slate-100" />
                  <div className="h-3 w-10 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : !dashboard?.hasAnyCache ? (
          <div className="px-6 py-12 text-center">
            <AlertTriangle className="mx-auto h-7 w-7 text-[#9B6A12]" />
            <p className="mt-2.5 text-sm font-semibold text-slate-800">
              {lang === 'zh'
                ? '未更新 · 暂时无法读取数据'
                : 'Not updated · Unable to load data'}
            </p>
            <button
              type="button"
              onClick={handleRefresh}
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#8F9A3C] px-5 text-sm font-semibold text-white hover:bg-[#7A8430]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{lang === 'zh' ? '重试' : 'Retry'}</span>
            </button>
          </div>
        ) : hasSearch ? (
          searchResultCards.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {lang === 'zh' ? '找不到匹配的水果' : 'No matching fruits'}
            </div>
          ) : (
            <div>{searchResultCards.map(renderPriceRow)}</div>
          )
        ) : groupedSections.length === 0 && noDataCards.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            {filterTab === 'favorites'
              ? lang === 'zh'
                ? '尚未收藏常用水果，点进详情页按星标即可加入'
                : 'No favorites yet. Open any fruit to star it.'
              : filterTab === 'movers'
              ? lang === 'zh'
                ? '本周暂无涨跌变化的水果'
                : 'No fruits with recent price changes'
              : lang === 'zh'
              ? '暂无数据'
              : 'No data'}
          </div>
        ) : (
          <div>
            {groupedSections.map((section) => (
              <section key={section.key} data-category={section.key}>
                <div className="flex items-center justify-between border-b border-[#D9DFB2] bg-[#F3F5E7] px-3 py-1.5 text-xs font-bold text-[#5C6423] sm:px-4">
                  <span>{section.label}</span>
                  <span className="tabular-nums font-semibold text-slate-600">
                    {section.items.length}
                  </span>
                </div>
                <div>{section.items.map(renderPriceRow)}</div>
              </section>
            ))}

            {/* Collapsible No-Data Section at the very bottom */}
            {noDataCards.length > 0 && (
              <section>
                <button
                  type="button"
                  onClick={() => setShowNoData((prev) => !prev)}
                  className="flex min-h-[48px] w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 sm:px-4"
                >
                  <span className="tabular-nums">
                    {lang === 'zh'
                      ? `暂无报价（${noDataCards.length} 种）`
                      : `No quotes (${noDataCards.length})`}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                      showNoData ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showNoData && (
                  <div>
                    {noDataCards.map((card) => {
                      const isFav = favorites.has(card.id);
                      const displayName = lang === 'zh' ? card.nameZh : card.nameEn;
                      const noDataTitleClass =
                        displayName.length >= 20
                          ? 'text-[13px] tracking-tight sm:text-[15px]'
                          : 'text-[14.5px] tracking-tight sm:text-[15px]';
                      return (
                        <div
                          key={card.id}
                          data-fruit-id={card.id}
                          className="grid min-h-[58px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-slate-200 px-3 py-2 sm:gap-3 sm:px-4"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FruitIcon
                              id={card.id}
                              nameMs={card.nameMs}
                              nameZh={card.nameZh}
                              size={34}
                            />
                            <div className="min-w-0 flex-1">
                              <div className={`whitespace-nowrap font-semibold text-slate-700 ${noDataTitleClass}`}>
                                {displayName}
                              </div>
                              <div className="truncate text-xs text-slate-500">
                                {card.nameMs}
                              </div>
                            </div>
                          </div>
                          <span className="whitespace-nowrap text-xs font-medium text-slate-500">
                            {lang === 'zh' ? '没数据' : 'No data'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleFavorite(card.id)}
                            aria-label={
                              isFav
                                ? lang === 'zh'
                                  ? '取消常用'
                                  : 'Remove favorite'
                                : lang === 'zh'
                                ? '加入常用'
                                : 'Add favorite'
                            }
                            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                              isFav
                                ? 'bg-[#FFF7E6] text-[#9B6A12]'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {/* Attribution Footer */}
      <footer className="pt-2 text-center text-xs leading-relaxed text-slate-500">
        {lang === 'zh' ? '来源 FAMA & KPDN' : 'Source: FAMA & KPDN'}
      </footer>

      {/* Full-Screen Mobile Detail Modal (centered dialog on desktop, NO FAMA id / KPDN code) */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 sm:p-4 sm:backdrop-blur-[2px]"
          onClick={() => setSelectedCardId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full flex-col overflow-hidden bg-white sm:h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl"
          >
            {/* 1. Header: Fruit icon, Chinese name, Malay name, favorite star, close */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <FruitIcon
                  id={selectedCard.id}
                  nameMs={selectedCard.nameMs}
                  nameZh={selectedCard.nameZh}
                  size={44}
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[17px] font-bold leading-snug text-slate-900">
                    {lang === 'zh' ? selectedCard.nameZh : selectedCard.nameEn}
                  </h3>
                  <div className="truncate text-xs font-medium leading-snug text-slate-600">
                    {selectedCard.nameMs}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleFavorite(selectedCard.id)}
                  aria-label={
                    favorites.has(selectedCard.id)
                      ? lang === 'zh'
                        ? '取消常用'
                        : 'Remove favorite'
                      : lang === 'zh'
                      ? '加入常用'
                      : 'Add favorite'
                  }
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                    favorites.has(selectedCard.id)
                      ? 'bg-[#FFF7E6] text-[#9B6A12]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Star
                    className={`h-4 w-4 ${
                      favorites.has(selectedCard.id) ? 'fill-current' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCardId(null)}
                  aria-label={lang === 'zh' ? '关闭' : 'Close'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body: crisp single-line summary + store quotes immediately visible */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">
              {/* 2. Side-by-side Wholesale & Primary Retail (plus single-line 巴刹 card below when both exist) */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5 items-stretch">
                  {/* Left: Wholesale (批发) */}
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[#CBE2CF] bg-[#F3F9F4] p-3 sm:p-3.5">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold text-[#225729]">
                          <Truck className="h-3.5 w-3.5 shrink-0 text-[#2E6F36]" />
                          <span>{lang === 'zh' ? '批发' : 'Wholesale'}</span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-xs font-medium text-slate-500">
                          FAMA
                          {selectedCard.wholesale?.region
                            ? ` · ${formatRegionShort(selectedCard.wholesale.region)}`
                            : ''}
                        </span>
                      </div>

                      {selectedCard.wholesale &&
                      selectedCard.wholesale.price !== null ? (
                        <div className="mt-2 flex items-baseline gap-1 whitespace-nowrap">
                          <span
                            className={`tabular-nums text-[19px] sm:text-[22px] font-bold leading-none tracking-tight ${
                              selectedCard.wholesale.isLastQuote
                                ? 'text-slate-500'
                                : 'text-[#225729]'
                            }`}
                          >
                            {formatRm(selectedCard.wholesale.price)}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatModalUnitLabel(selectedCard.wholesale.unit, lang)}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2.5 text-sm font-medium text-slate-500">
                          {lang === 'zh' ? '没数据' : 'No data'}
                        </div>
                      )}
                    </div>

                    {selectedCard.wholesale &&
                      selectedCard.wholesale.price !== null && (
                        <div className="mt-2 space-y-0.5 tabular-nums text-xs leading-snug text-slate-600">
                          <div className="truncate whitespace-nowrap">
                            {selectedCard.wholesale.isLastQuote
                              ? lang === 'zh'
                                ? `旧价 ${formatShortDate(selectedCard.wholesale.date)}`
                                : `Old ${formatShortDate(selectedCard.wholesale.date)}`
                              : formatShortDate(selectedCard.wholesale.date)}
                            {selectedCard.wholesale.n !== null
                              ? lang === 'zh'
                                ? ` · ${selectedCard.wholesale.n} 个报价`
                                : ` · ${selectedCard.wholesale.n} quotes`
                              : ''}
                          </div>

                          {!selectedCard.wholesale.isLastQuote &&
                            renderWowDetailText(
                              selectedCard.wholesale.wow,
                              selectedCard.wholesale.date,
                              selectedCard.wholesale.wowFrom,
                              lang
                            ) && (
                              <div
                                className={`truncate whitespace-nowrap font-medium ${
                                  selectedCard.wholesale.wow !== null &&
                                  selectedCard.wholesale.wow > 0.005
                                    ? 'text-[#B42336]'
                                    : selectedCard.wholesale.wow !== null &&
                                      selectedCard.wholesale.wow < -0.005
                                    ? 'text-[#2E6F36]'
                                    : 'text-slate-500'
                                }`}
                              >
                                {selectedCard.wholesale.wow !== null &&
                                selectedCard.wholesale.wow > 0.005
                                  ? '▲ '
                                  : selectedCard.wholesale.wow !== null &&
                                    selectedCard.wholesale.wow < -0.005
                                  ? '▼ '
                                  : ''}
                                {renderWowDetailText(
                                  selectedCard.wholesale.wow,
                                  selectedCard.wholesale.date,
                                  selectedCard.wholesale.wowFrom,
                                  lang
                                )}
                              </div>
                            )}
                        </div>
                      )}
                  </div>

                  {/* Right: Primary Retail (超市 or 巴刹) */}
                  {selectedKpdn ? (
                    <RetailSummaryCard
                      quote={selectedKpdn}
                      label={lang === 'zh' ? '超市' : 'Supermarket'}
                      lang={lang}
                    />
                  ) : selectedRuncit ? (
                    <RetailSummaryCard
                      quote={selectedRuncit}
                      label={lang === 'zh' ? '巴刹' : 'Market'}
                      lang={lang}
                    />
                  ) : (
                    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5">
                      <div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-slate-700">
                          <Store className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          <span>{lang === 'zh' ? '零售' : 'Retail'}</span>
                        </div>
                        <div className="mt-2.5 text-sm font-medium text-slate-500">
                          {lang === 'zh' ? '没数据' : 'No data'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Full-width 巴刹 (FAMA Runcit) strip when fruit has BOTH 超市 and 巴刹 */}
                {hasDualRetail && selectedRuncit && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5D39E] bg-[#FFFBF0] px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-[#9B6A12]">
                        <ShoppingBasket className="h-3.5 w-3.5 shrink-0 text-[#9B6A12]" />
                        <span>{lang === 'zh' ? '巴刹' : 'Market'}</span>
                      </div>
                      <div className="mt-0.5 truncate whitespace-nowrap tabular-nums text-xs text-slate-600">
                        FAMA · {formatRegionShort(selectedRuncit.region)} ·{' '}
                        {selectedRuncit.isLastQuote
                          ? lang === 'zh'
                            ? `旧价 ${formatShortDate(selectedRuncit.updatedDate)}`
                            : `Old ${formatShortDate(selectedRuncit.updatedDate)}`
                          : formatShortDate(selectedRuncit.updatedDate)}
                        {selectedRuncit.n !== null &&
                        selectedRuncit.n !== undefined
                          ? lang === 'zh'
                            ? ` · ${selectedRuncit.n} 个报价`
                            : ` · ${selectedRuncit.n} quotes`
                          : ''}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-baseline gap-1 whitespace-nowrap">
                      <span
                        className={`tabular-nums text-[19px] font-bold leading-none ${
                          selectedRuncit.isLastQuote
                            ? 'text-slate-500'
                            : 'text-[#9B6A12]'
                        }`}
                      >
                        {formatRm(selectedRuncit.summary.avg)}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatModalUnitLabel(selectedRuncit.unit, lang)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Spread (only when both sides <=14d and same unit) */}
              {selectedCard.spread !== null && selectedCard.spreadUnit && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-700">
                    {selectedCard.spreadIsMarket
                      ? lang === 'zh'
                        ? '差价（巴刹）'
                        : 'Spread (Market)'
                      : lang === 'zh'
                      ? '差价'
                      : 'Spread'}
                  </span>
                  <span
                    className={`whitespace-nowrap tabular-nums text-[16px] font-bold ${
                      selectedCard.spread >= 0
                        ? 'text-[#5C6423]'
                        : 'text-[#B42336]'
                    }`}
                  >
                    {selectedCard.approxSpread ? (lang === 'zh' ? '约 ' : '~') : ''}
                    {selectedCard.spread < 0 ? '-' : ''}
                    {formatRm(Math.abs(selectedCard.spread))}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      {formatModalUnitLabel(selectedCard.spreadUnit, lang)}
                    </span>
                  </span>
                </div>
              )}

              {/* 4. Compact Price Trend Bar (collapsible so 分店报价 shows immediately above the fold) */}
              {selectedKpdn && selectedKpdn.trendPoints.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowTrendChart((prev) => !prev)}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left transition-colors hover:bg-slate-100"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="whitespace-nowrap text-xs font-bold text-slate-700">
                        {lang === 'zh' ? '价格走势' : 'Price Trend'}
                      </span>
                      <span className="truncate whitespace-nowrap tabular-nums text-xs text-slate-500">
                        {selectedKpdn.trendPoints[0]?.label}–
                        {selectedKpdn.trendPoints[selectedKpdn.trendPoints.length - 1]?.label}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {selectedKpdn.trendPoints.length >= 2 && (
                        <TrendBadge pct={selectedKpdn.trendPct} />
                      )}
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                          showTrendChart ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {showTrendChart && (
                    <div className="space-y-1.5">
                      <PriceTrendChart points={selectedKpdn.trendPoints} lang={lang} />
                      <div className="text-xs text-slate-600 tabular-nums">
                        {lang === 'zh'
                          ? `截至 ${formatShortDate(selectedKpdn.updatedDate)} · ${selectedKpdn.summary.count} 店均价`
                          : `As of ${formatShortDate(selectedKpdn.updatedDate)} · ${selectedKpdn.summary.count} stores`}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. Store-by-store quotes (immediately visible above the fold for KPDN items) */}
              {selectedKpdn && selectedKpdn.stores.length > 0 && (
                <section className="space-y-2 border-t border-slate-200 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {lang === 'zh'
                        ? `分店报价 (${selectedKpdn.stores.length})`
                        : `Store Quotes (${selectedKpdn.stores.length})`}
                    </h4>
                    <span className="text-xs text-slate-500">
                      {formatRegionShort(selectedKpdn.region)} · KPDN
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {storeFilterTabs.map((ft) => {
                      const active = storeFilter === ft.id;
                      return (
                        <button
                          key={ft.id}
                          type="button"
                          onClick={() => setStoreFilter(ft.id)}
                          className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#8F9A3C] bg-[#F3F5E7] text-[#5C6423]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {ft.label}
                          <span className="tabular-nums ml-1 opacity-75">
                            {ft.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 focus-within:border-[#8F9A3C]">
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <input
                      type="text"
                      value={storeSearch}
                      onChange={(e) => setStoreSearch(e.target.value)}
                      placeholder={
                        lang === 'zh'
                          ? '搜分店 NSK / Lotus / AEON / 街名'
                          : 'Search NSK / Lotus / AEON / street'
                      }
                      className="min-h-[38px] w-full min-w-0 bg-transparent text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none"
                    />
                    {storeSearch && (
                      <button
                        type="button"
                        onClick={() => setStoreSearch('')}
                        aria-label={lang === 'zh' ? '清除' : 'Clear'}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {filteredStores.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <Store className="h-6 w-6 text-slate-500" />
                      <p className="mt-2 text-xs font-medium text-slate-500">
                        {lang === 'zh' ? '没有符合条件的分店' : 'No matching stores'}
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 border-t border-slate-200">
                      {filteredStores.map((store) => {
                        const isCheapest =
                          lowestStorePrice !== null &&
                          store.price <= lowestStorePrice + 0.001;
                        return (
                          <li
                            key={`${store.premiseCode}-${selectedKpdn.itemCode}`}
                            className="flex items-start justify-between gap-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="break-words text-[14px] font-semibold leading-snug text-slate-900">
                                {store.premiseName}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-slate-600">
                                <span>{store.district}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatChannelLabel(store, lang)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {formatShortDate(store.date)}
                                </span>
                              </div>
                              {store.address && (
                                <div className="mt-0.5 truncate text-xs text-slate-500">
                                  {store.address}
                                </div>
                              )}
                            </div>

                            <div className="shrink-0 text-right">
                              <div
                                className={`tabular-nums whitespace-nowrap text-[16px] font-bold leading-tight ${
                                  isCheapest ? 'text-[#2E6F36]' : 'text-slate-900'
                                }`}
                              >
                                {formatRm(store.price)}
                              </div>
                              <div className="mt-0.5 whitespace-nowrap text-xs text-slate-500">
                                {formatModalUnitLabel(selectedKpdn.unit, lang)}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
