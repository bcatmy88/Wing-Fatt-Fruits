export type Language = 'zh' | 'en';

export type ThemeMode = 'light' | 'dark';

export type TransactionType = 'income' | 'expense';

export type PaymentMethod = 'cash' | 'bank' | 'credit';

export type AccountClass =
  | 'revenue'
  | 'cost'
  | 'expense'
  | 'asset'
  | 'liability'
  | 'equity';

export interface CategoryOption {
  id: string;
  type: TransactionType;
  accountClass: AccountClass;
  labelZh: string;
  labelEn: string;
  subPlaceholderZh: string;
  subPlaceholderEn: string;
  lockSubLabel?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  party: string; // customer or supplier name
  categoryId: string;
  subLabel: string; // e.g., Musang King / Wholesale box
  paymentMethod: PaymentMethod;
  amount: number; // positive RM amount
  note: string;
  receiptNo?: string;
  invoiceNo?: string; // auto-generated for credit transactions (INV-YYYYMM-NNN)
  settledDate?: string; // YYYY-MM-DD when a credit invoice is settled
  imageDataUrl?: string; // optional resized receipt image
  items?: TransactionLineItem[]; // optional selected products for operating revenue
  discountType?: 'percent' | 'amount';
  discountValue?: number;
  createdAt: number;
}

export interface StoreSettings {
  storeNameZh: string;
  storeNameEn: string;
  address: string;
  ssmNumber: string;
  phone: string;
  logoDataUrl?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
}

export type CustomerStatus = 'unsold' | 'in_progress' | 'closed' | 'invalid';

export type CustomerSource =
  | 'fb_ads'
  | 'broadcast_list'
  | 'google_traffic'
  | 'referral';

export interface CustomerRecord {
  id: string;
  companyName: string;
  area: string;
  contact?: string;
  phone?: string;
  source?: CustomerSource;
  note?: string;
  status: CustomerStatus;
  closedDate?: string; // YYYY-MM-DD when marked closed (已成交)
  createdAt: number;
}

export type ProductUnit = 'PCS' | 'KG' | 'CRT' | 'PKT' | 'BOX';

export interface ProductRecord {
  id: string;
  name: string;
  price: number;
  units: ProductUnit[];
  note?: string;
  createdDate: string; // YYYY-MM-DD
  createdAt: number;
}

export interface TransactionLineItem {
  productId: string;
  name: string;
  unit: ProductUnit;
  unitPrice: number;
  qty: number;
}

export type AppPage =
  | 'customers'
  | 'accounting'
  | 'fb_ads'
  | 'debts'
  | 'products'
  | 'market_prices'
  | 'backup'
  | 'settings';

export type ActiveModal =
  | null
  | { kind: 'entry'; mode: 'add' | 'edit'; type: TransactionType; tx?: Transaction; defaultMethod?: PaymentMethod }
  | { kind: 'ledger'; method: 'cash' | 'bank' }
  | { kind: 'pnl' }
  | { kind: 'bs' }
  | { kind: 'receipt'; tx: Transaction }
  | { kind: 'invoice'; tx: Transaction }
  | { kind: 'statement'; tab: 'receivable' | 'payable'; party: string };

export interface LedgerEntry extends Transaction {
  signedAmount: number;
  runningBalance: number;
}

export interface MonthlySummary {
  monthKey: string; // YYYY-MM
  totalIn: number; // all cash inflows (operating + equity + B/F)
  totalOut: number; // all cash outflows (operating + drawings + assets)
  netCash: number; // totalIn - totalOut
  operatingRevenue: number; // class === 'revenue'
  cogs: number; // class === 'cost'
  grossProfit: number; // operatingRevenue - cogs
  operatingExpenses: number; // class === 'expense'
  netProfit: number; // grossProfit - operatingExpenses
  bankEndBalance: number;
  cashEndBalance: number;
  receivableTotal: number;
  payableTotal: number;
}

export type MetaAdsLevel = 'campaign' | 'adset' | 'ad';

export type MetaAdCategory = 'seeding' | 'sales';

export type MetaDatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7d'
  | 'last_30d'
  | 'this_month'
  | 'last_month'
  | 'maximum'
  | 'custom';

export interface MetaAdAccount {
  id: string;
  accountId?: string;
  name: string;
  currency: string;
  status?: number;
}

export interface MetaAdsSummary {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  frequency: number;
  thruPlay: number;
  thruPlayRate: number;
  costPerThruPlay: number;
  seedingSpend: number;
  waConv: number;
  convRate: number;
  costPerConv: number;
  salesSpend: number;
  totalCostPerConv: number;
  results: number;
  costPerResult: number;
  roas: number;
}

export interface MetaAdItem {
  id: string;
  name: string;
  status: string;
  category: MetaAdCategory;
  adsetName: string;
  campaignName: string;
  parentName?: string;
  budget: number;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  frequency: number;
  thruPlay: number;
  thruPlayRate: number;
  costPerThruPlay: number;
  waConv: number;
  convRate: number;
  costPerConv: number;
  results: number;
  resultType: string;
  costPerResult: number;
  roas: number;
}

export interface MetaDailyPoint {
  date: string; // YYYY-MM-DD
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  thruPlay: number;
  waConv: number;
}

export interface MetaPlacementItem {
  key: string;
  platform: string;
  position: string;
  label: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  thruPlay: number;
  waConv: number;
}

export interface MetaPeriodMetrics {
  spend: number;
  waConv: number;
  thruPlay: number;
  reach: number;
  clicks: number;
  impressions: number;
}

export interface MetaPeriodCompare {
  currentLabel: string;
  previousLabel: string;
  current: MetaPeriodMetrics;
  previous: MetaPeriodMetrics;
}

export interface MetaAudienceItem {
  id: string;
  name: string;
  subtype: string;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface MetaAdsDashboardResponse {
  account: MetaAdAccount;
  range: {
    since: string;
    until: string;
  };
  summary: MetaAdsSummary;
  items: MetaAdItem[];
  daily: MetaDailyPoint[];
  placements: MetaPlacementItem[];
  compare7d: MetaPeriodCompare;
  audiences: MetaAudienceItem[];
  count: number;
}
