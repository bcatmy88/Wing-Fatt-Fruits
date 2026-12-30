export type FruitCategory = 'local' | 'imported';

export type PremiseChannel =
  | 'hypermarket'
  | 'supermarket'
  | 'wet_market'
  | 'other';

export interface PriceRange {
  min: number;
  avg: number;
  max: number;
  count: number;
}

export interface StoreQuote {
  premiseCode: string;
  premiseName: string;
  address: string;
  premiseType: string; // official KPDN premise_type
  channel: PremiseChannel;
  state: string; // 'W.P. Kuala Lumpur' | 'Selangor'
  district: string; // original title case, e.g. 'Cheras', 'Hulu Langat'
  price: number;
  date: string; // YYYY-MM-DD
}

export interface TrendPoint {
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  avg: number;
}

export interface DistrictOption {
  id: string;
  labelZh: string;
  labelEn: string;
  group: 'combo' | 'kl' | 'selangor';
  state?: string;
  districtKey?: string;
}

export type QuoteStatus = 'available' | 'no_local_quote' | 'kpdn_no_data';

export interface KlReferenceData {
  summary: PriceRange;
  stores: StoreQuote[];
  trendPoints: TrendPoint[];
  trendPct: number;
  updatedDate: string; // YYYY-MM-DD
}

export interface MarketFruitItem {
  id: string;
  itemCode: string;
  kpdnName: string;
  officialCategory: string; // e.g. 'BUAH-BUAHAN', 'KELAPA'
  isFruitCategory: boolean; // true only when officialCategory === 'BUAH-BUAHAN'
  category: FruitCategory;
  nameEn: string;
  nameMs: string;
  nameZh: string;
  searchKeywords: string[];
  unit: string; // normalized from official KPDN unit, e.g. '1 kg', '1 pc'
  officialUnit: string;
  quoteStatus: QuoteStatus;
  summary: PriceRange | null;
  stores: StoreQuote[]; // deduplicated per premise, sorted lowest price first
  trendPoints: TrendPoint[];
  trendPct: number;
  updatedDate: string; // YYYY-MM-DD
  klReference?: KlReferenceData; // KL-only KPDN reference when selected district has 0 quotes
}

export interface SyncMarketResult {
  items: MarketFruitItem[];
  districtOptions: DistrictOption[];
  sourceMode: 'live' | 'error';
  updatedDate: string;
  lastSuccessDate: string; // Last real successful KPDN fetch date from localStorage
  catalogCount: number;
  errorReason?: string;
}

const ITEM_CSV_URL = 'https://storage.data.gov.my/pricecatcher/lookup_item.csv';
const PREMISE_CSV_URL = 'https://storage.data.gov.my/pricecatcher/lookup_premise.csv';
const PRICECATCHER_BASE_URL = 'https://storage.data.gov.my/pricecatcher/pricecatcher_';
// Tail ~15 MB cleanly covers ~9 days (including two weekly KPDN fruit collection cycles)
const TAIL_RANGE_BYTES = 15_000_000;
const LAST_SUCCESS_DATE_KEY = 'fruitledger_kpdn_last_success_date';

export const DEFAULT_DISTRICT_ID = 'kl-sel-all';

const COMBO_DISTRICTS: DistrictOption[] = [
  {
    id: 'kl-sel-all',
    labelZh: '全雪隆 (KL & Selangor)',
    labelEn: 'All KL & Selangor',
    group: 'combo',
  },
  {
    id: 'greater-cheras',
    labelZh: '大蕉赖区 (Cheras + Hulu Langat)',
    labelEn: 'Cheras + Hulu Langat',
    group: 'combo',
  },
];

interface KpdnFruitCatalogEntry {
  itemCode: string;
  kpdnName: string;
  officialCategory: string;
  isFruitCategory: boolean;
  officialUnit: string;
  unit: string;
  category: FruitCategory;
  nameEn: string;
  nameMs: string;
  nameZh: string;
  searchKeywords: string[];
}

interface PremiseMeta {
  premiseCode: string;
  premiseName: string;
  address: string;
  premiseType: string;
  channel: PremiseChannel;
  state: string;
  district: string;
}

interface RawPriceRow {
  date: string;
  premiseCode: string;
  itemCode: string;
  price: number;
}

interface CachedKpdnDataset {
  catalog: KpdnFruitCatalogEntry[];
  premises: Map<string, PremiseMeta>;
  rows: RawPriceRow[]; // KL & Selangor retail rows only
  nationwideQuotedCodes: Set<string>; // Any item_code with valid KPDN price anywhere in Malaysia
  districtOptions: DistrictOption[];
  latestDate: string;
  fetchedAt: number;
}

let cachedDataset: CachedKpdnDataset | null = null;
let cachedCatalog: KpdnFruitCatalogEntry[] | null = null;
let cachedKlSelPremises: Map<string, PremiseMeta> | null = null;
const CACHE_TTL_MS = 15 * 60 * 1000;

