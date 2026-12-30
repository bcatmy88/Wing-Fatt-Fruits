import {
  DEFAULT_STORE_SETTINGS,
  getCategoryById,
  PRODUCT_UNITS,
  SAMPLE_CUSTOMERS,
  SAMPLE_PRODUCTS,
  SAMPLE_TRANSACTIONS,
} from '../data/categories';
import {
  CustomerRecord,
  Language,
  LedgerEntry,
  MonthlySummary,
  PaymentMethod,
  ProductRecord,
  ProductUnit,
  StoreSettings,
  ThemeMode,
  Transaction,
} from '../types';

const STORAGE_KEYS = {
  transactions: 'fruitledger_transactions_v1',
  settings: 'fruitledger_settings_v1',
  language: 'fruitledger_lang_v1',
  customers: 'fruitledger_customers_v1',
  products: 'fruitledger_products_v1',
  theme: 'fruitledger_theme_v1',
};

export function loadTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.transactions);
    let list: Transaction[];
    if (!raw) {
      list = SAMPLE_TRANSACTIONS;
    } else {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [];
    }
    const { updated, changed } = ensureCreditInvoiceNumbers(list);
    if (!raw || changed) {
      localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(updated));
    }
    return updated;
  } catch {
    return SAMPLE_TRANSACTIONS;
  }
}

export function saveTransactions(list: Transaction[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(list));
  } catch {
    // Storage quota exceeded — ignore gracefully
  }
}

export function loadSettings(): StoreSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return DEFAULT_STORE_SETTINGS;
    return { ...DEFAULT_STORE_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export function saveSettings(settings: StoreSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadLanguage(): Language {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.language);
    return raw === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(STORAGE_KEYS.language, lang);
  } catch {
    // Ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.theme);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // Ignore
  }
}

export function normalizePhone(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/[-\s]+/g, '').trim();
}

export function loadCustomers(): CustomerRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.customers);
    let list: CustomerRecord[];
    if (!raw) {
      list = SAMPLE_CUSTOMERS;
    } else {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [];
    }
    let changed = !raw;
    const cleaned = list.map((c) => {
      if (!c.phone) return c;
      const norm = normalizePhone(c.phone);
      if (norm !== c.phone) {
        changed = true;
        return { ...c, phone: norm || undefined };
      }
      return c;
    });
    if (changed) {
      localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return SAMPLE_CUSTOMERS;
  }
}

export function saveCustomers(list: CustomerRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(list));
  } catch {
    // Storage quota exceeded — ignore gracefully
  }
}

export function loadProducts(): ProductRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.products);
    if (!raw) {
      localStorage.setItem(
        STORAGE_KEYS.products,
        JSON.stringify(SAMPLE_PRODUCTS)
      );
      return SAMPLE_PRODUCTS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return SAMPLE_PRODUCTS;
  }
}

