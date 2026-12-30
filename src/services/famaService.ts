export type MarketRegion = 'KL' | 'Selangor';

export interface FamaQuote {
  id: string;
  name: string; // official Malay name from catalog/rows
  level: 'Borong' | 'Runcit';
  officialUnit: string; // 'Kilogram' | 'Biji'
  unit: string; // normalized: '1 kg' | '1 pc'
  price: number | null; // null only if neither KL nor Selangor has any non-null quote
  date: string | null; // YYYY-MM-DD of the quote
  region: MarketRegion | null; // 'KL' | 'Selangor' | null
  wow: number | null; // week-over-week change in RM (null for isLastQuote)
  wowFrom: string | null; // YYYY-MM-DD reference date for wow (null for isLastQuote)
  n: number | null; // number of quotes (null if from history series)
  isLastQuote: boolean; // true when quote exists but age > 14 days
}

// Keep alias for existing imports
export type FamaBorongQuote = FamaQuote;

export interface FamaCatalogFruit {
  id: string;
  mergedIds?: string[]; // e.g. ['manggis-import', 'manggis-import-2']
  name: string;
  officialUnit: string;
  unit: string;
  nameZh: string;
  nameEn: string;
  borong: FamaQuote;
  runcit: FamaQuote;
}

export interface FamaSnapshot {
  sourceDate: string; // latest top-level JSON date
  state: string;
  fetchedAt: number;
  fruits: FamaCatalogFruit[];
}

const FAMA_BASE_URL =
  'https://raw.githubusercontent.com/ipohbot-png/fama-price-tracker/master/site/data';
const FAMA_KL_URL = `${FAMA_BASE_URL}/latest_state/W.P.%20KUALA%20LUMPUR.json`;
const FAMA_SELANGOR_URL = `${FAMA_BASE_URL}/latest_state/SELANGOR.json`;
const FAMA_CATALOG_URL = `${FAMA_BASE_URL}/catalog.json`;
const FAMA_SERIES_URL = (id: string) =>
  `${FAMA_BASE_URL}/series/${encodeURIComponent(id)}.json`;

const STATE_KL = 'W.P. KUALA LUMPUR';
const STATE_SELANGOR = 'SELANGOR';
const MAX_FRESH_AGE_DAYS = 14;
const SERIES_CONCURRENCY = 6;

// Fixed duplicate merge inside FAMA catalog (pick newer price per level)
const FAMA_MERGE_GROUPS: Array<{ primaryId: string; aliasIds: string[] }> = [
  { primaryId: 'manggis-import-2', aliasIds: ['manggis-import'] },
];

interface RawCatalogProduct {
  id?: string;
  name?: string;
  kategori?: string;
  unit?: string;
}

interface RawCatalogJson {
  products?: RawCatalogProduct[];
}

const EXTRA_INCLUDED_FAMA_IDS = new Set(['limau-kasturi', 'limau-nipis']);

interface RawStateRow {
  id?: string;
  name?: string;
  unit?: string;
  level?: string;
  price?: number | null;
  date?: string | null;
  wow?: number | null;
  wow_from?: string | null;
  n?: number | null;
}

interface RawStateJson {
  date?: string;
  state?: string;
  rows?: RawStateRow[];
}

interface RawSeriesStateData {
  Borong?: Array<number | null>;
  Runcit?: Array<number | null>;
}

interface RawSeriesJson {
  dates?: string[];
  by_state?: Record<string, RawSeriesStateData | undefined>;
}