export function getLastSuccessDate(): string {
  try {
    return window.localStorage.getItem(LAST_SUCCESS_DATE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLastSuccessDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  try {
    window.localStorage.setItem(LAST_SUCCESS_DATE_KEY, date);
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

interface TranslationRule {
  match: RegExp;
  nameZh: string;
  nameEn: string;
  keywords: string[];
}

const FRUIT_TRANSLATIONS: TranslationRule[] = [
  // Local fruits
  { match: /\bBETIK\b/i, nameZh: '木瓜', nameEn: 'Papaya', keywords: ['papaya', 'betik', '木瓜'] },
  { match: /\bPISANG\s+BERANGAN\b/i, nameZh: '香蕉 (Berangan)', nameEn: 'Banana Berangan', keywords: ['banana', 'pisang', 'berangan', '香蕉'] },
  { match: /\bPISANG\s+EMAS\b/i, nameZh: '皇帝蕉 (Emas)', nameEn: 'Pisang Emas', keywords: ['banana', 'pisang', 'emas', '香蕉', '皇帝蕉', '米蕉'] },
  { match: /\bPISANG\s+RAJA\b/i, nameZh: '大蕉 (Raja)', nameEn: 'Pisang Raja', keywords: ['banana', 'pisang', 'raja', '香蕉', '大蕉'] },
  { match: /\bPISANG\s+TANDUK\b/i, nameZh: '牛角蕉 (Tanduk)', nameEn: 'Pisang Tanduk', keywords: ['banana', 'pisang', 'tanduk', '香蕉', '牛角蕉'] },
  { match: /\bPISANG\s+RASTALI\b/i, nameZh: '拉丝塔利蕉', nameEn: 'Pisang Rastali', keywords: ['banana', 'pisang', 'rastali', '香蕉'] },
  { match: /\bPISANG\s+CAVENDISH\b/i, nameZh: '卡文迪许香蕉', nameEn: 'Cavendish Banana', keywords: ['banana', 'pisang', 'cavendish', '香蕉'] },
  { match: /\bPISANG\b/i, nameZh: '香蕉', nameEn: 'Banana', keywords: ['banana', 'pisang', '香蕉'] },
  { match: /\bTEMBIKAI\s+MERAH\s+TANPA\s+BIJI\b/i, nameZh: '无籽红肉西瓜', nameEn: 'Seedless Watermelon', keywords: ['watermelon', 'seedless', 'tembikai', 'tanpa biji', '西瓜', '无籽'] },
  { match: /\bTEMBIKAI\s+MERAH\s+BERBIJI\b/i, nameZh: '红肉西瓜', nameEn: 'Red Watermelon', keywords: ['watermelon', 'tembikai', 'merah', 'berbiji', '西瓜', '红肉'] },
  { match: /\bTEMBIKAI\s+KUNING\b/i, nameZh: '黄肉西瓜', nameEn: 'Yellow Watermelon', keywords: ['watermelon', 'tembikai', 'kuning', '西瓜', '黄肉'] },
  { match: /\bTEMBIKAI\s+SUSU\b/i, nameZh: '蜜瓜', nameEn: 'Honeydew', keywords: ['honeydew', 'melon', 'tembikai susu', '蜜瓜', '香瓜'] },
  { match: /\bTEMBIKAI\b/i, nameZh: '西瓜', nameEn: 'Watermelon', keywords: ['watermelon', 'tembikai', '西瓜'] },
  { match: /\b(DRAGON\s+FRUIT|BUAH\s+NAGA)\s+MERAH\b/i, nameZh: '红肉火龙果', nameEn: 'Red Dragon Fruit', keywords: ['dragon fruit', 'buah naga', 'merah', '火龙果', '红肉', '红心'] },
  { match: /\b(DRAGON\s+FRUIT|BUAH\s+NAGA)\s+PUTIH\b/i, nameZh: '白肉火龙果', nameEn: 'White Dragon Fruit', keywords: ['dragon fruit', 'buah naga', 'putih', '火龙果', '白肉', '白心'] },
  { match: /\b(DRAGON\s+FRUIT|BUAH\s+NAGA)\b/i, nameZh: '火龙果', nameEn: 'Dragon Fruit', keywords: ['dragon fruit', 'buah naga', '火龙果'] },
  { match: /\b(NENAS|NANAS)\s+MD2\b/i, nameZh: 'MD2 黄梨', nameEn: 'MD2 Pineapple', keywords: ['pineapple', 'nanas', 'nenas', 'md2', '黄梨', '凤梨'] },
  { match: /\b(NENAS|NANAS)\s+JOSAPINE\b/i, nameZh: 'Josapine 黄梨', nameEn: 'Josapine Pineapple', keywords: ['pineapple', 'nanas', 'nenas', 'josapine', '黄梨', '凤梨'] },
  { match: /\b(NENAS|NANAS)\s+MORRIS\b/i, nameZh: 'Morris 黄梨', nameEn: 'Morris Pineapple', keywords: ['pineapple', 'nanas', 'nenas', 'morris', '黄梨', '凤梨'] },
  { match: /\b(NENAS|NANAS)\b/i, nameZh: '黄梨', nameEn: 'Pineapple', keywords: ['pineapple', 'nanas', 'nenas', '黄梨', '凤梨'] },
  { match: /\bJAMBU\s+BATU\s+TANPA\s+BIJI\b/i, nameZh: '无籽番石榴', nameEn: 'Seedless Guava', keywords: ['guava', 'seedless', 'jambu', 'batu', '番石榴', '芭乐', '无籽'] },
  { match: /\bJAMBU\s+BATU\s+BERBIJI\b/i, nameZh: '番石榴', nameEn: 'Guava', keywords: ['guava', 'jambu', 'batu', '番石榴', '芭乐'] },
  { match: /\bJAMBU\s+AIR\b/i, nameZh: '水翁', nameEn: 'Water Apple', keywords: ['jambu air', 'water apple', '水翁', '莲雾'] },
  { match: /\bJAMBU\b/i, nameZh: '番石榴', nameEn: 'Guava', keywords: ['guava', 'jambu', '番石榴', '水翁'] },
  { match: /\bBELIMBING\b/i, nameZh: '杨桃', nameEn: 'Starfruit', keywords: ['starfruit', 'belimbing', '杨桃'] },
  { match: /\bMANGGA\b/i, nameZh: '芒果', nameEn: 'Mango', keywords: ['mango', 'mangga', '芒果'] },
  { match: /\bLIMAU\s+KASTURI\b/i, nameZh: '酸柑', nameEn: 'Calamansi Lime', keywords: ['calamansi', 'lime', 'limau kasturi', '酸柑', '桔子'] },
  { match: /\bLIMAU\s+NIPIS\b/i, nameZh: '青柠', nameEn: 'Key Lime', keywords: ['lime', 'limau nipis', '青柠', '莱姆'] },
  { match: /\bRAMBUTAN\b/i, nameZh: '红毛丹', nameEn: 'Rambutan', keywords: ['rambutan', '红毛丹'] },
  { match: /\bMANGGIS\b/i, nameZh: '山竹', nameEn: 'Mangosteen', keywords: ['mangosteen', 'manggis', '山竹'] },
  { match: /\bDOKONG\b/i, nameZh: '龙贡', nameEn: 'Dokong', keywords: ['dokong', '龙贡', '杜贡'] },
  { match: /\bLANGSAT\b/i, nameZh: '冷刹', nameEn: 'Langsat', keywords: ['langsat', '冷刹', '兰撒'] },
  { match: /\bDURIAN\b/i, nameZh: '甘榜榴莲', nameEn: 'Durian', keywords: ['durian', '榴莲', '榴梿'] },
  { match: /\bCEMPEDAK\b/i, nameZh: '尖不辣', nameEn: 'Cempedak', keywords: ['cempedak', '尖不辣'] },
  { match: /\bNANGKA\b/i, nameZh: '菠萝蜜', nameEn: 'Jackfruit', keywords: ['jackfruit', 'nangka', '菠萝蜜'] },
  { match: /\bKELAPA\s+MUDA\b/i, nameZh: '嫩椰 / 香椰', nameEn: 'Young Coconut', keywords: ['coconut', 'kelapa muda', '香椰', '嫩椰', '椰子'] },
  { match: /\bKELAPA\s+BIJI\b/i, nameZh: '椰子 (整粒)', nameEn: 'Whole Coconut', keywords: ['coconut', 'kelapa biji', '椰子', '老椰'] },
  { match: /\bKELAPA\b/i, nameZh: '椰子', nameEn: 'Coconut', keywords: ['coconut', 'kelapa', '椰子'] },

  // Imported fruits
  { match: /\bEPAL\s+FUJI\b/i, nameZh: '富士苹果', nameEn: 'Fuji Apple', keywords: ['apple', 'fuji', 'epal', '苹果', '富士'] },
  { match: /\bEPAL\s+GALA\b/i, nameZh: '嘎啦苹果', nameEn: 'Gala Apple', keywords: ['apple', 'gala', 'epal', '苹果', '嘎啦'] },
  { match: /\bEPAL\s+HIJAU\b/i, nameZh: '青苹果', nameEn: 'Green Apple', keywords: ['apple', 'green', 'granny smith', 'epal hijau', '青苹果', '苹果'] },
  { match: /\bEPAL\s+MERAH\b/i, nameZh: '红苹果', nameEn: 'Red Apple', keywords: ['apple', 'red', 'red delicious', 'epal merah', '红苹果', '苹果'] },
  { match: /\bEPAL\b/i, nameZh: '苹果', nameEn: 'Apple', keywords: ['apple', 'epal', '苹果'] },
  { match: /\bOREN\s+NAVEL\b/i, nameZh: '脐橙', nameEn: 'Navel Orange', keywords: ['orange', 'navel', 'oren', '橙', '脐橙'] },
  { match: /\bOREN\s+VALENCIA\b/i, nameZh: '瓦伦西亚橙', nameEn: 'Valencia Orange', keywords: ['orange', 'valencia', 'oren', '橙', '香橙'] },
  { match: /\bOREN\b/i, nameZh: '橙', nameEn: 'Orange', keywords: ['orange', 'oren', '橙'] },
  { match: /\bLIMAU\s+MANDARIN\b/i, nameZh: '芦柑', nameEn: 'Mandarin Orange', keywords: ['mandarin', 'limau', '芦柑', '柑'] },
  { match: /\bANGGUR\s+MERAH\b/i, nameZh: '红葡萄', nameEn: 'Red Grapes', keywords: ['grapes', 'grape', 'red', 'anggur merah', '葡萄', '红提'] },
  { match: /\bANGGUR\s+HIJAU\b/i, nameZh: '青葡萄', nameEn: 'Green Grapes', keywords: ['grapes', 'grape', 'green', 'anggur hijau', '葡萄', '青提'] },
  { match: /\bANGGUR\s+HITAM\b/i, nameZh: '黑葡萄', nameEn: 'Black Grapes', keywords: ['grapes', 'grape', 'black', 'anggur hitam', '葡萄', '黑提'] },
  { match: /\bANGGUR\b/i, nameZh: '葡萄', nameEn: 'Grapes', keywords: ['grapes', 'grape', 'anggur', '葡萄'] },
  { match: /\bLAI\s+KUNING\b/i, nameZh: '黄金梨', nameEn: 'Yellow Pear', keywords: ['pear', 'lai', 'kuning', '梨', '雪梨', '黄梨'] },
  { match: /\b(LAI|PEAR)\b/i, nameZh: '梨', nameEn: 'Pear', keywords: ['pear', 'lai', '梨', '香梨', '青梨', '沙梨'] },
  { match: /\bLEMON\b/i, nameZh: '柠檬', nameEn: 'Lemon', keywords: ['lemon', '柠檬'] },
];

const IMPORTED_FRUIT_REGEX =
  /\b(EPAL|APPLE|OREN|ORANGE|MANDARIN|ANGGUR|GRAPE|LAI|PEAR|LEMON)\b/i;

const FRESH_FRUIT_KEYWORD_REGEX =
  /\b(PISANG|TEMBIKAI|BETIK|NENAS|NANAS|BUAH\s+NAGA|DRAGON\s+FRUIT|JAMBU|BELIMBING|MANGGA|LIMAU\s+KASTURI|LIMAU\s+NIPIS|RAMBUTAN|MANGGIS|DOKONG|LANGSAT|DURIAN|CEMPEDAK|NANGKA|KELAPA\s+BIJI|KELAPA\s+MUDA|EPAL|OREN|LIMAU\s+MANDARIN|ANGGUR|LAI|PEAR|LEMON)\b/i;

const EXCLUDE_NON_FRUIT_REGEX =
  /\b(IKAN|SANTAN|PARUT|KEPALA|ROTI|JUS|KORDIAL|SABUN|MINUMAN|SOS|AYAM|TIN|BOTOL|KOTAK|SERBANEKA|KEBERSIHAN)\b/i;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getMalaysiaTodayDate(): Date {
  return new Date(Date.now() + 8 * 60 * 60 * 1000);
}

function getRecentMonthKeys(): string[] {
  const myt = getMalaysiaTodayDate();
  const y = myt.getUTCFullYear();
  const m = myt.getUTCMonth();
  const current = `${y}-${String(m + 1).padStart(2, '0')}`;
  const prevDate = new Date(Date.UTC(y, m - 1, 1));
  const prev = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
  return [current, prev];
}

function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
}

function normalizeUnit(officialUnit: string): string {
  const clean = officialUnit.trim().toLowerCase();
  if (clean === '1kg' || clean === '1 kg') return '1 kg';
  if (clean === '1 biji' || clean === 'sebiji' || clean === '1biji') return '1 pc';
  return officialUnit.trim() || '1 unit';
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function computeStats(prices: number[]): PriceRange | null {
  if (prices.length === 0) return null;
  let min = prices[0];
  let max = prices[0];
  let sum = 0;
  for (const p of prices) {
    if (p < min) min = p;
    if (p > max) max = p;
    sum += p;
  }
  return {
    min: round2(min),
    avg: round2(sum / prices.length),
    max: round2(max),
    count: prices.length,
  };
}

/** RFC-4180 CSV line parser handling quoted fields containing commas */
function parseCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

function classifyPremiseChannel(premiseType: string): PremiseChannel | null {
  const lower = premiseType.trim().toLowerCase();
  if (!lower) return null;
  if (
    lower.includes('restoran') ||
    lower.includes('foodcourt') ||
    lower.includes('medan selera')
  ) {
    return null;
  }
  if (lower.includes('hypermarket')) return 'hypermarket';
  if (lower.includes('supermarket') || lower.includes('pasar raya')) {
    return 'supermarket';
  }
  if (
    lower.includes('pasar basah') ||
    lower.includes('pasar malam') ||
    lower.includes('pasar pagi')
  ) {
    return 'wet_market';
  }
  return 'other';
}

function mapCatalogEntry(
  itemCode: string,
  rawName: string,
  officialUnit: string,
  officialCategory: string
): KpdnFruitCatalogEntry {
  const upper = rawName.toUpperCase();
  const isImported = IMPORTED_FRUIT_REGEX.test(upper);
  const displayMs = toTitleCase(rawName.trim());
  const rule = FRUIT_TRANSLATIONS.find((r) => r.match.test(upper));
  const cleanCat = officialCategory.trim().toUpperCase();

  return {
    itemCode,
    kpdnName: rawName.trim(),
    officialCategory: cleanCat,
    isFruitCategory: cleanCat === 'BUAH-BUAHAN',
    officialUnit: officialUnit.trim(),
    unit: normalizeUnit(officialUnit),
    category: isImported ? 'imported' : 'local',
    nameEn: rule ? rule.nameEn : displayMs,
    nameMs: displayMs,
    nameZh: rule ? rule.nameZh : displayMs,
    searchKeywords: [
      rawName.toLowerCase(),
      displayMs.toLowerCase(),
      ...(rule ? rule.keywords : []),
    ],
  };
}

async function fetchFruitCatalog(signal: AbortSignal): Promise<KpdnFruitCatalogEntry[]> {
  if (cachedCatalog && cachedCatalog.length > 0) {
    return cachedCatalog;
  }
  const res = await fetch(ITEM_CSV_URL, { method: 'GET', signal });
  if (!res.ok) {
    throw new Error(`Item lookup HTTP ${res.status}`);
  }
  const text = await res.text();
  const lines = text.split(/\r?\n/);
  const entries: KpdnFruitCatalogEntry[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 5) continue;

    const itemCode = cols[0].trim();
    const itemName = cols[1].trim();
    const officialUnit = cols[2].trim();
    const itemGroup = cols[3].trim().toUpperCase();
    const itemCategory = cols[4].trim().toUpperCase();

    if (!itemCode || !itemName || seen.has(itemCode)) continue;

    const isOfficialFruitCategory = itemCategory === 'BUAH-BUAHAN';
    const isFreshFruitByKeyword =
      itemGroup === 'BARANGAN SEGAR' &&
      FRESH_FRUIT_KEYWORD_REGEX.test(itemName) &&
      !EXCLUDE_NON_FRUIT_REGEX.test(itemName);

    if (!isOfficialFruitCategory && !isFreshFruitByKeyword) continue;

    seen.add(itemCode);
    entries.push(mapCatalogEntry(itemCode, itemName, officialUnit, itemCategory));
  }

  cachedCatalog = entries;
  return entries;
}

async function fetchKlSelangorPremises(
  signal: AbortSignal
): Promise<Map<string, PremiseMeta>> {
  if (cachedKlSelPremises && cachedKlSelPremises.size > 0) {
    return cachedKlSelPremises;
  }
  const res = await fetch(PREMISE_CSV_URL, { method: 'GET', signal });
  if (!res.ok) {
    throw new Error(`Premise lookup HTTP ${res.status}`);
  }
  const text = await res.text();
  const map = new Map<string, PremiseMeta>();
  const lines = text.split(/\r?\n/);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 6) continue;

    const code = cols[0].trim();
    const premiseName = cols[1].trim();
    const address = cols[2].trim().replace(/,\s*$/, '');
    const premiseType = cols[3].trim();
    const state = cols[4].trim();
    const district = cols[5].trim();

    if (!code || !premiseName) continue;
    if (state !== 'W.P. Kuala Lumpur' && state !== 'Selangor') continue;

    const channel = classifyPremiseChannel(premiseType);
    if (!channel) continue;

    map.set(code, {
      premiseCode: code,
      premiseName,
      address,
      premiseType,
      channel,
      state,
      district: district || (state === 'W.P. Kuala Lumpur' ? 'Kuala Lumpur' : 'Selangor'),
    });
  }

  cachedKlSelPremises = map;
  return map;
}

async function fetchKlSelPriceRows(
  catalog: KpdnFruitCatalogEntry[],
  premises: Map<string, PremiseMeta>,
  signal: AbortSignal
): Promise<{
  rows: RawPriceRow[];
  nationwideQuotedCodes: Set<string>;
  latestDate: string;
}> {
  const validCodes = new Set(catalog.map((c) => c.itemCode));

  for (const monthKey of getRecentMonthKeys()) {
    const url = `${PRICECATCHER_BASE_URL}${monthKey}.csv`;
    const headRes = await fetch(url, { method: 'HEAD', signal });
    if (!headRes.ok) continue;

    const totalLen = Number(headRes.headers.get('content-length'));
    const headers: Record<string, string> = {};
    if (Number.isFinite(totalLen) && totalLen > TAIL_RANGE_BYTES) {
      headers.Range = `bytes=${totalLen - TAIL_RANGE_BYTES}-${totalLen - 1}`;
    }

    const csvRes = await fetch(url, { method: 'GET', headers, signal });
    if (!csvRes.ok) continue;

    const text = await csvRes.text();
    const lines = text.split(/\r?\n/);
    const rows: RawPriceRow[] = [];
    const nationwideQuotedCodes = new Set<string>();
    let latestDate = '';

    // Skip index 0 (CSV header or partial line from byte-range start)
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const parts = line.split(',');
      if (parts.length < 4) continue;
      const date = parts[0].trim();
      const premiseCode = parts[1].trim();
      const itemCode = parts[2].trim();

      if (!validCodes.has(itemCode)) continue;

      const price = Number(parts[3]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (!Number.isFinite(price) || price <= 0 || price > 250) continue;

      nationwideQuotedCodes.add(itemCode);

      if (!premises.has(premiseCode)) continue;

      rows.push({ date, premiseCode, itemCode, price });
      if (date > latestDate) latestDate = date;
    }

    if (rows.length > 0 && latestDate) {
      return { rows, nationwideQuotedCodes, latestDate };
    }
  }

  throw new Error('No recent KPDN KL & Selangor fruit price rows found');
}

function buildDynamicDistrictOptions(
  premises: Map<string, PremiseMeta>,
  rows: RawPriceRow[]
): DistrictOption[] {
  const klSet = new Map<string, string>();
  const selSet = new Map<string, string>();

  for (const row of rows) {
    const p = premises.get(row.premiseCode);
    if (!p) continue;
    const key = p.district.toLowerCase();
    if (p.state === 'W.P. Kuala Lumpur') {
      if (!klSet.has(key)) klSet.set(key, p.district);
    } else if (p.state === 'Selangor') {
      if (!selSet.has(key)) selSet.set(key, p.district);
    }
  }

  const klOptions: DistrictOption[] = Array.from(klSet.entries())
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([key, name]) => ({
      id: `kl:${key}`,
      labelZh: `${name} · KL`,
      labelEn: `${name} · KL`,
      group: 'kl',
      state: 'W.P. Kuala Lumpur',
      districtKey: key,
    }));

  const selOptions: DistrictOption[] = Array.from(selSet.entries())
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([key, name]) => ({
      id: `sel:${key}`,
      labelZh: `${name} · Selangor`,
      labelEn: `${name} · Selangor`,
      group: 'selangor',
      state: 'Selangor',
      districtKey: key,
    }));

  return [...COMBO_DISTRICTS, ...klOptions, ...selOptions];
}

