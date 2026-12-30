import { apiUrl } from '../utils/api';
import {
  FamaQuote,
  FamaSnapshot,
  fetchFamaKlFruits,
  getFamaDisplayName,
  MarketRegion,
} from './famaService';
import {
  PriceRange,
  StoreQuote,
  TrendPoint,
} from './marketPriceService';

export type AvailabilityTier = 'both' | 'one' | 'none';
export type RetailSource = 'kpdn' | 'fama_runcit';
export type QuoteGroup = 'both_fresh' | 'one_fresh' | 'last_only' | 'none';

export interface RetailKlQuote {
  source: RetailSource; // 'kpdn' = 超市零售, 'fama_runcit' = 巴刹零售
  itemCode?: string; // KPDN code (undefined for fama_runcit)
  famaId?: string; // FAMA id (undefined for kpdn)
  kpdnName: string; // official Malay name
  unit: string; // normalized: '1 kg' | '1 pc'
  officialUnit: string;
  region: MarketRegion; // 'KL' | 'Selangor'
  isLastQuote: boolean; // true when age > 14 days
  summary: PriceRange;
  updatedDate: string; // YYYY-MM-DD
  wow?: number | null; // for fama_runcit fresh quotes only
  wowFrom?: string | null;
  n?: number | null; // for fama_runcit quote count
  stores: StoreQuote[];
  trendPoints: TrendPoint[];
  trendPct: number;
}

export interface KpdnServerItem {
  itemCode: string;
  kpdnName: string;
  officialUnit: string;
  unit: string;
  region: MarketRegion | null;
  isLastQuote?: boolean;
  updatedDate: string;
  summary: PriceRange | null;
  trendPoints: TrendPoint[];
  trendPct: number;
  stores: StoreQuote[];
}

export interface KpdnServerSnapshot {
  updatedDate: string;
  fetchedAt: number;
  monthsChecked?: string[];
  stale?: boolean;
  items: KpdnServerItem[];
}

export interface DuplicateNameWarning {
  normalizedKey: string;
  names: string[];
}

export interface KlPairedFruitCard {
  id: string; // stable id for favorites & keys
  nameZh: string;
  nameEn: string;
  nameMs: string; // combined or primary Malay name for subtitle
  searchText: string;
  isPaired: boolean;
  approxSpread: boolean; // true ONLY for Betik Biasa = Betik Sekaki when using KPDN
  wholesale: FamaQuote | null; // FAMA Borong ONLY
  retail: RetailKlQuote | null; // KPDN fresh -> FAMA Runcit fresh -> KPDN last -> FAMA Runcit last -> null
  kpdnRetail: RetailKlQuote | null; // KPDN supermarket quote (for dual-retail detail display)
  famaRuncitRetail: RetailKlQuote | null; // FAMA Runcit market quote (for dual-retail detail display)
  retailMeta?: { itemCode: string; kpdnName: string; unit: string };
  famaIds?: string[]; // includes merged ids e.g. ['manggis-import-2', 'manggis-import']
  spread: number | null; // ONLY when BOTH wholesale and retail are <=14d AND same unit
  spreadUnit: string | null;
  spreadIsMarket: boolean; // true when spread uses FAMA Runcit (巴刹)
  tier: AvailabilityTier; // both -> one -> none
  quoteGroup: QuoteGroup; // both_fresh | one_fresh | last_only | none
}

export interface KlMarketDashboardResult {
  cards: KlPairedFruitCard[];
  famaDate: string;
  kpdnDate: string;
  famaUpdated: boolean;
  kpdnUpdated: boolean;
  hasAnyCache: boolean;
  fetchedAt: number;
  duplicateWarnings: DuplicateNameWarning[];
  errorMessage?: string;
}

const CACHE_KEY = 'fruitledger_kl_market_cache_v5';
const FAVORITES_KEY = 'fruitledger_kl_market_favorites_v1';
const ONE_HOUR_MS = 60 * 60 * 1000;