interface CandidateQuote {
  price: number;
  date: string;
  region: MarketRegion;
  wow: number | null;
  wowFrom: string | null;
  n: number | null;
  ageDays: number;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeMarketUnit(rawUnit: string): string {
  const clean = (rawUnit || '').trim().toLowerCase();
  if (
    clean === 'kilogram' ||
    clean === '1kg' ||
    clean === '1 kg' ||
    clean === 'kg'
  ) {
    return '1 kg';
  }
  if (
    clean === 'biji' ||
    clean === '1 biji' ||
    clean === '1biji' ||
    clean === 'sebiji' ||
    clean === '1 pc'
  ) {
    return '1 pc';
  }
  return rawUnit.trim() || '1 unit';
}

function getMalaysiaTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function isoDateAgeInDays(dateIso: string, todayIso: string): number {
  const d = Date.parse(`${dateIso}T00:00:00Z`);
  const t = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(d) || !Number.isFinite(t)) return Infinity;
  return (t - d) / 86_400_000;
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

const FAMA_NAME_MAP: Record<string, { zh: string; en: string }> = {
  'anggur-hijau-tanpa-biji': { zh: '无籽青葡萄', en: 'Seedless Green Grapes' },
  'anggur-hitam-tanpa-biji': { zh: '无籽黑葡萄', en: 'Seedless Black Grapes' },
  'anggur-merah-tanpa-biji': { zh: '无籽红葡萄', en: 'Seedless Red Grapes' },
  avocado: { zh: '牛油果', en: 'Avocado' },
  'belimbing-b10': { zh: '杨桃 (B10)', en: 'Starfruit (B10)' },
  'betik-sekaki': { zh: '木瓜 (Sekaki)', en: 'Papaya (Sekaki)' },
  'buah-naga-pitaya-isi-merah': { zh: '红肉火龙果', en: 'Red Dragon Fruit' },
  'cempedak-kampung': { zh: '甘榜尖不辣', en: 'Kampung Cempedak' },
  'cempedak-king': { zh: '尖不辣王', en: 'Cempedak King' },
  'cempedak-klon': { zh: '嫁接尖不辣', en: 'Clone Cempedak' },
  ciku: { zh: '人心果', en: 'Sapodilla (Ciku)' },
  dabai: { zh: '黑橄榄 (Dabai)', en: 'Dabai' },
  dokong: { zh: '龙贡', en: 'Dokong' },
  'dokong-thailand': { zh: '泰国龙贡', en: 'Thai Dokong' },
  duku: { zh: '杜古果', en: 'Duku' },
  'duku-dewan': { zh: 'Duku Dewan', en: 'Duku Dewan' },
  'duku-muar': { zh: '麻坡杜古', en: 'Muar Duku' },
  'durian-belanda': { zh: '红毛榴莲', en: 'Soursop' },
  'durian-chanee-tembaga-thailand': { zh: '泰国青尼榴莲 (Chanee)', en: 'Chanee Durian (TH)' },
  'durian-d24-d24': { zh: 'D24 榴莲', en: 'Durian D24' },
  'durian-duri-hitam-ochii-d200': { zh: '黑刺榴莲 (D200)', en: 'Black Thorn (D200)' },
  'durian-ioi-d168': { zh: 'IOI 榴莲 (D168)', en: 'Durian IOI (D168)' },
  'durian-kampung': { zh: '甘榜榴莲', en: 'Kampung Durian' },
  'durian-klon-kahwin': { zh: '名种嫁接榴莲', en: 'Clone Durian' },
  'durian-musang-king-raja-kunyit-d197': { zh: '猫山王榴莲 (D197)', en: 'Musang King (D197)' },
  'durian-musang-queen-tekka-d160': { zh: '竹脚榴莲 (D160)', en: 'Tekka Durian (D160)' },
  'durian-tangkai-panjang-kan-yau-d158': { zh: '干尧/长柄榴莲 (D158)', en: 'Kan Yau Durian (D158)' },
  'durian-udang-merah-d175': { zh: '红虾榴莲 (D175)', en: 'Red Prawn Durian (D175)' },
  'durian-udang-merah-thailand': { zh: '泰国红虾榴莲', en: 'Red Prawn Durian (TH)' },
  'durian-xo': { zh: 'XO 榴莲', en: 'Durian XO' },
  'epal-hijau': { zh: '青苹果', en: 'Green Apple' },
  'epal-merah-fuji': { zh: '富士苹果', en: 'Fuji Apple' },
  'jambu-air-madu-loceng': { zh: '蜜糖水翁/莲雾', en: 'Honey Water Apple' },
  'jambu-batu': { zh: '番石榴', en: 'Guava' },
  'jambu-batu-tanpa-biji': { zh: '无籽番石榴', en: 'Seedless Guava' },
  'lai-kuning': { zh: '黄皮梨 (Lai Kuning)', en: 'Yellow Pear' },
  langsat: { zh: '冷刹', en: 'Langsat' },
  'limau-bali-pamelo': { zh: '柚子', en: 'Pomelo' },
  'limau-kasturi': { zh: '酸柑', en: 'Calamansi Lime' },
  'limau-mandarin': { zh: '芦柑', en: 'Mandarin Orange' },
  'limau-manis': { zh: '甜柑 (Limau Manis)', en: 'Sweet Tangerine (Limau Manis)' },
  'limau-manis-thailand': { zh: '泰国甜柑 (Limau Manis)', en: 'Thai Sweet Tangerine' },
  'limau-nipis': { zh: '青柠', en: 'Key Lime' },
  'limau-oren-valencia': { zh: '橙 (Valencia)', en: 'Valencia Orange' },
  'longan-kristal': { zh: '水晶龙眼', en: 'Crystal Longan' },
  'mangga-chokanan-ma224': { zh: 'Chokanan 芒果', en: 'Chokanan Mango (MA224)' },
  'mangga-chokanan-thailand': { zh: '泰国 Chokanan 芒果', en: 'Thai Chokanan Mango' },
  'mangga-harumanis-indonesia': { zh: '印尼 Harumanis 芒果', en: 'Harumanis Mango (ID)' },
  'mangga-harumanis-ma128': { zh: '本地 Harumanis 芒果 (MA128)', en: 'Harumanis Mango (MA128)' },
  'mangga-harumanis-thailand': { zh: '泰国 Harumanis 芒果', en: 'Thai Harumanis Mango' },
  'mangga-lemak-manis-thailand': { zh: '泰国 Lemak Manis 芒果', en: 'Thai Lemak Manis Mango' },
  'mangga-mas-hitam-thong-dam-thailand': { zh: '泰国黑金芒', en: 'Thai Thong Dam Mango' },
  'mangga-sala-perlis-sunshine': { zh: '玻璃市 Sala 芒果', en: 'Sala Mango' },
  'mangga-susu-thailand': { zh: '泰国 Susu 芒果', en: 'Thai Susu Mango' },
  'mangga-waterlily-thailand': { zh: '泰国水仙芒', en: 'Thai Waterlily Mango' },
  'mangga-waterlily-gold-golden-lily-thailand': { zh: '泰国金水仙芒', en: 'Thai Golden Lily Mango' },
  manggis: { zh: '山竹', en: 'Mangosteen' },
  'manggis-import': { zh: '进口山竹', en: 'Imported Mangosteen' },
  'manggis-import-2': { zh: '进口山竹', en: 'Imported Mangosteen' },
  'mata-kucing-longan': { zh: '龙眼', en: 'Longan' },
  'nanas-josapine-ac5': { zh: 'Josapine 黄梨', en: 'Josapine Pineapple' },
  'nanas-md2-ac9': { zh: 'MD2 黄梨', en: 'MD2 Pineapple' },
  'nanas-moris-ac1': { zh: 'Morris 黄梨', en: 'Morris Pineapple' },
  'nanas-sarawak-ac2': { zh: '砂拉越黄梨', en: 'Sarawak Pineapple' },
  'nangka-klon-kahwin': { zh: '菠萝蜜 (整粒)', en: 'Jackfruit (Whole)' },
  'nangka-klon-kahwin-ulas-pulp': { zh: '菠萝蜜肉', en: 'Jackfruit (Pulp)' },
  'nangka-tekam-yellow-j33': { zh: 'J33 菠萝蜜 (整粒)', en: 'Jackfruit J33 (Whole)' },
  'nangka-tekam-yellow-j33-ulas-pulp': { zh: 'J33 菠萝蜜肉', en: 'Jackfruit J33 (Pulp)' },
  'pisang-awak-mp1': { zh: '牛屎蕉 (Awak)', en: 'Pisang Awak (MP1)' },
  'pisang-berangan': { zh: '香蕉 (Berangan)', en: 'Banana Berangan' },
  'pisang-cavendish-mp14': { zh: '卡文迪许香蕉', en: 'Cavendish Banana' },
  'pisang-embun-mp7': { zh: '露水蕉 (Embun)', en: 'Pisang Embun (MP7)' },
  'pisang-mas': { zh: '皇帝蕉 (Mas)', en: 'Pisang Mas' },
  'pisang-nangka-mp2': { zh: '波罗蜜蕉 (Nangka)', en: 'Pisang Nangka (MP2)' },
  'pisang-nipah-import': { zh: '进口大芭蕉 (Nipah)', en: 'Pisang Nipah (Import)' },
  'pisang-nipah-mp5-abu-mp6-sabah-kapok': { zh: '大芭蕉 (Nipah/Abu)', en: 'Pisang Nipah / Abu' },
  'pisang-rastali-mp9': { zh: '拉丝塔利蕉', en: 'Pisang Rastali (MP9)' },
  'pisang-tanduk': { zh: '牛角蕉 (Tanduk)', en: 'Pisang Tanduk' },
  pulasan: { zh: '葡萄桑', en: 'Pulasan' },
  'rambutan-anak-sekolah-r191': { zh: '红毛丹 (R191)', en: 'Rambutan (R191)' },
  'rambutan-gading': { zh: '黄红毛丹', en: 'Yellow Rambutan' },
  'rambutan-merah': { zh: '红毛丹', en: 'Red Rambutan' },
  'rambutan-merah-import': { zh: '进口红毛丹', en: 'Imported Rambutan' },
  'rock-melon': { zh: '网纹哈密瓜', en: 'Rock Melon' },
  'tembikai-kuning': { zh: '黄肉西瓜', en: 'Yellow Watermelon' },
  'tembikai-merah': { zh: '红肉西瓜', en: 'Red Watermelon' },
  'tembikai-merah-tanpa-biji': { zh: '无籽红肉西瓜', en: 'Seedless Watermelon' },
  'tembikai-wangi-honey-dew': { zh: '蜜瓜', en: 'Honeydew' },
};

export function getFamaDisplayName(id: string, rawName: string): {
  zh: string;
  en: string;
} {
  const mapped = FAMA_NAME_MAP[id];
  if (mapped) return mapped;
  const titled = toTitleCase(rawName.trim());
  return { zh: titled, en: titled };
}

function buildLevelMap(
  rows: RawStateRow[] | undefined,
  level: 'Borong' | 'Runcit'
): Map<string, RawStateRow> {
  const map = new Map<string, RawStateRow>();
  if (!Array.isArray(rows)) return map;
  for (const row of rows) {
    if (!row || !row.id) continue;
    if (String(row.level || '').trim() !== level) continue;
    map.set(row.id, row);
  }
  return map;
}

function parseLatestRowCandidate(
  row: RawStateRow | undefined,
  region: MarketRegion,
  todayIso: string
): CandidateQuote | null {
  if (!row) return null;
  const rawPrice = typeof row.price === 'number' ? row.price : null;
  const rawDate =
    typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
      ? row.date
      : null;
  if (rawPrice === null || !Number.isFinite(rawPrice) || rawPrice <= 0 || !rawDate) {
    return null;
  }
  return {
    price: round2(rawPrice),
    date: rawDate,
    region,
    wow:
      typeof row.wow === 'number' && Number.isFinite(row.wow)
        ? round2(row.wow)
        : null,
    wowFrom:
      typeof row.wow_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.wow_from)
        ? row.wow_from
        : null,
    n:
      typeof row.n === 'number' && Number.isFinite(row.n) && row.n >= 0
        ? Math.round(row.n)
        : null,
    ageDays: isoDateAgeInDays(rawDate, todayIso),
  };
}