function matchesSelectedDistrict(
  premise: PremiseMeta,
  districtId: string
): boolean {
  if (districtId === 'kl-sel-all') {
    return (
      premise.state === 'W.P. Kuala Lumpur' || premise.state === 'Selangor'
    );
  }
  if (districtId === 'greater-cheras') {
    const dist = premise.district.toLowerCase();
    return (
      (premise.state === 'W.P. Kuala Lumpur' && dist === 'cheras') ||
      (premise.state === 'Selangor' && dist === 'hulu langat')
    );
  }
  if (districtId.startsWith('kl:')) {
    return (
      premise.state === 'W.P. Kuala Lumpur' &&
      premise.district.toLowerCase() === districtId.slice(3)
    );
  }
  if (districtId.startsWith('sel:')) {
    return (
      premise.state === 'Selangor' &&
      premise.district.toLowerCase() === districtId.slice(4)
    );
  }
  return true;
}

function buildSnapshotMetrics(
  itemRows: RawPriceRow[],
  premises: Map<string, PremiseMeta>
): KlReferenceData | null {
  if (itemRows.length === 0) return null;

  const storeMap = new Map<string, RawPriceRow>();
  const rowsByDate = new Map<string, RawPriceRow[]>();

  for (const row of itemRows) {
    if (!premises.has(row.premiseCode)) continue;
    const existing = storeMap.get(row.premiseCode);
    if (!existing || row.date >= existing.date) {
      storeMap.set(row.premiseCode, row);
    }
    const list = rowsByDate.get(row.date) ?? [];
    list.push(row);
    rowsByDate.set(row.date, list);
  }

  if (storeMap.size === 0) return null;

  const stores: StoreQuote[] = [];
  let itemMaxDate = '';

  for (const row of storeMap.values()) {
    const premise = premises.get(row.premiseCode);
    if (!premise) continue;
    stores.push({
      premiseCode: premise.premiseCode,
      premiseName: premise.premiseName,
      address: premise.address,
      premiseType: premise.premiseType,
      channel: premise.channel,
      state: premise.state,
      district: premise.district,
      price: round2(row.price),
      date: row.date,
    });
    if (row.date > itemMaxDate) itemMaxDate = row.date;
  }

  // Sort lowest price first (most recent date & name as tie-breakers)
  stores.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.premiseName.localeCompare(b.premiseName);
  });

  const summary = computeStats(stores.map((s) => s.price));
  if (!summary) return null;

  // Build trend points using the EXACT SAME deduplicated per-store snapshot algorithm
  // (as-of-date latest valid price per store) so the final trend point ALWAYS equals summary.avg
  // and trendPct is computed strictly from those same snapshot points.
  const allDatesAsc = Array.from(rowsByDate.keys()).sort();
  const chartDateSlice = allDatesAsc.slice(-7);
  const chartDateSet = new Set(chartDateSlice);
  const runningByStore = new Map<string, number>();
  const trendPoints: TrendPoint[] = [];

  for (const date of allDatesAsc) {
    for (const row of rowsByDate.get(date) ?? []) {
      runningByStore.set(row.premiseCode, row.price);
    }
    if (chartDateSet.has(date) && runningByStore.size > 0) {
      let sum = 0;
      for (const p of runningByStore.values()) sum += p;
      trendPoints.push({
        date,
        label: formatShortDate(date),
        avg: round2(sum / runningByStore.size),
      });
    }
  }

  const firstVal = trendPoints[0]?.avg ?? summary.avg;
  const lastVal = trendPoints[trendPoints.length - 1]?.avg ?? summary.avg;
  const trendPct =
    trendPoints.length >= 2 && firstVal > 0
      ? round2(((lastVal - firstVal) / firstVal) * 100)
      : 0;

  return {
    summary,
    stores,
    trendPoints,
    trendPct,
    updatedDate: itemMaxDate,
  };
}