interface FixedPairRule {
  kpdnName: string;
  famaId: string;
  approxSpread: boolean;
  overrideNameZh?: string;
  overrideNameEn?: string;
}

const FIXED_PAIRINGS: FixedPairRule[] = [
  { kpdnName: 'PISANG BERANGAN', famaId: 'pisang-berangan', approxSpread: false },
  { kpdnName: 'PISANG EMAS', famaId: 'pisang-mas', approxSpread: false },
  {
    kpdnName: 'DRAGON FRUIT MERAH',
    famaId: 'buah-naga-pitaya-isi-merah',
    approxSpread: false,
  },
  { kpdnName: 'JAMBU BATU BERBIJI', famaId: 'jambu-batu', approxSpread: false },
  {
    kpdnName: 'JAMBU BATU TANPA BIJI',
    famaId: 'jambu-batu-tanpa-biji',
    approxSpread: false,
  },
  {
    kpdnName: 'TEMBIKAI MERAH BERBIJI',
    famaId: 'tembikai-merah',
    approxSpread: false,
  },
  {
    kpdnName: 'TEMBIKAI MERAH TANPA BIJI',
    famaId: 'tembikai-merah-tanpa-biji',
    approxSpread: false,
  },
  {
    kpdnName: 'LAI KUNING (SAIZ M)',
    famaId: 'lai-kuning',
    approxSpread: false,
  },
  { kpdnName: 'BETIK BIASA', famaId: 'betik-sekaki', approxSpread: true },
  {
    kpdnName: 'LIMAU KASTURI',
    famaId: 'limau-kasturi',
    approxSpread: false,
    overrideNameZh: '酸柑',
    overrideNameEn: 'Calamansi Lime',
  },
  {
    kpdnName: 'LIMAU NIPIS',
    famaId: 'limau-nipis',
    approxSpread: false,
    overrideNameZh: '青柠',
    overrideNameEn: 'Key Lime',
  },
  {
    kpdnName: 'TEMBIKAI SUSU',
    famaId: 'tembikai-wangi-honey-dew',
    approxSpread: false,
    overrideNameZh: '蜜瓜',
    overrideNameEn: 'Honeydew',
  },
  {
    kpdnName: 'OREN VALENCIA (SAIZ M)',
    famaId: 'limau-oren-valencia',
    approxSpread: false,
    overrideNameZh: '橙 (Valencia)',
    overrideNameEn: 'Valencia Orange',
  },
  {
    kpdnName: 'EPAL HIJAU GRANNY SMITH (SAIZ M)',
    famaId: 'epal-hijau',
    approxSpread: false,
    overrideNameZh: '青苹果',
    overrideNameEn: 'Green Apple',
  },
];

// Unique Chinese/English names for KPDN-only BUAH-BUAHAN items (no collisions with FAMA cards)
const KPDN_SOLO_NAME_OVERRIDES: Record<string, { zh: string; en: string }> = {
  '25': { zh: '黄梨 (综合)', en: 'Pineapple (Assorted)' },
  '26': { zh: '有籽青葡萄', en: 'Seeded Green Grapes' },
  '27': { zh: '有籽红葡萄', en: 'Seeded Red Grapes' },
  '1486': { zh: '红苹果 (Red Delicious)', en: 'Red Apple (Red Delicious)' },
};

interface KpdnNameRule {
  match: RegExp;
  nameZh: string;
  nameEn: string;
  keywords: string[];
}