function findLastNonNullSeriesCandidate(
  series: RawSeriesJson | null,
  stateKey: string,
  level: 'Borong' | 'Runcit',
  region: MarketRegion,
  todayIso: string
): CandidateQuote | null {
  if (!series) return null;
  const dates = series.dates;
  const values = series.by_state?.[stateKey]?.[level];
  if (!Array.isArray(dates) || !Array.isArray(values)) return null;
  const len = Math.min(dates.length, values.length);
  for (let i = len - 1; i >= 0; i--) {
    const val = values[i];
    const dt = dates[i];
    if (
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val > 0 &&
      typeof dt === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(dt)
    ) {
      return {
        price: round2(val),
        date: dt,
        region,
        wow: null,
        wowFrom: null,
        n: null,
        ageDays: isoDateAgeInDays(dt, todayIso),
      };
    }
  }
  return null;
}

function pickNewer(
  a: CandidateQuote | null,
  b: CandidateQuote | null
): CandidateQuote | null {
  if (!a) return b;
  if (!b) return a;
  if (b.date > a.date) return b;
  return a;
}

/** Strict priority: KL <=14d -> Selangor <=14d -> KL >14d -> Selangor >14d -> null */
function selectByPriority(
  klCand: CandidateQuote | null,
  selCand: CandidateQuote | null
): CandidateQuote | null {
  if (klCand && klCand.ageDays <= MAX_FRESH_AGE_DAYS) return klCand;
  if (selCand && selCand.ageDays <= MAX_FRESH_AGE_DAYS) return selCand;
  if (klCand) return klCand;
  if (selCand) return selCand;
  return null;
}

