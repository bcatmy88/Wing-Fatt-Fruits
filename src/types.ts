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

export type CustomerStatus = 'unsold' | 'in_progress' | 'closed';

export interface CustomerRecord {
  id: string;
  companyName: string;
  area: string;
  contact?: string;
  phone?: string;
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
  | 'debts'
  | 'products'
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