const KPDN_NAME_RULES: KpdnNameRule[] = [
  { match: /\bBETIK\b/i, nameZh: '木瓜', nameEn: 'Papaya', keywords: ['papaya', 'betik', '木瓜'] },
  { match: /\bPISANG\s+BERANGAN\b/i, nameZh: '香蕉 (Berangan)', nameEn: 'Banana Berangan', keywords: ['banana', 'pisang', 'berangan', '香蕉'] },
  { match: /\bPISANG\s+EMAS\b/i, nameZh: '皇帝蕉 (Emas)', nameEn: 'Pisang Emas', keywords: ['banana', 'pisang', 'emas', '香蕉', '皇帝蕉'] },
  { match: /\bPISANG\b/i, nameZh: '香蕉', nameEn: 'Banana', keywords: ['banana', 'pisang', '香蕉'] },
  { match: /\bTEMBIKAI\s+MERAH\s+TANPA\s+BIJI\b/i, nameZh: '无籽红肉西瓜', nameEn: 'Seedless Watermelon', keywords: ['watermelon', 'seedless', 'tembikai', '西瓜', '无籽'] },
  { match: /\bTEMBIKAI\s+MERAH\s+BERBIJI\b/i, nameZh: '红肉西瓜', nameEn: 'Red Watermelon', keywords: ['watermelon', 'tembikai', 'merah', '西瓜', '红肉'] },
  { match: /\bTEMBIKAI\s+SUSU\b/i, nameZh: '蜜瓜', nameEn: 'Honeydew', keywords: ['honeydew', 'melon', 'tembikai susu', '蜜瓜', '香瓜'] },
  { match: /\bTEMBIKAI\b/i, nameZh: '西瓜', nameEn: 'Watermelon', keywords: ['watermelon', 'tembikai', '西瓜'] },
  { match: /\b(DRAGON\s+FRUIT|BUAH\s+NAGA)\s+MERAH\b/i, nameZh: '红肉火龙果', nameEn: 'Red Dragon Fruit', keywords: ['dragon fruit', 'buah naga', '火龙果'] },
  { match: /\b(NENAS|NANAS)\b/i, nameZh: '黄梨', nameEn: 'Pineapple', keywords: ['pineapple', 'nanas', 'nenas', '黄梨', '凤梨'] },
  { match: /\bJAMBU\s+BATU\s+TANPA\s+BIJI\b/i, nameZh: '无籽番石榴', nameEn: 'Seedless Guava', keywords: ['guava', 'seedless', 'jambu', '番石榴', '芭乐'] },
  { match: /\bJAMBU\s+BATU\s+BERBIJI\b/i, nameZh: '番石榴', nameEn: 'Guava', keywords: ['guava', 'jambu', '番石榴', '芭乐'] },
  { match: /\bLIMAU\s+KASTURI\b/i, nameZh: '酸柑', nameEn: 'Calamansi Lime', keywords: ['calamansi', 'lime', 'limau kasturi', '酸柑', '桔子'] },
  { match: /\bLIMAU\s+NIPIS\b/i, nameZh: '青柠', nameEn: 'Key Lime', keywords: ['lime', 'limau nipis', '青柠', '莱姆'] },
  { match: /\bEPAL\s+FUJI\b/i, nameZh: '富士苹果', nameEn: 'Fuji Apple', keywords: ['apple', 'fuji', 'epal', '苹果', '富士'] },
  { match: /\bEPAL\s+GALA\b/i, nameZh: '嘎啦苹果', nameEn: 'Gala Apple', keywords: ['apple', 'gala', 'epal', '苹果', '嘎啦'] },
  { match: /\bEPAL\s+HIJAU\b/i, nameZh: '青苹果', nameEn: 'Green Apple', keywords: ['apple', 'green', 'granny smith', 'epal hijau', '青苹果', '苹果'] },
  { match: /\bEPAL\s+MERAH\b/i, nameZh: '红苹果', nameEn: 'Red Apple', keywords: ['apple', 'red', 'red delicious', 'epal merah', '红苹果', '苹果'] },
  { match: /\bOREN\s+VALENCIA\b/i, nameZh: '橙 (Valencia)', nameEn: 'Valencia Orange', keywords: ['orange', 'valencia', 'oren', '橙'] },
  { match: /\bOREN\s+NAVEL\b/i, nameZh: '脐橙', nameEn: 'Navel Orange', keywords: ['orange', 'navel', 'oren', '橙', '脐橙'] },
  { match: /\bANGGUR\s+HIJAU\b/i, nameZh: '青葡萄', nameEn: 'Green Grapes', keywords: ['grapes', 'green', 'anggur hijau', '葡萄', '青提'] },
  { match: /\bANGGUR\s+MERAH\b/i, nameZh: '红葡萄', nameEn: 'Red Grapes', keywords: ['grapes', 'red', 'anggur merah', '葡萄', '红提'] },
  { match: /\bLAI\s+KUNING\b/i, nameZh: '黄皮梨 (Lai Kuning)', nameEn: 'Yellow Pear', keywords: ['pear', 'lai', 'kuning', '梨', '黄皮梨', '雪梨'] },
  { match: /\bLEMON\b/i, nameZh: '柠檬', nameEn: 'Lemon', keywords: ['lemon', '柠檬'] },
];