function toFamaQuote(
  id: string,
  rawName: string,
  level: 'Borong' | 'Runcit',
  officialUnit: string,
  unit: string,
  candidate: CandidateQuote | null
): FamaQuote {
  if (!candidate) {
    return {
      id,
      name: rawName,
      level,
      officialUnit,
      unit,
      price: null,
      date: null,
      region: null,
      wow: null,
      wowFrom: null,
      n: null,
      isLastQuote: false,
    };
  }

  const isLastQuote = candidate.ageDays > MAX_FRESH_AGE_DAYS;
  return {
    id,
    name: rawName,
    level,
    officialUnit,
    unit,
    price: candidate.price,
    date: candidate.date,
    region: candidate.region,
    // For last quote (> 14 days), NEVER expose wow / wowFrom
    wow: isLastQuote ? null : candidate.wow,
    wowFrom: isLastQuote ? null : candidate.wowFrom,
    n: candidate.n,
    isLastQuote,
  };
}

function pickNewerFamaQuote(a: FamaQuote, b: FamaQuote): FamaQuote {
  if (a.price === null || !a.date) return b;
  if (b.price === null || !b.date) return a;
  return b.date > a.date ? b : a;
}

interface PendingFruit {
  id: string;
  rawName: string;
  officialUnit: string;
  unit: string;
  zh: string;
  en: string;
  klBorong: CandidateQuote | null;
  selBorong: CandidateQuote | null;
  klRuncit: CandidateQuote | null;
  selRuncit: CandidateQuote | null;
  needsSeries: boolean;
}