export function saveProducts(list: ProductRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(list));
  } catch {
    // Storage quota exceeded — ignore gracefully
  }
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  const ny = d.getFullYear();
  const nm = String(d.getMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function generateReceiptNumber(
  date: string,
  existing: Transaction[]
): string {
  const ym = date.slice(0, 7).replace('-', '');
  const prefix = `FR-${ym}-`;
  let maxSeq = 0;
  for (const tx of existing) {
    if (tx.receiptNo && tx.receiptNo.startsWith(prefix)) {
      const seq = Number(tx.receiptNo.slice(prefix.length));
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function generateInvoiceNumber(
  date: string,
  existing: Transaction[]
): string {
  const ym = date.slice(0, 7).replace('-', '');
  const prefix = `INV-${ym}-`;
  let maxSeq = 0;
  for (const tx of existing) {
    if (tx.invoiceNo && tx.invoiceNo.startsWith(prefix)) {
      const seq = Number(tx.invoiceNo.slice(prefix.length));
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function ensureCreditInvoiceNumbers(list: Transaction[]): {
  updated: Transaction[];
  changed: boolean;
} {
  const needsBackfill = list.some(
    (tx) => tx.paymentMethod === 'credit' && !tx.invoiceNo
  );
  if (!needsBackfill) return { updated: list, changed: false };

  // Sort chronologically so assigned sequence numbers match transaction order
  const ordered = [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt - b.createdAt;
  });
  const assignedMap = new Map<string, string>();
  const working: Transaction[] = [];
  for (const tx of ordered) {
    if (tx.paymentMethod === 'credit' && !tx.invoiceNo) {
      const invNo = generateInvoiceNumber(tx.date, working);
      assignedMap.set(tx.id, invNo);
      working.push({ ...tx, invoiceNo: invNo });
    } else {
      working.push(tx);
    }
  }

  return {
    updated: list.map((tx) => {
      const invNo = assignedMap.get(tx.id);
      return invNo ? { ...tx, invoiceNo: invNo } : tx;
    }),
    changed: true,
  };
}

export function getMonthEndDate(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
}

export function getAccountBalanceUpTo(
  transactions: Transaction[],
  _settings: StoreSettings,
  method: PaymentMethod,
  upToDate: string
): number {
  let bal = 0;
  for (const tx of transactions) {
    if (tx.paymentMethod !== method) continue;
    if (tx.date <= upToDate) {
      bal += tx.type === 'income' ? tx.amount : -tx.amount;
    }
  }
  return round2(bal);
}

export function getAccountBalanceBefore(
  transactions: Transaction[],
  _settings: StoreSettings,
  method: PaymentMethod,
  beforeDate: string
): number {
  let bal = 0;
  for (const tx of transactions) {
    if (tx.paymentMethod !== method) continue;
    if (tx.date < beforeDate) {
      bal += tx.type === 'income' ? tx.amount : -tx.amount;
    }
  }
  return round2(bal);
}

export function buildMonthlyLedger(
  transactions: Transaction[],
  settings: StoreSettings,
  method: PaymentMethod,
  monthKey: string
): { entries: LedgerEntry[]; openingBalance: number; closingBalance: number } {
  const monthStart = `${monthKey}-01`;
  const openingBalance = getAccountBalanceBefore(
    transactions,
    settings,
    method,
    monthStart
  );
  const monthItems = transactions
    .filter((tx) => tx.paymentMethod === method && tx.date.startsWith(monthKey))
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });

  let running = openingBalance;
  const entries: LedgerEntry[] = monthItems.map((tx) => {
    const signedAmount = tx.type === 'income' ? tx.amount : -tx.amount;
    running = round2(running + signedAmount);
    return {
      ...tx,
      signedAmount,
      runningBalance: running,
    };
  });

  return {
    entries,
    openingBalance,
    closingBalance: running,
  };
}

export function calculateMonthlySummary(
  transactions: Transaction[],
  settings: StoreSettings,
  monthKey: string
): MonthlySummary {
  const monthTxs = transactions.filter((tx) => tx.date.startsWith(monthKey));
  let totalIn = 0;
  let totalOut = 0;
  let operatingRevenue = 0;
  let realizedRevenue = 0;
  let cogs = 0;
  let operatingExpenses = 0;

  for (const tx of monthTxs) {
    const cat = getCategoryById(tx.categoryId);
    const cls = cat?.accountClass ?? (tx.type === 'income' ? 'revenue' : 'expense');
    const isCredit = tx.paymentMethod === 'credit';

    if (tx.type === 'income') {
      // 赊销仅计入本月业绩 (operatingRevenue)，不计入进账/出账/净额/盈利
      if (cls === 'revenue') operatingRevenue += tx.amount;
      if (isCredit) continue;

      if (cls !== 'equity') totalIn += tx.amount;
      if (cls === 'revenue') realizedRevenue += tx.amount;
    } else {
      // 赊销不计入出账/净额/盈利
      if (isCredit) continue;

      if (cls !== 'equity') totalOut += tx.amount;
      if (cls === 'cost') cogs += tx.amount;
      if (cls === 'expense') operatingExpenses += tx.amount;
    }
  }

  const grossProfit = round2(realizedRevenue - cogs);
  const netProfit = round2(grossProfit - operatingExpenses);
  const monthEnd = getMonthEndDate(monthKey);
  let receivableTotal = 0;
  let payableTotal = 0;
  for (const tx of transactions) {
    if (tx.paymentMethod !== 'credit') continue;
    if (tx.type === 'income') receivableTotal += tx.amount;
    else payableTotal += tx.amount;
  }

  return {
    monthKey,
    totalIn: round2(totalIn),
    totalOut: round2(totalOut),
    netCash: round2(totalIn - totalOut),
    operatingRevenue: round2(operatingRevenue),
    cogs: round2(cogs),
    grossProfit,
    operatingExpenses: round2(operatingExpenses),
    netProfit,
    bankEndBalance: getAccountBalanceUpTo(transactions, settings, 'bank', monthEnd),
    cashEndBalance: getAccountBalanceUpTo(transactions, settings, 'cash', monthEnd),
    receivableTotal: round2(receivableTotal),
    payableTotal: round2(payableTotal),
  };
}

export type PnlPeriodMode = 'month' | 'year' | 'all';

export interface PnlRow {
  categoryId: string;
  label: string;
  count: number;
  amount: number;
}

export function calculatePnlBreakdown(
  transactions: Transaction[],
  monthKey: string,
  mode: PnlPeriodMode = 'month'
) {
  const yearPrefix = monthKey.slice(0, 4);
  const scopedTxs = transactions.filter((tx) => {
    if (mode === 'month') return tx.date.startsWith(monthKey);
    if (mode === 'year') return tx.date.startsWith(yearPrefix);
    return true;
  });

  const revMap = new Map<string, { categoryId: string; label: string; amount: number; count: number }>();
  const expMap = new Map<string, { categoryId: string; label: string; amount: number; count: number }>();
  let capitalIn = 0;
  let drawings = 0;
  let assetNet = 0;

  for (const tx of scopedTxs) {
    const cat = getCategoryById(tx.categoryId);
    const cls = cat?.accountClass ?? (tx.type === 'income' ? 'revenue' : 'expense');
    const itemLabel = (tx.subLabel && tx.subLabel.trim()) || cat?.labelZh || tx.categoryId;

    if (cls === 'revenue') {
      const prev = revMap.get(itemLabel) ?? { categoryId: tx.categoryId, label: itemLabel, amount: 0, count: 0 };
      revMap.set(itemLabel, {
        ...prev,
        amount: round2(prev.amount + tx.amount),
        count: prev.count + 1,
      });
    } else if (cls === 'cost' || cls === 'expense') {
      const prev = expMap.get(itemLabel) ?? { categoryId: tx.categoryId, label: itemLabel, amount: 0, count: 0 };
      expMap.set(itemLabel, {
        ...prev,
        amount: round2(prev.amount + tx.amount),
        count: prev.count + 1,
      });
    } else if (cls === 'equity') {
      if (tx.type === 'income') capitalIn += tx.amount;
      else drawings += tx.amount;
    } else if (cls === 'asset') {
      assetNet += tx.type === 'income' ? -tx.amount : tx.amount;
    }
  }

  const toRows = (map: Map<string, { categoryId: string; label: string; amount: number; count: number }>): PnlRow[] =>
    Array.from(map.values())
      .map((data) => ({
        categoryId: data.categoryId,
        label: data.label,
        count: data.count,
        amount: data.amount,
      }))
      .sort((a, b) => b.amount - a.amount);

  const revenueRows = toRows(revMap);
  const expenseRows = toRows(expMap);

  const totalRevenue = round2(revenueRows.reduce((s, r) => s + r.amount, 0));
  const totalExpense = round2(expenseRows.reduce((s, r) => s + r.amount, 0));
  const netProfit = round2(totalRevenue - totalExpense);
  const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

  return {
    revenueRows,
    expenseRows,
    totalRevenue,
    totalExpense,
    netProfit,
    netMargin,
    capitalIn: round2(capitalIn),
    drawings: round2(drawings),
    assetNet: round2(assetNet),
    txCount: scopedTxs.length,
  };
}

export function calculateBalanceSheet(
  transactions: Transaction[],
  settings: StoreSettings,
  asAtDate: string
) {
  const bankBalance = getAccountBalanceUpTo(transactions, settings, 'bank', asAtDate);
  const cashBalance = getAccountBalanceUpTo(transactions, settings, 'cash', asAtDate);

  let equipmentAssets = 0;
  let bfAssetAdjustment = 0;
  let bfEquity = 0;
  let loansPayable = 0;
  let accountsReceivable = 0;
  let accountsPayable = 0;
  let capitalIn = 0;
  let drawings = 0;
  let retainedProfit = 0;
  let cumulativeTxCount = 0;

  for (const tx of transactions) {
    if (tx.date > asAtDate) continue;
    cumulativeTxCount += 1;
    const cat = getCategoryById(tx.categoryId);
    const cls = cat?.accountClass ?? (tx.type === 'income' ? 'revenue' : 'expense');

    if (tx.paymentMethod === 'credit') {
      if (tx.type === 'income') accountsReceivable += tx.amount;
      else accountsPayable += tx.amount;
    }

    if (cls === 'asset') {
      if (tx.type === 'income') {
        bfEquity += tx.amount;
        bfAssetAdjustment += tx.amount;
      } else {
        equipmentAssets += tx.amount;
      }
    } else if (cls === 'liability') {
      loansPayable += tx.type === 'income' ? tx.amount : -tx.amount;
    } else if (cls === 'equity') {
      if (tx.type === 'income') capitalIn += tx.amount;
      else drawings += tx.amount;
    } else if (cls === 'revenue') {
      retainedProfit += tx.amount;
    } else if (cls === 'cost' || cls === 'expense') {
      retainedProfit -= tx.amount;
    }
  }

  const currentAssets = round2(bankBalance + cashBalance + accountsReceivable);
  const nonCurrentAssets = round2(equipmentAssets);
  const totalAssets = round2(currentAssets + nonCurrentAssets);
  const totalLiabilities = round2(loansPayable + accountsPayable);
  const totalEquity = round2(bfEquity + capitalIn - drawings + retainedProfit);
  const diff = round2(totalAssets - (totalLiabilities + totalEquity));

  return {
    asAtDate,
    bankBalance,
    cashBalance,
    accountsReceivable: round2(accountsReceivable),
    accountsPayable: round2(accountsPayable),
    currentAssets,
    equipmentAssets: round2(equipmentAssets),
    bfAssetAdjustment: round2(bfAssetAdjustment),
    nonCurrentAssets,
    totalAssets,
    loansPayable: round2(loansPayable),
    totalLiabilities,
    openingCapital: round2(bfEquity),
    capitalIn: round2(capitalIn),
    drawings: round2(drawings),
    retainedProfit: round2(retainedProfit),
    totalEquity,
    balanced: Math.abs(diff) < 0.01,
    diff,
    cumulativeTxCount,
  };
}

export function exportTransactionsCsv(
  transactions: Transaction[],
  monthKey: string,
  lang: Language
): void {
  const rows = transactions
    .filter((tx) => tx.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date));

  const header =
    lang === 'zh'
      ? ['日期', '类型', '分类', '会计科目', '项目细分', '客户/商家', '付款方式', '金额(RM)', '发票号', '收据号', '结清日期', '备注']
      : ['Date', 'Type', 'Category', 'Account Class', 'Item', 'Customer/Supplier', 'Payment', 'Amount (RM)', 'Invoice No', 'Receipt No', 'Settled Date', 'Note'];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [header.map(escapeCsv).join(',')];
  for (const tx of rows) {
    const cat = getCategoryById(tx.categoryId);
    const signed = tx.type === 'income' ? tx.amount : -tx.amount;
    lines.push(
      [
        tx.date,
        tx.type === 'income' ? (lang === 'zh' ? '进账' : 'Income') : (lang === 'zh' ? '出账' : 'Expense'),
        lang === 'zh' ? cat?.labelZh ?? tx.categoryId : cat?.labelEn ?? tx.categoryId,
        cat?.accountClass ?? '',
        tx.subLabel,
        tx.party,
        tx.paymentMethod === 'bank'
          ? lang === 'zh'
            ? '转账'
            : 'Bank'
          : tx.paymentMethod === 'credit'
          ? lang === 'zh'
            ? '赊销'
            : 'Credit'
          : lang === 'zh'
          ? '现金'
          : 'Cash',
        signed.toFixed(2),
        tx.invoiceNo ?? '',
        tx.receiptNo ?? '',
        tx.settledDate ?? '',
        tx.note,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fruitledger-${monthKey}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportCustomersCsv(
  customers: CustomerRecord[],
  lang: Language
): void {
  const rows = [...customers].sort((a, b) => a.createdAt - b.createdAt);

  const header =
    lang === 'zh'
      ? ['客户ID', '公司名称', '店面地区', '联系人', '电话', '客户来源', '状态', '成交日期', '备注', '创建日期']
      : ['Customer ID', 'Company Name', 'Area', 'Contact', 'Phone', 'Source', 'Status', 'Closed Date', 'Note', 'Created Date'];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const statusText = (s: CustomerRecord['status']) => {
    if (lang === 'zh') {
      if (s === 'closed') return '已成交';
      if (s === 'in_progress') return '销售中';
      if (s === 'invalid') return '无效客户';
      return '未销售';
    }
    if (s === 'closed') return 'Closed';
    if (s === 'in_progress') return 'In Progress';
    if (s === 'invalid') return 'Invalid';
    return 'Unsold';
  };

  const sourceText = (src?: CustomerRecord['source']) => {
    if (!src) return '';
    if (lang === 'zh') {
      if (src === 'fb_ads') return 'FB 广告';
      if (src === 'broadcast_list') return '群发名单';
      if (src === 'google_traffic') return 'Google 流量';
      if (src === 'referral') return '转介绍';
      return '';
    }
    if (src === 'fb_ads') return 'FB Ads';
    if (src === 'broadcast_list') return 'Broadcast List';
    if (src === 'google_traffic') return 'Google Traffic';
    if (src === 'referral') return 'Referral';
    return '';
  };

  const lines = [header.map(escapeCsv).join(',')];
  for (const c of rows) {
    const createdDate = c.createdAt
      ? new Date(c.createdAt).toISOString().slice(0, 10)
      : '';
    lines.push(
      [
        c.id,
        c.companyName,
        c.area,
        c.contact ?? '',
        c.phone ?? '',
        sourceText(c.source),
        statusText(c.status),
        c.closedDate ?? '',
        c.note ?? '',
        createdDate,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateTag = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fruitledger-customers-${dateTag}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function resizeImageToDataUrl(file: File, maxWidth = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  transactions: Transaction[];
  settings: StoreSettings;
  customers: CustomerRecord[];
  products: ProductRecord[];
}

export function exportBackupJson(
  transactions: Transaction[],
  settings: StoreSettings,
  customers: CustomerRecord[] = [],
  products: ProductRecord[] = []
): void {
  const payload: BackupPayload = {
    version: 3,
    exportedAt: new Date().toISOString(),
    transactions,
    settings,
    customers: customers.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      area: c.area,
      contact: c.contact ?? undefined,
      phone: c.phone ?? undefined,
      source: c.source ?? undefined,
      note: c.note ?? undefined,
      status: c.status,
      closedDate: c.closedDate ?? undefined,
      createdAt: c.createdAt,
    })),
    products,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const dateTag = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fruitledger-backup-${dateTag}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(raw: string): BackupPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.transactions)) return null;
    const validTxs = parsed.transactions.filter(
      (tx: unknown): tx is Transaction =>
        Boolean(tx) &&
        typeof tx === 'object' &&
        typeof (tx as Transaction).id === 'string' &&
        typeof (tx as Transaction).date === 'string' &&
        ((tx as Transaction).type === 'income' ||
          (tx as Transaction).type === 'expense') &&
        typeof (tx as Transaction).amount === 'number'
    );
    const rawSettings =
      parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : {};
    const mergedSettings: StoreSettings = {
      storeNameZh:
        typeof rawSettings.storeNameZh === 'string'
          ? rawSettings.storeNameZh
          : DEFAULT_STORE_SETTINGS.storeNameZh,
      storeNameEn:
        typeof rawSettings.storeNameEn === 'string'
          ? rawSettings.storeNameEn
          : DEFAULT_STORE_SETTINGS.storeNameEn,
      address:
        typeof rawSettings.address === 'string'
          ? rawSettings.address
          : DEFAULT_STORE_SETTINGS.address,
      ssmNumber:
        typeof rawSettings.ssmNumber === 'string'
          ? rawSettings.ssmNumber
          : DEFAULT_STORE_SETTINGS.ssmNumber,
      phone:
        typeof rawSettings.phone === 'string'
          ? rawSettings.phone
          : DEFAULT_STORE_SETTINGS.phone,
      logoDataUrl:
        typeof rawSettings.logoDataUrl === 'string'
          ? rawSettings.logoDataUrl
          : undefined,
      bankName:
        typeof rawSettings.bankName === 'string'
          ? rawSettings.bankName
          : '',
      bankAccountNumber:
        typeof rawSettings.bankAccountNumber === 'string'
          ? rawSettings.bankAccountNumber
          : '',
      bankAccountName:
        typeof rawSettings.bankAccountName === 'string'
          ? rawSettings.bankAccountName
          : '',
    };
    const { updated: normalizedTxs } = ensureCreditInvoiceNumbers(validTxs);
    const validCustomers: CustomerRecord[] = Array.isArray(parsed.customers)
      ? parsed.customers
          .filter(
            (c: unknown): c is CustomerRecord =>
              Boolean(c) &&
              typeof c === 'object' &&
              typeof (c as CustomerRecord).id === 'string' &&
              typeof (c as CustomerRecord).companyName === 'string'
          )
          .map((c: CustomerRecord): CustomerRecord => ({
            id: c.id,
            companyName: c.companyName,
            area: typeof c.area === 'string' ? c.area : '',
            contact: typeof c.contact === 'string' ? c.contact : undefined,
            phone:
              typeof c.phone === 'string' && normalizePhone(c.phone)
                ? normalizePhone(c.phone)
                : undefined,
            source:
              c.source === 'fb_ads' ||
              c.source === 'broadcast_list' ||
              c.source === 'google_traffic' ||
              c.source === 'referral'
                ? c.source
                : undefined,
            note: typeof c.note === 'string' ? c.note : undefined,
            status:
              c.status === 'closed' ||
              c.status === 'in_progress' ||
              c.status === 'invalid'
                ? c.status
                : 'unsold',
            closedDate:
              typeof c.closedDate === 'string' ? c.closedDate : undefined,
            createdAt:
              typeof c.createdAt === 'number' ? c.createdAt : Date.now(),
          }))
      : [];
    const validProducts: ProductRecord[] = Array.isArray(parsed.products)
      ? parsed.products.filter(
          (p: unknown): p is ProductRecord =>
            Boolean(p) &&
            typeof p === 'object' &&
            typeof (p as ProductRecord).id === 'string' &&
            typeof (p as ProductRecord).name === 'string' &&
            typeof (p as ProductRecord).price === 'number' &&
            Array.isArray((p as ProductRecord).units) &&
            (p as ProductRecord).units.every((u) =>
              PRODUCT_UNITS.includes(u as ProductUnit)
            )
        )
      : [];
    return {
      version: 3,
      exportedAt:
        typeof parsed.exportedAt === 'string'
          ? parsed.exportedAt
          : new Date().toISOString(),
      transactions: normalizedTxs,
      settings: mergedSettings,
      customers: validCustomers,
      products: validProducts,
    };
  } catch {
    return null;
  }
}