interface PersistedCachePayload {
  savedAt: number;
  fama: FamaSnapshot | null;
  kpdn: KpdnServerSnapshot | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeName(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, ' ');
}

/** Strip spaces and punctuation/symbols to detect potential duplicate fruit names */
function stripNameKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function describeKpdnItem(item: KpdnServerItem): {
  nameZh: string;
  nameEn: string;
  keywords: string[];
} {
  const override = KPDN_SOLO_NAME_OVERRIDES[item.itemCode];
  const rule = KPDN_NAME_RULES.find((r) => r.match.test(item.kpdnName));
  const fallback = toTitleCase(item.kpdnName);
  return {
    nameZh: override?.zh ?? rule?.nameZh ?? fallback,
    nameEn: override?.en ?? rule?.nameEn ?? fallback,
    keywords: [item.kpdnName.toLowerCase(), ...(rule?.keywords ?? [])],
  };
}

function loadCache(): PersistedCachePayload | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCachePayload>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    return {
      savedAt: parsed.savedAt,
      fama: parsed.fama ?? null,
      kpdn: parsed.kpdn ?? null,
    };
  } catch {
    return null;
  }
}

function saveCache(payload: PersistedCachePayload): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    if (payload.kpdn) {
      const compact: PersistedCachePayload = {
        savedAt: payload.savedAt,
        fama: payload.fama,
        kpdn: {
          ...payload.kpdn,
          items: payload.kpdn.items.map((item) => ({ ...item, stores: [] })),
        },
      };
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage errors in restricted webviews
      }
    }
  }
}

export function loadMarketFavorites(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function saveMarketFavorites(favs: Set<string>): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(favs)));
  } catch {
    // Ignore storage errors
  }
}

function toKpdnRetailQuote(item: KpdnServerItem): RetailKlQuote | null {
  if (!item.summary || !item.region) return null;
  return {
    source: 'kpdn',
    itemCode: item.itemCode,
    kpdnName: item.kpdnName,
    unit: item.unit,
    officialUnit: item.officialUnit,
    region: item.region,
    isLastQuote: Boolean(item.isLastQuote),
    summary: item.summary,
    updatedDate: item.updatedDate,
    stores: Array.isArray(item.stores) ? item.stores : [],
    trendPoints: Array.isArray(item.trendPoints) ? item.trendPoints : [],
    trendPct: typeof item.trendPct === 'number' ? item.trendPct : 0,
  };
}

function toFamaRuncitRetailQuote(quote: FamaQuote | undefined): RetailKlQuote | null {
  if (!quote || quote.price === null || !quote.region || !quote.date) return null;
  return {
    source: 'fama_runcit',
    famaId: quote.id,
    kpdnName: quote.name,
    unit: quote.unit,
    officialUnit: quote.officialUnit,
    region: quote.region,
    isLastQuote: quote.isLastQuote,
    summary: {
      min: quote.price,
      avg: quote.price,
      max: quote.price,
      count: quote.n ?? 0,
    },
    updatedDate: quote.date,
    wow: quote.isLastQuote ? null : quote.wow,
    wowFrom: quote.isLastQuote ? null : quote.wowFrom,
    n: quote.n,
    stores: [],
    trendPoints: [],
    trendPct: 0,
  };
}