export async function fetchFamaKlFruits(
  signal?: AbortSignal
): Promise<FamaSnapshot> {
  const [catRes, klRes, selRes] = await Promise.all([
    fetch(FAMA_CATALOG_URL, { method: 'GET', signal }),
    fetch(FAMA_KL_URL, { method: 'GET', signal }),
    fetch(FAMA_SELANGOR_URL, { method: 'GET', signal }).catch(() => null),
  ]);

  if (!catRes.ok) {
    throw new Error(`FAMA catalog HTTP ${catRes.status}`);
  }
  if (!klRes.ok) {
    throw new Error(`FAMA KL JSON HTTP ${klRes.status}`);
  }

  const catJson = (await catRes.json()) as RawCatalogJson;
  const klJson = (await klRes.json()) as RawStateJson;
  const selJson =
    selRes && selRes.ok ? ((await selRes.json()) as RawStateJson) : null;

  if (!Array.isArray(catJson.products)) {
    throw new Error('Invalid FAMA catalog format');
  }
  if (!Array.isArray(klJson.rows)) {
    throw new Error('Invalid FAMA KL JSON format');
  }

  const klBorongById = buildLevelMap(klJson.rows, 'Borong');
  const selBorongById = buildLevelMap(selJson?.rows, 'Borong');
  const klRuncitById = buildLevelMap(klJson.rows, 'Runcit');
  const selRuncitById = buildLevelMap(selJson?.rows, 'Runcit');
  const todayIso = getMalaysiaTodayIso();

  const seenIds = new Set<string>();
  const pendingItems: PendingFruit[] = [];

  for (const prod of catJson.products) {
    if (!prod) continue;
    const id = String(prod.id || '').trim();
    const rawName = String(prod.name || '').trim();
    if (!id || !rawName || seenIds.has(id)) continue;
    if (
      prod.kategori !== 'Buah-Buahan' &&
      !EXTRA_INCLUDED_FAMA_IDS.has(id)
    ) {
      continue;
    }
    seenIds.add(id);

    const officialUnit =
      String(prod.unit || '').trim() ||
      (normalizeMarketUnit(String(prod.unit || '')) === '1 pc' ? 'Biji' : 'Kilogram');
    const unit = normalizeMarketUnit(officialUnit);
    const { zh, en } = getFamaDisplayName(id, rawName);

    const klBorong = parseLatestRowCandidate(klBorongById.get(id), 'KL', todayIso);
    const selBorong = parseLatestRowCandidate(selBorongById.get(id), 'Selangor', todayIso);
    const klRuncit = parseLatestRowCandidate(klRuncitById.get(id), 'KL', todayIso);
    const selRuncit = parseLatestRowCandidate(selRuncitById.get(id), 'Selangor', todayIso);

    const borongFresh =
      (klBorong && klBorong.ageDays <= MAX_FRESH_AGE_DAYS) ||
      (selBorong && selBorong.ageDays <= MAX_FRESH_AGE_DAYS);
    const runcitFresh =
      (klRuncit && klRuncit.ageDays <= MAX_FRESH_AGE_DAYS) ||
      (selRuncit && selRuncit.ageDays <= MAX_FRESH_AGE_DAYS);

    // Fetch history series once if either Borong or Runcit lacks a fresh KL/Selangor quote
    const needsSeries =
      (!borongFresh && !klBorong) || (!runcitFresh && !klRuncit);

    pendingItems.push({
      id,
      rawName,
      officialUnit,
      unit,
      zh,
      en,
      klBorong,
      selBorong,
      klRuncit,
      selRuncit,
      needsSeries,
    });
  }

  const seriesQueue = pendingItems.filter((item) => item.needsSeries);
  let cursor = 0;

  async function runSeriesWorker() {
    while (cursor < seriesQueue.length) {
      const idx = cursor++;
      const item = seriesQueue[idx];
      try {
        const res = await fetch(FAMA_SERIES_URL(item.id), { method: 'GET', signal });
        if (!res.ok) continue;
        const json = (await res.json()) as RawSeriesJson;

        item.klBorong = pickNewer(
          item.klBorong,
          findLastNonNullSeriesCandidate(json, STATE_KL, 'Borong', 'KL', todayIso)
        );
        item.selBorong = pickNewer(
          item.selBorong,
          findLastNonNullSeriesCandidate(
            json,
            STATE_SELANGOR,
            'Borong',
            'Selangor',
            todayIso
          )
        );
        item.klRuncit = pickNewer(
          item.klRuncit,
          findLastNonNullSeriesCandidate(json, STATE_KL, 'Runcit', 'KL', todayIso)
        );
        item.selRuncit = pickNewer(
          item.selRuncit,
          findLastNonNullSeriesCandidate(
            json,
            STATE_SELANGOR,
            'Runcit',
            'Selangor',
            todayIso
          )
        );
      } catch {
        // Ignore individual history fetch failures; keep remaining fruits intact
      }
    }
  }

  if (seriesQueue.length > 0) {
    const workerCount = Math.min(SERIES_CONCURRENCY, seriesQueue.length);
    await Promise.all(Array.from({ length: workerCount }, () => runSeriesWorker()));
  }

  const fruitById = new Map<string, FamaCatalogFruit>();
  const rawFruits: FamaCatalogFruit[] = pendingItems.map((item) => {
    const f: FamaCatalogFruit = {
      id: item.id,
      name: item.rawName,
      officialUnit: item.officialUnit,
      unit: item.unit,
      nameZh: item.zh,
      nameEn: item.en,
      borong: toFamaQuote(
        item.id,
        item.rawName,
        'Borong',
        item.officialUnit,
        item.unit,
        selectByPriority(item.klBorong, item.selBorong)
      ),
      runcit: toFamaQuote(
        item.id,
        item.rawName,
        'Runcit',
        item.officialUnit,
        item.unit,
        selectByPriority(item.klRuncit, item.selRuncit)
      ),
    };
    fruitById.set(f.id, f);
    return f;
  });

  // Apply fixed duplicate merge: manggis-import + manggis-import-2 (keep newer price per level)
  const hiddenAliasIds = new Set<string>();
  for (const group of FAMA_MERGE_GROUPS) {
    const primary = fruitById.get(group.primaryId);
    if (!primary) continue;
    const mergedIds = [primary.id];
    for (const aliasId of group.aliasIds) {
      const alias = fruitById.get(aliasId);
      if (!alias) continue;
      hiddenAliasIds.add(aliasId);
      mergedIds.push(aliasId);
      primary.borong = pickNewerFamaQuote(primary.borong, alias.borong);
      primary.runcit = pickNewerFamaQuote(primary.runcit, alias.runcit);
    }
    primary.mergedIds = mergedIds;
  }

  const fruits = rawFruits.filter((f) => !hiddenAliasIds.has(f.id));

  const klDate = typeof klJson.date === 'string' ? klJson.date : '';
  const selDate = selJson && typeof selJson.date === 'string' ? selJson.date : '';
  const sourceDate = klDate >= selDate ? klDate : selDate;

  return {
    sourceDate,
    state: typeof klJson.state === 'string' ? klJson.state : STATE_KL,
    fetchedAt: Date.now(),
    fruits,
  };
}