function buildLiveItemsForDistrict(
  districtId: string,
  dataset: CachedKpdnDataset
): { items: MarketFruitItem[]; updatedDate: string } {
  const districtByItem = new Map<string, RawPriceRow[]>();
  const klByItem = new Map<string, RawPriceRow[]>();

  for (const row of dataset.rows) {
    const premise = dataset.premises.get(row.premiseCode);
    if (!premise) continue;

    if (premise.state === 'W.P. Kuala Lumpur') {
      const klList = klByItem.get(row.itemCode) ?? [];
      klList.push(row);
      klByItem.set(row.itemCode, klList);
    }

    if (matchesSelectedDistrict(premise, districtId)) {
      const distList = districtByItem.get(row.itemCode) ?? [];
      distList.push(row);
      districtByItem.set(row.itemCode, distList);
    }
  }

  const items: MarketFruitItem[] = [];
  let maxDate = '';

  for (const entry of dataset.catalog) {
    const metrics = buildSnapshotMetrics(
      districtByItem.get(entry.itemCode) ?? [],
      dataset.premises
    );

    if (metrics) {
      if (metrics.updatedDate > maxDate) maxDate = metrics.updatedDate;
      items.push({
        id: `kpdn-${entry.itemCode}`,
        itemCode: entry.itemCode,
        kpdnName: entry.kpdnName,
        officialCategory: entry.officialCategory,
        isFruitCategory: entry.isFruitCategory,
        category: entry.category,
        nameEn: entry.nameEn,
        nameMs: entry.nameMs,
        nameZh: entry.nameZh,
        searchKeywords: entry.searchKeywords,
        unit: entry.unit,
        officialUnit: entry.officialUnit,
        quoteStatus: 'available',
        summary: metrics.summary,
        stores: metrics.stores,
        trendPoints: metrics.trendPoints,
        trendPct: metrics.trendPct,
        updatedDate: metrics.updatedDate || dataset.latestDate,
      });
      continue;
    }

    // No quote in selected district: distinguish nationwide-available vs KPDN zero data
    const hasKlRows = (klByItem.get(entry.itemCode)?.length ?? 0) > 0;
    const hasAnyKpdnQuote = dataset.nationwideQuotedCodes.has(entry.itemCode);
    const quoteStatus: QuoteStatus = hasAnyKpdnQuote
      ? 'no_local_quote'
      : 'kpdn_no_data';

    const klReference =
      quoteStatus === 'no_local_quote' &&
      districtId !== 'kl-sel-all' &&
      hasKlRows
        ? buildSnapshotMetrics(
            klByItem.get(entry.itemCode) ?? [],
            dataset.premises
          ) ?? undefined
        : undefined;

    items.push({
      id: `kpdn-${entry.itemCode}`,
      itemCode: entry.itemCode,
      kpdnName: entry.kpdnName,
      officialCategory: entry.officialCategory,
      isFruitCategory: entry.isFruitCategory,
      category: entry.category,
      nameEn: entry.nameEn,
      nameMs: entry.nameMs,
      nameZh: entry.nameZh,
      searchKeywords: entry.searchKeywords,
      unit: entry.unit,
      officialUnit: entry.officialUnit,
      quoteStatus,
      summary: null,
      stores: [],
      trendPoints: [],
      trendPct: 0,
      updatedDate: klReference?.updatedDate || '',
      klReference,
    });
  }

  // Sort: available first (local then imported, alpha), then no_local_quote, then kpdn_no_data
  const statusOrder: Record<QuoteStatus, number> = {
    available: 0,
    no_local_quote: 1,
    kpdn_no_data: 2,
  };
  items.sort((a, b) => {
    if (statusOrder[a.quoteStatus] !== statusOrder[b.quoteStatus]) {
      return statusOrder[a.quoteStatus] - statusOrder[b.quoteStatus];
    }
    // Within no_local_quote, show items that have a KL reference before those that don't
    if (a.quoteStatus === 'no_local_quote') {
      const aHasKl = a.klReference ? 0 : 1;
      const bHasKl = b.klReference ? 0 : 1;
      if (aHasKl !== bHasKl) return aHasKl - bHasKl;
    }
    if (a.category !== b.category) return a.category === 'local' ? -1 : 1;
    return a.nameEn.localeCompare(b.nameEn);
  });

  return {
    items,
    updatedDate: maxDate || dataset.latestDate,
  };
}