/**
 * Exact C retail rule:
 * 1. KPDN fresh (<=14d) -> 超市零售
 * 2. FAMA Runcit fresh (<=14d) -> 巴刹零售
 * 3. KPDN last quote (>14d) -> 超市零售 (grey)
 * 4. FAMA Runcit last quote (>14d) -> 巴刹零售 (grey)
 * 5. Neither -> null (没数据)
 * NEVER average KPDN supermarket and FAMA Runcit market prices together.
 */
function pickRetailQuote(
  kpdn: RetailKlQuote | null,
  runcit: RetailKlQuote | null
): RetailKlQuote | null {
  if (kpdn && !kpdn.isLastQuote) return kpdn;
  if (runcit && !runcit.isLastQuote) return runcit;
  if (kpdn) return kpdn;
  if (runcit) return runcit;
  return null;
}

function computeSpread(
  wholesale: FamaQuote | null,
  retail: RetailKlQuote | null
): { spread: number | null; spreadUnit: string | null; spreadIsMarket: boolean } {
  // ONLY compute spread when BOTH sides are fresh (<=14d) AND same unit
  if (
    !wholesale ||
    wholesale.price === null ||
    wholesale.isLastQuote ||
    !retail ||
    retail.isLastQuote
  ) {
    return { spread: null, spreadUnit: null, spreadIsMarket: false };
  }
  if (wholesale.unit !== retail.unit) {
    return { spread: null, spreadUnit: null, spreadIsMarket: false };
  }
  return {
    spread: round2(retail.summary.avg - wholesale.price),
    spreadUnit: wholesale.unit,
    spreadIsMarket: retail.source === 'fama_runcit',
  };
}

function computeTier(
  wholesale: FamaQuote | null,
  retail: RetailKlQuote | null
): AvailabilityTier {
  const hasWholesale = Boolean(wholesale && wholesale.price !== null);
  const hasRetail = Boolean(retail);
  if (hasWholesale && hasRetail) return 'both';
  if (hasWholesale || hasRetail) return 'one';
  return 'none';
}

function computeQuoteGroup(
  wholesale: FamaQuote | null,
  retail: RetailKlQuote | null
): QuoteGroup {
  const hasFreshW = Boolean(wholesale && wholesale.price !== null && !wholesale.isLastQuote);
  const hasAnyW = Boolean(wholesale && wholesale.price !== null);
  const hasFreshR = Boolean(retail && !retail.isLastQuote);
  const hasAnyR = Boolean(retail);

  if (hasFreshW && hasFreshR) return 'both_fresh';
  if (hasFreshW || hasFreshR) return 'one_fresh';
  if (hasAnyW || hasAnyR) return 'last_only';
  return 'none';
}

function cardSortRank(card: KlPairedFruitCard): number {
  if (card.quoteGroup === 'both_fresh') {
    return card.retail?.source === 'kpdn' ? 0 : 1;
  }
  if (card.quoteGroup === 'one_fresh') return 2;
  if (card.quoteGroup === 'last_only') return 3;
  return 4;
}

/** Detect any new unmerged cards whose normalized names collide after stripping spaces/symbols */
function detectDuplicateWarnings(cards: KlPairedFruitCard[]): DuplicateNameWarning[] {
  const byKey = new Map<string, Array<{ cardId: string; label: string }>>();
  const add = (rawName: string, cardId: string) => {
    const key = stripNameKey(rawName);
    if (!key) return;
    const list = byKey.get(key) ?? [];
    if (!list.some((x) => x.cardId === cardId)) {
      list.push({ cardId, label: rawName });
      byKey.set(key, list);
    }
  };

  for (const card of cards) {
    // Check primary Malay name parts separated by " / " only if unpaired, otherwise whole card label
    if (!card.isPaired) {
      add(card.nameMs, card.id);
    } else {
      const parts = card.nameMs.split(' / ');
      for (const p of parts) add(p, card.id);
    }
  }

  const warnings: DuplicateNameWarning[] = [];
  for (const [key, list] of byKey.entries()) {
    if (list.length > 1) {
      warnings.push({
        normalizedKey: key,
        names: list.map((x) => x.label),
      });
    }
  }
  return warnings;
}

function buildPairedCards(
  fama: FamaSnapshot | null,
  kpdn: KpdnServerSnapshot | null
): KlPairedFruitCard[] {
  const famaById = new Map((fama?.fruits ?? []).map((f) => [f.id, f]));
  const kpdnByNormName = new Map(
    (kpdn?.items ?? []).map((k) => [normalizeName(k.kpdnName), k])
  );

  const usedFamaIds = new Set<string>();
  const usedKpdnCodes = new Set<string>();
  const cards: KlPairedFruitCard[] = [];

  // 1. Fixed pairings (14 KPDN = FAMA pairs; always kept visible even when KPDN fails)
  for (const rule of FIXED_PAIRINGS) {
    const famaItem = famaById.get(rule.famaId) ?? null;
    const kpdnItem = kpdnByNormName.get(normalizeName(rule.kpdnName)) ?? null;
    if (!famaItem && !kpdnItem) continue;

    if (famaItem) usedFamaIds.add(famaItem.id);
    if (kpdnItem) usedKpdnCodes.add(kpdnItem.itemCode);

    const kpdnDesc = kpdnItem ? describeKpdnItem(kpdnItem) : null;
    const wholesale = famaItem?.borong ?? null;
    const kpdnRetail = kpdnItem ? toKpdnRetailQuote(kpdnItem) : null;
    const famaRuncitRetail = toFamaRuncitRetailQuote(famaItem?.runcit);
    const retail = pickRetailQuote(kpdnRetail, famaRuncitRetail);
    const { spread, spreadUnit, spreadIsMarket } = computeSpread(wholesale, retail);
    const tier = computeTier(wholesale, retail);
    const quoteGroup = computeQuoteGroup(wholesale, retail);

    const famaDisplay = famaItem
      ? getFamaDisplayName(famaItem.id, famaItem.name)
      : null;

    const nameZh =
      rule.overrideNameZh ||
      kpdnDesc?.nameZh ||
      famaDisplay?.zh ||
      rule.kpdnName;
    const nameEn =
      rule.overrideNameEn ||
      kpdnDesc?.nameEn ||
      famaDisplay?.en ||
      rule.kpdnName;
    const nameMs =
      famaItem && kpdnItem
        ? normalizeName(famaItem.name) === normalizeName(kpdnItem.kpdnName)
          ? famaItem.name
          : `${famaItem.name} / ${kpdnItem.kpdnName}`
        : famaItem?.name || kpdnItem?.kpdnName || rule.kpdnName;

    cards.push({
      id: `pair:${rule.famaId}`,
      nameZh,
      nameEn,
      nameMs,
      searchText: [
        nameZh,
        nameEn,
        nameMs,
        famaItem?.name ?? '',
        famaItem?.id ?? '',
        ...(famaItem?.mergedIds ?? []),
        kpdnItem?.kpdnName ?? '',
        kpdnItem?.itemCode ?? '',
        ...(kpdnDesc?.keywords ?? []),
      ]
        .join(' ')
        .toLowerCase(),
      isPaired: true,
      approxSpread: Boolean(rule.approxSpread && retail?.source === 'kpdn'),
      wholesale,
      retail,
      kpdnRetail,
      famaRuncitRetail,
      retailMeta: kpdnItem
        ? {
            itemCode: kpdnItem.itemCode,
            kpdnName: kpdnItem.kpdnName,
            unit: kpdnItem.unit,
          }
        : undefined,
      famaIds: famaItem?.mergedIds ?? (famaItem ? [famaItem.id] : undefined),
      spread,
      spreadUnit,
      spreadIsMarket,
      tier,
      quoteGroup,
    });
  }

  // 2. Remaining FAMA fruits (using FAMA Runcit as retail when available)
  for (const famaItem of fama?.fruits ?? []) {
    if (usedFamaIds.has(famaItem.id)) continue;
    const wholesale = famaItem.borong;
    const famaRuncitRetail = toFamaRuncitRetailQuote(famaItem.runcit);
    const retail = pickRetailQuote(null, famaRuncitRetail);
    const { spread, spreadUnit, spreadIsMarket } = computeSpread(wholesale, retail);
    const tier = computeTier(wholesale, retail);
    const quoteGroup = computeQuoteGroup(wholesale, retail);

    const famaDisplay = getFamaDisplayName(famaItem.id, famaItem.name);

    cards.push({
      id: `fama:${famaItem.id}`,
      nameZh: famaDisplay.zh,
      nameEn: famaDisplay.en,
      nameMs: famaItem.name,
      searchText: [
        famaDisplay.zh,
        famaDisplay.en,
        famaItem.name,
        famaItem.id,
        ...(famaItem.mergedIds ?? []),
      ]
        .join(' ')
        .toLowerCase(),
      isPaired: false,
      approxSpread: false,
      wholesale,
      retail,
      kpdnRetail: null,
      famaRuncitRetail,
      famaIds: famaItem.mergedIds ?? [famaItem.id],
      spread,
      spreadUnit,
      spreadIsMarket,
      tier,
      quoteGroup,
    });
  }

  // 3. Remaining KPDN BUAH-BUAHAN items
  for (const kpdnItem of kpdn?.items ?? []) {
    if (usedKpdnCodes.has(kpdnItem.itemCode)) continue;
    const kpdnRetail = toKpdnRetailQuote(kpdnItem);
    const retail = pickRetailQuote(kpdnRetail, null);
    const tier = computeTier(null, retail);
    const quoteGroup = computeQuoteGroup(null, retail);
    const desc = describeKpdnItem(kpdnItem);

    cards.push({
      id: `kpdn:${kpdnItem.itemCode}`,
      nameZh: desc.nameZh,
      nameEn: desc.nameEn,
      nameMs: kpdnItem.kpdnName,
      searchText: [
        desc.nameZh,
        desc.nameEn,
        kpdnItem.kpdnName,
        kpdnItem.itemCode,
        ...desc.keywords,
      ]
        .join(' ')
        .toLowerCase(),
      isPaired: false,
      approxSpread: false,
      wholesale: null,
      retail,
      kpdnRetail,
      famaRuncitRetail: null,
      retailMeta: {
        itemCode: kpdnItem.itemCode,
        kpdnName: kpdnItem.kpdnName,
        unit: kpdnItem.unit,
      },
      spread: null,
      spreadUnit: null,
      spreadIsMarket: false,
      tier,
      quoteGroup,
    });
  }

  cards.sort((a, b) => {
    const rankDiff = cardSortRank(a) - cardSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.nameEn.localeCompare(b.nameEn);
  });

  return cards;
}