export function getInitialDistrictOptions(): DistrictOption[] {
  return cachedDataset?.districtOptions ?? COMBO_DISTRICTS;
}

export async function syncMarketPricesFromKpdn(
  districtId: string,
  options?: { force?: boolean }
): Promise<SyncMarketResult> {
  const now = Date.now();
  if (
    !options?.force &&
    cachedDataset &&
    now - cachedDataset.fetchedAt < CACHE_TTL_MS
  ) {
    const { items, updatedDate } = buildLiveItemsForDistrict(
      districtId,
      cachedDataset
    );
    return {
      items,
      districtOptions: cachedDataset.districtOptions,
      sourceMode: 'live',
      updatedDate,
      lastSuccessDate: getLastSuccessDate() || cachedDataset.latestDate,
      catalogCount: cachedDataset.catalog.length,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16000);

  try {
    const [catalog, premises] = await Promise.all([
      fetchFruitCatalog(controller.signal),
      fetchKlSelangorPremises(controller.signal),
    ]);
    const { rows, nationwideQuotedCodes, latestDate } =
      await fetchKlSelPriceRows(catalog, premises, controller.signal);
    clearTimeout(timeout);

    const districtOptions = buildDynamicDistrictOptions(premises, rows);
    cachedDataset = {
      catalog,
      premises,
      rows,
      nationwideQuotedCodes,
      districtOptions,
      latestDate,
      fetchedAt: Date.now(),
    };
    saveLastSuccessDate(latestDate);

    const { items, updatedDate } = buildLiveItemsForDistrict(
      districtId,
      cachedDataset
    );
    return {
      items,
      districtOptions,
      sourceMode: 'live',
      updatedDate,
      lastSuccessDate: latestDate,
      catalogCount: catalog.length,
    };
  } catch (err) {
    clearTimeout(timeout);
    return {
      items: [],
      districtOptions: cachedDataset?.districtOptions ?? COMBO_DISTRICTS,
      sourceMode: 'error',
      updatedDate: '',
      lastSuccessDate: getLastSuccessDate(),
      catalogCount: 0,
      errorReason: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export interface KpdnKlSnapshot {
  updatedDate: string;
  fetchedAt: number;
  items: MarketFruitItem[]; // Strictly W.P. Kuala Lumpur BUAH-BUAHAN items
}

export async function fetchKpdnKlOnlyFruits(
  options?: { force?: boolean }
): Promise<KpdnKlSnapshot> {
  const now = Date.now();
  let dataset = cachedDataset;
  if (!dataset || options?.force || now - dataset.fetchedAt >= CACHE_TTL_MS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16000);
    try {
      const [catalog, premises] = await Promise.all([
        fetchFruitCatalog(controller.signal),
        fetchKlSelangorPremises(controller.signal),
      ]);
      const { rows, nationwideQuotedCodes, latestDate } =
        await fetchKlSelPriceRows(catalog, premises, controller.signal);
      clearTimeout(timeout);
      const districtOptions = buildDynamicDistrictOptions(premises, rows);
      dataset = {
        catalog,
        premises,
        rows,
        nationwideQuotedCodes,
        districtOptions,
        latestDate,
        fetchedAt: Date.now(),
      };
      cachedDataset = dataset;
      saveLastSuccessDate(latestDate);
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }

  const klByItem = new Map<string, RawPriceRow[]>();
  for (const row of dataset.rows) {
    const premise = dataset.premises.get(row.premiseCode);
    if (!premise || premise.state !== 'W.P. Kuala Lumpur') continue;
    const list = klByItem.get(row.itemCode) ?? [];
    list.push(row);
    klByItem.set(row.itemCode, list);
  }

  const items: MarketFruitItem[] = [];
  let maxDate = '';

  for (const entry of dataset.catalog) {
    // Strictly BUAH-BUAHAN only (exclude KELAPA)
    if (!entry.isFruitCategory) continue;

    const metrics = buildSnapshotMetrics(
      klByItem.get(entry.itemCode) ?? [],
      dataset.premises
    );

    if (metrics) {
      if (metrics.updatedDate > maxDate) maxDate = metrics.updatedDate;
      items.push({
        id: `kpdn-${entry.itemCode}`,
        itemCode: entry.itemCode,
        kpdnName: entry.kpdnName,
        officialCategory: entry.officialCategory,
        isFruitCategory: true,
        category: entry.category,
        nameEn: entry.nameEn,
        nameMs: entry.nameMs,
        nameZh: entry.nameZh,
        searchKeywords: entry.searchKeywords,
        unit: entry.unit,
        officialUnit: entry.officialUnit,
        quoteStatus: 'available',
        summary: metrics.summary,
        stores: metrics.stores,
        trendPoints: metrics.trendPoints,
        trendPct: metrics.trendPct,
        updatedDate: metrics.updatedDate,
      });
    } else {
      items.push({
        id: `kpdn-${entry.itemCode}`,
        itemCode: entry.itemCode,
        kpdnName: entry.kpdnName,
        officialCategory: entry.officialCategory,
        isFruitCategory: true,
        category: entry.category,
        nameEn: entry.nameEn,
        nameMs: entry.nameMs,
        nameZh: entry.nameZh,
        searchKeywords: entry.searchKeywords,
        unit: entry.unit,
        officialUnit: entry.officialUnit,
        quoteStatus: dataset.nationwideQuotedCodes.has(entry.itemCode)
          ? 'no_local_quote'
          : 'kpdn_no_data',
        summary: null,
        stores: [],
        trendPoints: [],
        trendPct: 0,
        updatedDate: '',
      });
    }
  }

  return {
    updatedDate: maxDate || dataset.latestDate,
    fetchedAt: dataset.fetchedAt,
    items,
  };
}