async function fetchKpdnRetailFromServer(
  options?: { force?: boolean }
): Promise<KpdnServerSnapshot> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 32_000);
  try {
    const path = options?.force ? '/api/kpdn-retail?force=1' : '/api/kpdn-retail';
    const res = await fetch(apiUrl(path), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`KPDN API HTTP ${res.status}`);
    }
    const json = (await res.json()) as Partial<KpdnServerSnapshot>;
    if (!json || !Array.isArray(json.items) || json.items.length === 0) {
      throw new Error('Empty KPDN API payload');
    }
    const hasQuotedItem = json.items.some((item) => item && item.summary !== null);
    if (!hasQuotedItem) {
      throw new Error('No quoted items in KPDN API payload');
    }
    return {
      updatedDate: typeof json.updatedDate === 'string' ? json.updatedDate : '',
      fetchedAt: typeof json.fetchedAt === 'number' ? json.fetchedAt : Date.now(),
      monthsChecked: Array.isArray(json.monthsChecked) ? json.monthsChecked : [],
      stale: Boolean(json.stale),
      items: json.items,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadKlMarketDashboard(options?: {
  force?: boolean;
}): Promise<KlMarketDashboardResult> {
  const existingCache = loadCache();
  const now = Date.now();
  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOffline) {
    if (existingCache && (existingCache.fama || existingCache.kpdn)) {
      const cards = buildPairedCards(existingCache.fama, existingCache.kpdn);
      return {
        cards,
        famaDate: existingCache.fama?.sourceDate ?? '',
        kpdnDate: existingCache.kpdn?.updatedDate ?? '',
        famaUpdated: false,
        kpdnUpdated: false,
        hasAnyCache: true,
        fetchedAt: existingCache.savedAt,
        duplicateWarnings: detectDuplicateWarnings(cards),
        errorMessage: 'Offline: showing last cached prices',
      };
    }
    return {
      cards: [],
      famaDate: '',
      kpdnDate: '',
      famaUpdated: false,
      kpdnUpdated: false,
      hasAnyCache: false,
      fetchedAt: 0,
      duplicateWarnings: [],
      errorMessage: 'Offline: no cached prices available',
    };
  }

  if (
    !options?.force &&
    existingCache &&
    (existingCache.fama || existingCache.kpdn) &&
    now - existingCache.savedAt < ONE_HOUR_MS
  ) {
    const cards = buildPairedCards(existingCache.fama, existingCache.kpdn);
    return {
      cards,
      famaDate: existingCache.fama?.sourceDate ?? '',
      kpdnDate: existingCache.kpdn?.updatedDate ?? '',
      famaUpdated: Boolean(existingCache.fama),
      kpdnUpdated: Boolean(existingCache.kpdn && !existingCache.kpdn.stale),
      hasAnyCache: true,
      fetchedAt: existingCache.savedAt,
      duplicateWarnings: detectDuplicateWarnings(cards),
    };
  }

  const famaController = new AbortController();
  const famaTimeout = setTimeout(() => famaController.abort(), 25_000);

  const [famaRes, kpdnRes] = await Promise.allSettled([
    fetchFamaKlFruits(famaController.signal).finally(() =>
      clearTimeout(famaTimeout)
    ),
    fetchKpdnRetailFromServer({ force: options?.force }),
  ]);

  const famaFresh =
    famaRes.status === 'fulfilled' && famaRes.value.fruits.length > 0
      ? famaRes.value
      : null;

  let kpdnFresh: KpdnServerSnapshot | null = null;
  let kpdnStaleFallback: KpdnServerSnapshot | null = null;
  if (kpdnRes.status === 'fulfilled') {
    if (kpdnRes.value.stale) {
      kpdnStaleFallback = kpdnRes.value;
    } else {
      kpdnFresh = kpdnRes.value;
    }
  }

  // Never overwrite existing cached data with empty or failed results
  const finalFama = famaFresh ?? existingCache?.fama ?? null;
  let finalKpdn: KpdnServerSnapshot | null = kpdnFresh ?? existingCache?.kpdn ?? null;
  if (!kpdnFresh && kpdnStaleFallback) {
    if (!finalKpdn || kpdnStaleFallback.updatedDate > finalKpdn.updatedDate) {
      finalKpdn = kpdnStaleFallback;
    }
  }

  const famaUpdated = Boolean(famaFresh);
  const kpdnUpdated = Boolean(kpdnFresh);
  const savedAt =
    famaFresh || kpdnFresh ? Date.now() : existingCache?.savedAt ?? 0;

  if (famaFresh || kpdnFresh || (!existingCache?.kpdn && finalKpdn)) {
    saveCache({
      savedAt: savedAt || Date.now(),
      fama: finalFama,
      kpdn: finalKpdn,
    });
  }

  const cards = buildPairedCards(finalFama, finalKpdn);
  return {
    cards,
    famaDate: finalFama?.sourceDate ?? '',
    kpdnDate: finalKpdn?.updatedDate ?? '',
    famaUpdated,
    kpdnUpdated,
    hasAnyCache: Boolean(finalFama || finalKpdn),
    fetchedAt: savedAt,
    duplicateWarnings: detectDuplicateWarnings(cards),
    errorMessage:
      !famaUpdated && !kpdnUpdated
        ? 'Failed to refresh FAMA and KPDN data'
        : undefined,
  };
}
