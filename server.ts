import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const GRAPH_VERSION = 'v21.0';
const GRAPH_HOST = 'graph.facebook.com';
const GRAPH_BASE_URL = `https://${GRAPH_HOST}/${GRAPH_VERSION}`;

const ALLOWED_DATE_PRESETS = new Set([
  'today',
  'yesterday',
  'last_7d',
  'last_30d',
  'this_month',
  'last_month',
  'maximum',
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const RESULT_ACTION_PRIORITY = [
  'onsite_conversion.messaging_conversation_started_7d',
  'purchase',
  'omni_purchase',
  'lead',
  'onsite_conversion.lead_grouped',
  'complete_registration',
  'add_to_cart',
  'link_click',
];

const WA_CONV_ACTION_KEYS = [
  'onsite_conversion.messaging_conversation_started_7d',
  'messaging_conversation_started_7d',
  'onsite_conversion.total_messaging_connection',
];

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16kb' }));

// ---------- Explicit CORS Allowlist (no wildcard * on auth endpoints) ----------
const DEFAULT_ALLOWED_ORIGINS = [
  'https://wingfatt.ai.studio',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'https://appassets.androidplatform.net',
];

function buildAllowedOrigins(): Set<string> {
  const set = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const appUrl = (process.env['APP_URL'] || '').trim();
  if (appUrl) {
    try {
      set.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  const extra = (process.env['ALLOWED_ORIGINS'] || '').trim();
  if (extra) {
    for (const part of extra.split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (cleaned) set.add(cleaned);
    }
  }
  return set;
}

const ALLOWED_ORIGINS = buildAllowedOrigins();

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    const normalized = origin.replace(/\/+$/, '');
    if (ALLOWED_ORIGINS.has(normalized)) {
      res.setHeader('Access-Control-Allow-Origin', normalized);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization',
      );
      res.setHeader('Access-Control-Max-Age', '600');
    } else if (req.method === 'OPTIONS') {
      res.status(403).end();
      return;
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// ---------- Server-Side Owner Auth (Stateless HMAC Token + Revocation Version) ----------
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (client clears on close)
const STATE_DIR = path.resolve('.data');
const STATE_FILE = path.join(STATE_DIR, 'ads-auth-state.json');

interface AuthState {
  tokenVersion: number;
  revokedBefore: number;
}

function loadAuthState(): AuthState {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthState>;
    const tokenVersion =
      typeof parsed.tokenVersion === 'number' &&
      Number.isInteger(parsed.tokenVersion) &&
      parsed.tokenVersion >= 1
        ? parsed.tokenVersion
        : 1;
    const revokedBefore =
      typeof parsed.revokedBefore === 'number' &&
      Number.isFinite(parsed.revokedBefore)
        ? parsed.revokedBefore
        : 0;
    return { tokenVersion, revokedBefore };
  } catch {
    return { tokenVersion: 1, revokedBefore: 0 };
  }
}

function saveAuthState(state: AuthState): void {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        tokenVersion: state.tokenVersion,
        revokedBefore: state.revokedBefore,
      }),
      { encoding: 'utf8', mode: 0o600 },
    );
  } catch {
    // non-fatal if filesystem is read-only
  }
}

let authState: AuthState = loadAuthState();

function getEnvPassword(): string {
  return (process.env['ADS_ADMIN_PASSWORD'] || '').trim();
}

/**
 * Derives a deterministic HMAC signing key from server-side secrets:
 * - When ADS_ADMIN_PASSWORD is set: changing ADS_ADMIN_PASSWORD immediately
 *   rotates the key and invalidates ALL existing sessions across ALL devices.
 * - Sessions survive server restarts and Cloud Run scale-to-zero automatically.
 * - If ADS_SESSION_SECRET is also set, both secrets are folded into the key.
 */
function getSigningKey(): string {
  const envPwd = getEnvPassword();
  const envSessionSecret = (process.env['ADS_SESSION_SECRET'] || '').trim();
  if (envPwd && envSessionSecret) {
    return crypto
      .createHmac('sha256', envSessionSecret)
      .update(`fruitledger-ads-v1:${envPwd}`, 'utf8')
      .digest('hex');
  }
  if (envPwd) {
    return crypto
      .createHash('sha256')
      .update(`fruitledger-ads-v1:${envPwd}`, 'utf8')
      .digest('hex');
  }
  if (envSessionSecret) {
    return crypto
      .createHash('sha256')
      .update(`fruitledger-ads-v1:${envSessionSecret}`, 'utf8')
      .digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

function verifyEnvPassword(plain: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(plain, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyOwnerPassword(plain: string): boolean {
  if (!plain) return false;
  const envPwd = getEnvPassword();
  if (!envPwd) return false;
  return verifyEnvPassword(plain, envPwd);
}

function signSessionToken(rememberMe: boolean): {
  token: string;
  expiresAt: number;
  rememberMe: boolean;
} {
  const now = Date.now();
  const ttl = rememberMe ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  const expiresAt = now + ttl;
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'owner',
      ver: authState.tokenVersion,
      iat: now,
      exp: expiresAt,
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt, rememberMe };
}

function verifySessionToken(token: string): boolean {
  if (!getEnvPassword()) return false;
  if (!token || typeof token !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig || sig.includes('.')) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { sub?: string; ver?: number; iat?: number; exp?: number };
    if (parsed.sub !== 'owner') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return false;
    // Reload latest revocation state from disk if updated by restart/worker
    const latest = loadAuthState();
    if (latest.tokenVersion >= authState.tokenVersion) {
      authState = latest;
    }
    if (typeof parsed.ver !== 'number' || parsed.ver !== authState.tokenVersion) {
      return false;
    }
    if (
      typeof parsed.iat === 'number' &&
      authState.revokedBefore > 0 &&
      parsed.iat < authState.revokedBefore
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

// Per-IP login rate limiter (5 consecutive failed attempts -> 15-minute lockout)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getLockoutRemainingMs(key: string): number {
  const entry = loginFailures.get(key);
  if (!entry) return 0;
  const now = Date.now();
  if (now > entry.resetAt) {
    loginFailures.delete(key);
    return 0;
  }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    return entry.resetAt - now;
  }
  return 0;
}

function recordLoginFailure(key: string): { count: number; locked: boolean } {
  const now = Date.now();
  if (loginFailures.size > 1000) {
    for (const [k, v] of loginFailures.entries()) {
      if (now > v.resetAt) loginFailures.delete(k);
    }
  }
  const entry = loginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { count: 1, locked: false };
  }
  entry.count += 1;
  if (entry.count >= LOGIN_MAX_FAILURES) {
    entry.resetAt = now + LOGIN_WINDOW_MS;
    return { count: entry.count, locked: true };
  }
  return { count: entry.count, locked: false };
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function requireAdsAuth(req: Request, res: Response, next: NextFunction): void {
  if (!getEnvPassword()) {
    res.status(401).json({
      errorCode: 'PASSWORD_NOT_CONFIGURED',
      missingSecret: true,
      error: '服务器未设定 ADS_ADMIN_PASSWORD，请先到 Secrets 设定',
    });
    return;
  }
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({
      errorCode: 'UNAUTHORIZED',
      error: '请先登录',
    });
    return;
  }
  next();
}

// ---------- Auth Endpoints ----------
app.get('/api/auth/status', (req, res) => {
  const hasPassword = Boolean(getEnvPassword());
  const authenticated = hasPassword && verifySessionToken(extractBearerToken(req));
  res.json({
    configured: hasPassword,
    needsSetup: false,
    missingSecret: !hasPassword,
    authenticated,
  });
});

app.post('/api/auth/setup', (_req, res) => {
  res.status(403).json({
    errorCode: 'SETUP_DISABLED',
    error: '已关闭首次自助设密，请在服务器 Secrets 设定 ADS_ADMIN_PASSWORD',
  });
});

app.post('/api/auth/login', (req, res) => {
  if (!getEnvPassword()) {
    res.status(503).json({
      errorCode: 'PASSWORD_NOT_CONFIGURED',
      missingSecret: true,
      error: '服务器未设定 ADS_ADMIN_PASSWORD，拒绝登录，请先到 Secrets 设定',
    });
    return;
  }
  const key = getClientKey(req);
  const remainingMs = getLockoutRemainingMs(key);
  if (remainingMs > 0) {
    const mins = Math.max(1, Math.ceil(remainingMs / 60000));
    res.status(429).json({
      errorCode: 'RATE_LIMITED',
      retryAfterMs: remainingMs,
      error: `连续错误次数过多，已暂停登录，请 ${mins} 分钟后再试`,
    });
    return;
  }
  const password =
    typeof req.body?.password === 'string' ? req.body.password : '';
  if (!verifyOwnerPassword(password)) {
    const result = recordLoginFailure(key);
    if (result.locked) {
      res.status(429).json({
        errorCode: 'RATE_LIMITED',
        retryAfterMs: LOGIN_WINDOW_MS,
        error: '连续输错密码 5 次，已暂停登录 15 分钟',
      });
      return;
    }
    const left = Math.max(0, LOGIN_MAX_FAILURES - result.count);
    res.status(401).json({
      errorCode: 'INVALID_PASSWORD',
      attemptsLeft: left,
      error: `密码错误（还可尝试 ${left} 次）`,
    });
    return;
  }
  clearLoginFailures(key);
  const rememberMe = req.body?.rememberMe !== false;
  const session = signSessionToken(rememberMe);
  res.json(session);
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/logout-all', requireAdsAuth, (_req, res) => {
  authState = {
    tokenVersion: authState.tokenVersion + 1,
    revokedBefore: Date.now(),
  };
  saveAuthState(authState);
  res.json({ ok: true });
});

function getMetaConfig(): { accessToken: string; accountId: string } | null {
  const accessToken = (process.env['META_ACCESS_TOKEN'] || '').trim();
  const rawAccount = (process.env['META_AD_ACCOUNT_ID'] || '').trim();
  if (!accessToken || !rawAccount) return null;
  const normalized = rawAccount.startsWith('act_')
    ? rawAccount
    : `act_${rawAccount}`;
  if (!/^act_\d+$/.test(normalized)) return null;
  return { accessToken, accountId: normalized };
}

function isSafeGraphNextUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === GRAPH_HOST;
  } catch {
    return false;
  }
}

interface GraphErrorBody {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
}

function isTokenExpiredError(status: number, err?: GraphErrorBody): boolean {
  if (status === 401) return true;
  if (!err) return false;
  if (err.code === 190) return true;
  if (err.type === 'OAuthException' && (err.code === 102 || err.code === 190)) {
    return true;
  }
  if (
    err.error_subcode === 458 ||
    err.error_subcode === 460 ||
    err.error_subcode === 463 ||
    err.error_subcode === 467
  ) {
    return true;
  }
  return false;
}

interface GraphActionEntry {
  action_type?: string;
  value?: string;
}

interface GraphInsightRow {
  date_start?: string;
  date_stop?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
  frequency?: string;
  publisher_platform?: string;
  platform_position?: string;
  actions?: GraphActionEntry[];
  video_thruplay_watched_actions?: GraphActionEntry[];
  cost_per_action_type?: GraphActionEntry[];
  purchase_roas?: GraphActionEntry[];
}

interface GraphAdEntity {
  id?: string;
  name?: string;
  status?: string;
  effective_status?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  campaign?: {
    id?: string;
    name?: string;
    objective?: string;
  };
  adset?: {
    id?: string;
    name?: string;
    daily_budget?: string;
    lifetime_budget?: string;
    optimization_goal?: string;
  };
  insights?: {
    data?: GraphInsightRow[];
  };
}

interface GraphAudienceEntity {
  id?: string;
  name?: string;
  subtype?: string;
  approximate_count_lower_bound?: number;
  approximate_count_upper_bound?: number;
}

interface GraphListResponse<T> {
  data?: T[];
  paging?: { next?: string };
  error?: GraphErrorBody;
}

function toNum(raw?: string | number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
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
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatShortMd(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

function extractWaConv(actions?: GraphActionEntry[]): number {
  if (!Array.isArray(actions) || actions.length === 0) return 0;
  for (const key of WA_CONV_ACTION_KEYS) {
    const found = actions.find((a) => a?.action_type === key);
    if (found) {
      const val = toNum(found.value);
      if (val > 0) return val;
    }
  }
  return 0;
}

function extractLinkClicks(ins?: GraphInsightRow): number {
  if (!ins) return 0;
  const inline = toNum(ins.inline_link_clicks);
  if (inline > 0) return inline;
  if (Array.isArray(ins.actions)) {
    const found = ins.actions.find((a) => a?.action_type === 'link_click');
    if (found) return toNum(found.value);
  }
  return 0;
}

function extractThruPlay(ins?: GraphInsightRow): number {
  if (!ins) return 0;
  if (Array.isArray(ins.video_thruplay_watched_actions)) {
    let total = 0;
    for (const entry of ins.video_thruplay_watched_actions) {
      if (entry?.action_type === 'video_view') {
        return toNum(entry.value);
      }
      total += toNum(entry?.value);
    }
    if (total > 0) return total;
  }
  return 0;
}

function pickPrimaryMetric(
  actions?: GraphActionEntry[],
  costPerAction?: GraphActionEntry[],
): { results: number; resultType: string; costPerResult: number } {
  if (!Array.isArray(actions) || actions.length === 0) {
    return { results: 0, resultType: '', costPerResult: 0 };
  }
  const byType = new Map<string, number>();
  for (const a of actions) {
    if (a?.action_type) {
      byType.set(a.action_type, toNum(a.value));
    }
  }
  const cpaByType = new Map<string, number>();
  if (Array.isArray(costPerAction)) {
    for (const c of costPerAction) {
      if (c?.action_type) {
        cpaByType.set(c.action_type, toNum(c.value));
      }
    }
  }
  for (const key of RESULT_ACTION_PRIORITY) {
    const val = byType.get(key);
    if (val && val > 0) {
      return {
        results: val,
        resultType: key,
        costPerResult: cpaByType.get(key) ?? 0,
      };
    }
  }
  return { results: 0, resultType: '', costPerResult: 0 };
}

function pickRoas(purchaseRoas?: GraphActionEntry[]): number {
  if (!Array.isArray(purchaseRoas) || purchaseRoas.length === 0) return 0;
  for (const entry of purchaseRoas) {
    const v = toNum(entry?.value);
    if (v > 0) return v;
  }
  return 0;
}

function classifyAdCategory(
  row: GraphAdEntity,
  thruPlay: number,
  waConv: number,
): 'seeding' | 'sales' {
  const obj = (row.campaign?.objective || '').toUpperCase();
  const goal = (row.adset?.optimization_goal || '').toUpperCase();
  const name = `${row.name || ''} ${row.adset?.name || ''} ${row.campaign?.name || ''}`.toUpperCase();

  if (
    obj.includes('AWARENESS') ||
    obj.includes('VIDEO_VIEWS') ||
    obj.includes('REACH') ||
    goal.includes('THRUPLAY') ||
    goal.includes('VIDEO_VIEW') ||
    goal.includes('REACH') ||
    goal.includes('AD_RECALL') ||
    name.includes('AWARENESS') ||
    name.includes('THRUPLAY') ||
    name.includes('播种')
  ) {
    return 'seeding';
  }
  if (
    obj.includes('ENGAGEMENT') ||
    obj.includes('SALES') ||
    obj.includes('LEAD') ||
    obj.includes('MESSAGES') ||
    obj.includes('CONVERSION') ||
    goal.includes('CONVERSATION') ||
    goal.includes('OFFSITE_CONVERSION') ||
    goal.includes('LEAD') ||
    waConv > 0
  ) {
    return 'sales';
  }
  if (thruPlay > 0 && waConv === 0) return 'seeding';
  return 'sales';
}

function formatPlatformLabel(platform: string, position: string): string {
  const pMap: Record<string, string> = {
    facebook: 'FB',
    instagram: 'IG',
    audience_network: 'Audience Net',
    messenger: 'Messenger',
    threads: 'Threads',
  };
  const posMap: Record<string, string> = {
    feed: 'Feed',
    facebook_reels: 'Facebook Reels',
    facebook_stories: 'Facebook Stories',
    instagram_reels: 'Instagram Reels',
    instagram_stories: 'Instagram Stories',
    instagram_explore: 'Explore',
    instagram_explore_grid_home: 'Explore Grid',
    video_feeds: 'Video Feeds',
    marketplace: 'Marketplace',
    right_hand_column: 'Right Column',
    search: 'Search',
    instream_video: 'In-Stream Video',
    rewarded_video: 'Rewarded Video',
    an_classic: 'Banner / Native',
    story: 'Stories',
    messenger_inbox: 'Inbox',
    messenger_stories: 'Stories',
    reels: 'Reels',
  };
  const pLabel = pMap[platform] || platform || 'Other';
  const posLabel =
    posMap[position] ||
    (position
      ? position
          .split('_')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      : 'All');
  return `${pLabel} · ${posLabel}`;
}

async function fetchAllGraphPages<T>(
  initialUrl: string,
  accessToken: string,
  maxPages = 10,
): Promise<{
  items: T[];
  errorCode?: string;
  error?: string;
  status?: number;
}> {
  const items: T[] = [];
  let nextUrl: string | undefined = initialUrl;
  let pageCount = 0;

  while (nextUrl && pageCount < maxPages) {
    if (!isSafeGraphNextUrl(nextUrl)) {
      return {
        items: [],
        errorCode: 'BAD_URL',
        error: 'Blocked unexpected pagination URL',
        status: 500,
      };
    }
    const resp = await fetch(nextUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    const json = (await resp.json()) as GraphListResponse<T>;
    if (!resp.ok || json.error) {
      if (isTokenExpiredError(resp.status, json.error)) {
        return {
          items: [],
          errorCode: 'TOKEN_EXPIRED',
          error: 'Token 已过期，请更换',
          status: 401,
        };
      }
      // Log only non-sensitive status/error code (never token or raw URL/body)
      console.error(
        `Meta Ads read error: status=${resp.status} code=${json.error?.code ?? 'unknown'}`,
      );
      return {
        items: [],
        errorCode: 'API_ERROR',
        error: json.error?.message || `Meta API error (${resp.status})`,
        status: 400,
      };
    }
    if (Array.isArray(json.data)) {
      items.push(...json.data);
    }
    nextUrl = json.paging?.next;
    pageCount += 1;
  }
  return { items };
}

function summarizeInsightRow(row?: GraphInsightRow) {
  return {
    spend: toNum(row?.spend),
    waConv: extractWaConv(row?.actions),
    thruPlay: extractThruPlay(row),
    reach: toNum(row?.reach),
    clicks: toNum(row?.clicks),
    impressions: toNum(row?.impressions),
  };
}

// Read-only Meta Ads handler using server-side Secrets only (protected by requireAdsAuth)
async function handleFbAdsRequest(req: Request, res: Response) {
  const config = getMetaConfig();
  if (!config) {
    res.status(503).json({
      errorCode: 'NOT_CONFIGURED',
      error: '请先在 Secrets 设定 META_ACCESS_TOKEN 与 META_AD_ACCOUNT_ID',
    });
    return;
  }

  const rawSince =
    typeof req.query['since'] === 'string' ? req.query['since'].trim() : '';
  const rawUntil =
    typeof req.query['until'] === 'string' ? req.query['until'].trim() : '';
  const rawDatePreset =
    typeof req.query['datePreset'] === 'string'
      ? req.query['datePreset'].trim()
      : 'today';

  const hasCustomRange = DATE_RE.test(rawSince) && DATE_RE.test(rawUntil);
  const datePreset = ALLOWED_DATE_PRESETS.has(rawDatePreset)
    ? rawDatePreset
    : 'today';

  const myToday = getMalaysiaToday();
  let effectiveSince = myToday;
  let effectiveUntil = myToday;

  let insightsTimeParamKey: 'time_range' | 'date_preset' = 'date_preset';
  let insightsTimeParamVal = datePreset;
  let nestedInsightFilter = `date_preset(${datePreset})`;

  if (hasCustomRange) {
    const orderedSince = rawSince <= rawUntil ? rawSince : rawUntil;
    const orderedUntil = rawSince <= rawUntil ? rawUntil : rawSince;
    effectiveSince = orderedSince;
    effectiveUntil = orderedUntil;
    const timeRangeJson = JSON.stringify({
      since: orderedSince,
      until: orderedUntil,
    });
    insightsTimeParamKey = 'time_range';
    insightsTimeParamVal = timeRangeJson;
    nestedInsightFilter = `time_range({'since':'${orderedSince}','until':'${orderedUntil}'})`;
  } else {
    if (datePreset === 'yesterday') {
      effectiveSince = shiftIsoDate(myToday, -1);
      effectiveUntil = effectiveSince;
    } else if (datePreset === 'last_7d') {
      effectiveSince = shiftIsoDate(myToday, -6);
      effectiveUntil = myToday;
    } else if (datePreset === 'last_30d') {
      effectiveSince = shiftIsoDate(myToday, -29);
      effectiveUntil = myToday;
    } else if (datePreset === 'this_month') {
      effectiveSince = `${myToday.slice(0, 7)}-01`;
      effectiveUntil = myToday;
    } else if (datePreset === 'last_month') {
      const [y, m] = myToday.split('-').map(Number);
      const firstLast = new Date(Date.UTC(y, m - 2, 1));
      const endLast = new Date(Date.UTC(y, m - 1, 0));
      effectiveSince = `${firstLast.getUTCFullYear()}-${String(firstLast.getUTCMonth() + 1).padStart(2, '0')}-01`;
      effectiveUntil = `${endLast.getUTCFullYear()}-${String(endLast.getUTCMonth() + 1).padStart(2, '0')}-${String(endLast.getUTCDate()).padStart(2, '0')}`;
    } else if (datePreset === 'maximum') {
      effectiveSince = '';
      effectiveUntil = myToday;
    }
  }

  const insightFields =
    'spend,impressions,reach,clicks,inline_link_clicks,ctr,cpc,cpm,frequency,actions,video_thruplay_watched_actions,cost_per_action_type,purchase_roas';

  try {
    // 1. Validate token & read account metadata (name + currency)
    let accountName = config.accountId;
    let currency = 'MYR';

    const accResp = await fetch(
      `${GRAPH_BASE_URL}/${config.accountId}?fields=id,name,currency`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          Accept: 'application/json',
        },
      },
    );
    const accJson = (await accResp.json()) as {
      name?: string;
      currency?: string;
      error?: GraphErrorBody;
    };
    if (!accResp.ok || accJson.error) {
      if (isTokenExpiredError(accResp.status, accJson.error)) {
        res.status(401).json({
          errorCode: 'TOKEN_EXPIRED',
          error: 'Token 已过期，请更换',
        });
        return;
      }
      console.error(
        `Meta account read error: status=${accResp.status} code=${accJson.error?.code ?? 'unknown'}`,
      );
      res.status(400).json({
        errorCode: 'API_ERROR',
        error: accJson.error?.message || `Meta API error (${accResp.status})`,
      });
      return;
    }
    if (accJson.name) accountName = accJson.name;
    if (accJson.currency) currency = accJson.currency;

    // 2. Build parallel read-only GET queries
    const adsParams = new URLSearchParams({
      fields: `id,name,status,effective_status,campaign{id,name,objective},adset{id,name,daily_budget,lifetime_budget,optimization_goal},insights.${nestedInsightFilter}{${insightFields}}`,
      limit: '100',
    });

    const summaryParams = new URLSearchParams({
      fields: insightFields,
      [insightsTimeParamKey]: insightsTimeParamVal,
    });

    const dailyParams = new URLSearchParams({
      fields:
        'date_start,spend,impressions,reach,clicks,inline_link_clicks,actions,video_thruplay_watched_actions',
      time_increment: '1',
      limit: '100',
      [insightsTimeParamKey]: insightsTimeParamVal,
    });

    const placementParams = new URLSearchParams({
      fields:
        'spend,impressions,reach,clicks,inline_link_clicks,actions,video_thruplay_watched_actions',
      breakdowns: 'publisher_platform,platform_position',
      limit: '100',
      [insightsTimeParamKey]: insightsTimeParamVal,
    });

    // 7d vs previous 7d anchored to Malaysia today
    const curr7Until = myToday;
    const curr7Since = shiftIsoDate(curr7Until, -6);
    const prev7Until = shiftIsoDate(curr7Since, -1);
    const prev7Since = shiftIsoDate(prev7Until, -6);

    const curr7Params = new URLSearchParams({
      fields:
        'spend,impressions,reach,clicks,actions,video_thruplay_watched_actions',
      time_range: JSON.stringify({ since: curr7Since, until: curr7Until }),
    });
    const prev7Params = new URLSearchParams({
      fields:
        'spend,impressions,reach,clicks,actions,video_thruplay_watched_actions',
      time_range: JSON.stringify({ since: prev7Since, until: prev7Until }),
    });

    const audienceParams = new URLSearchParams({
      fields:
        'id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound',
      limit: '30',
    });

    const [
      adsRes,
      summaryRes,
      dailyRes,
      placementRes,
      curr7Res,
      prev7Res,
      audiencesRes,
    ] = await Promise.all([
      fetchAllGraphPages<GraphAdEntity>(
        `${GRAPH_BASE_URL}/${config.accountId}/ads?${adsParams.toString()}`,
        config.accessToken,
        5,
      ),
      fetchAllGraphPages<GraphInsightRow>(
        `${GRAPH_BASE_URL}/${config.accountId}/insights?${summaryParams.toString()}`,
        config.accessToken,
        1,
      ),
      fetchAllGraphPages<GraphInsightRow>(
        `${GRAPH_BASE_URL}/${config.accountId}/insights?${dailyParams.toString()}`,
        config.accessToken,
        5,
      ),
      fetchAllGraphPages<GraphInsightRow>(
        `${GRAPH_BASE_URL}/${config.accountId}/insights?${placementParams.toString()}`,
        config.accessToken,
        3,
      ),
      fetchAllGraphPages<GraphInsightRow>(
        `${GRAPH_BASE_URL}/${config.accountId}/insights?${curr7Params.toString()}`,
        config.accessToken,
        1,
      ),
      fetchAllGraphPages<GraphInsightRow>(
        `${GRAPH_BASE_URL}/${config.accountId}/insights?${prev7Params.toString()}`,
        config.accessToken,
        1,
      ),
      // Non-fatal custom audiences fetch
      fetchAllGraphPages<GraphAudienceEntity>(
        `${GRAPH_BASE_URL}/${config.accountId}/customaudiences?${audienceParams.toString()}`,
        config.accessToken,
        1,
      ).catch(() => ({ items: [] as GraphAudienceEntity[] })),
    ]);

    if (adsRes.errorCode === 'TOKEN_EXPIRED' || summaryRes.errorCode === 'TOKEN_EXPIRED') {
      res.status(401).json({
        errorCode: 'TOKEN_EXPIRED',
        error: 'Token 已过期，请更换',
      });
      return;
    }

    if (adsRes.error) {
      res.status(adsRes.status || 400).json({
        errorCode: adsRes.errorCode || 'API_ERROR',
        error: adsRes.error,
      });
      return;
    }

    let seedingSpend = 0;
    let seedingThruPlay = 0;
    let seedingImpressions = 0;
    let salesSpend = 0;
    let salesWaConv = 0;
    let salesClicks = 0;
    let salesImpressions = 0;
    let sumSpend = 0;
    let sumImpressions = 0;
    let sumReach = 0;
    let sumClicks = 0;
    let sumLinkClicks = 0;
    let sumResults = 0;
    let roasWeightedSum = 0;
    let roasSpendSum = 0;

    const items = adsRes.items.map((row) => {
      const ins = row.insights?.data?.[0];
      const spend = toNum(ins?.spend);
      const impressions = toNum(ins?.impressions);
      const reach = toNum(ins?.reach);
      const clicks = toNum(ins?.clicks);
      const linkClicks = extractLinkClicks(ins);
      const ctr = toNum(ins?.ctr);
      const cpc = toNum(ins?.cpc);
      const cpm = toNum(ins?.cpm);
      const frequency = toNum(ins?.frequency);
      const thruPlay = extractThruPlay(ins);
      const waConv = extractWaConv(ins?.actions);
      const primary = pickPrimaryMetric(ins?.actions, ins?.cost_per_action_type);
      const roas = pickRoas(ins?.purchase_roas);
      const category = classifyAdCategory(row, thruPlay, waConv);

      sumSpend += spend;
      sumImpressions += impressions;
      sumReach += reach;
      sumClicks += clicks;
      sumLinkClicks += linkClicks;
      sumResults += primary.results;

      if (category === 'seeding') {
        seedingSpend += spend;
        seedingThruPlay += thruPlay;
        seedingImpressions += impressions;
      } else {
        salesSpend += spend;
        salesWaConv += waConv;
        salesClicks += clicks;
        salesImpressions += impressions;
      }

      if (roas > 0 && spend > 0) {
        roasWeightedSum += roas * spend;
        roasSpendSum += spend;
      }

      const rawDaily = toNum(row.adset?.daily_budget || row.daily_budget);
      const rawLifetime = toNum(row.adset?.lifetime_budget || row.lifetime_budget);

      return {
        id: row.id || '',
        name: row.name || '-',
        status: row.effective_status || row.status || 'UNKNOWN',
        category,
        adsetName: row.adset?.name || '-',
        campaignName: row.campaign?.name || '-',
        parentName: row.adset?.name || row.campaign?.name || '',
        budget:
          rawDaily > 0 ? rawDaily / 100 : rawLifetime > 0 ? rawLifetime / 100 : 0,
        spend,
        impressions,
        reach,
        clicks,
        linkClicks,
        ctr: ctr > 0 ? ctr : impressions > 0 ? (clicks / impressions) * 100 : 0,
        cpc: cpc > 0 ? cpc : clicks > 0 ? spend / clicks : 0,
        cpm: cpm > 0 ? cpm : impressions > 0 ? (spend / impressions) * 1000 : 0,
        frequency:
          frequency > 0 ? frequency : reach > 0 ? impressions / reach : 0,
        thruPlay,
        thruPlayRate: impressions > 0 ? (thruPlay / impressions) * 100 : 0,
        costPerThruPlay: thruPlay > 0 ? spend / thruPlay : 0,
        waConv,
        convRate: linkClicks > 0 ? (waConv / linkClicks) * 100 : clicks > 0 ? (waConv / clicks) * 100 : 0,
        costPerConv: waConv > 0 ? spend / waConv : 0,
        results: primary.results,
        resultType: primary.resultType,
        costPerResult:
          primary.costPerResult > 0
            ? primary.costPerResult
            : primary.results > 0
            ? spend / primary.results
            : 0,
        roas,
      };
    });

    // Prefer account-level insights row for deduplicated reach/frequency/totals
    const accIns = summaryRes.items[0];
    const totalSpend = accIns ? toNum(accIns.spend) : sumSpend;
    const totalImpressions = accIns ? toNum(accIns.impressions) : sumImpressions;
    const totalReach = accIns ? toNum(accIns.reach) : sumReach;
    const totalClicks = accIns ? toNum(accIns.clicks) : sumClicks;
    const totalLinkClicks = accIns ? extractLinkClicks(accIns) : sumLinkClicks;
    const totalCtr =
      accIns && toNum(accIns.ctr) > 0
        ? toNum(accIns.ctr)
        : totalImpressions > 0
        ? (totalClicks / totalImpressions) * 100
        : 0;
    const totalCpc =
      accIns && toNum(accIns.cpc) > 0
        ? toNum(accIns.cpc)
        : totalClicks > 0
        ? totalSpend / totalClicks
        : 0;
    const totalCpm =
      accIns && toNum(accIns.cpm) > 0
        ? toNum(accIns.cpm)
        : totalImpressions > 0
        ? (totalSpend / totalImpressions) * 1000
        : 0;
    const totalFrequency =
      accIns && toNum(accIns.frequency) > 0
        ? toNum(accIns.frequency)
        : totalReach > 0
        ? totalImpressions / totalReach
        : 0;
    const accThruPlay = accIns ? extractThruPlay(accIns) : 0;
    const accWaConv = accIns ? extractWaConv(accIns.actions) : 0;
    const totalRoas =
      accIns && pickRoas(accIns.purchase_roas) > 0
        ? pickRoas(accIns.purchase_roas)
        : roasSpendSum > 0
        ? roasWeightedSum / roasSpendSum
        : 0;

    const finalThruPlay = seedingThruPlay > 0 ? seedingThruPlay : accThruPlay;
    const finalThruPlayBaseImpr =
      seedingImpressions > 0 ? seedingImpressions : totalImpressions;
    const finalWaConv = salesWaConv > 0 ? salesWaConv : accWaConv;
    const finalSalesBaseClicks = salesClicks > 0 ? salesClicks : totalClicks;
    const finalSalesSpend = salesSpend > 0 ? salesSpend : totalSpend;

    const summary = {
      spend: totalSpend,
      impressions: totalImpressions,
      reach: totalReach,
      clicks: totalClicks,
      linkClicks: totalLinkClicks,
      ctr: totalCtr,
      cpc: totalCpc,
      cpm: totalCpm,
      frequency: totalFrequency,
      thruPlay: finalThruPlay,
      thruPlayRate:
        finalThruPlayBaseImpr > 0
          ? (finalThruPlay / finalThruPlayBaseImpr) * 100
          : 0,
      costPerThruPlay: finalThruPlay > 0 ? seedingSpend / finalThruPlay : 0,
      seedingSpend,
      waConv: finalWaConv,
      convRate:
        finalSalesBaseClicks > 0
          ? (finalWaConv / finalSalesBaseClicks) * 100
          : 0,
      costPerConv: finalWaConv > 0 ? finalSalesSpend / finalWaConv : 0,
      salesSpend,
      totalCostPerConv: finalWaConv > 0 ? totalSpend / finalWaConv : 0,
      results: sumResults > 0 ? sumResults : finalWaConv,
      costPerResult:
        sumResults > 0
          ? totalSpend / sumResults
          : finalWaConv > 0
          ? totalSpend / finalWaConv
          : 0,
      roas: totalRoas,
    };

    const daily = (dailyRes.items || [])
      .map((d) => ({
        date: d.date_start || '',
        spend: toNum(d.spend),
        impressions: toNum(d.impressions),
        reach: toNum(d.reach),
        clicks: toNum(d.clicks),
        linkClicks: extractLinkClicks(d),
        thruPlay: extractThruPlay(d),
        waConv: extractWaConv(d.actions),
      }))
      .filter((d) => d.date)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (!effectiveSince && daily.length > 0) {
      effectiveSince = daily[0].date;
    }
    if (!effectiveUntil && daily.length > 0) {
      effectiveUntil = daily[daily.length - 1].date;
    }
    if (!effectiveSince) effectiveSince = myToday;

    const placements = (placementRes.items || [])
      .map((p) => {
        const platform = p.publisher_platform || 'other';
        const position = p.platform_position || 'all';
        return {
          key: `${platform}:${position}`,
          platform,
          position,
          label: formatPlatformLabel(platform, position),
          spend: toNum(p.spend),
          impressions: toNum(p.impressions),
          reach: toNum(p.reach),
          clicks: toNum(p.clicks),
          thruPlay: extractThruPlay(p),
          waConv: extractWaConv(p.actions),
        };
      })
      .sort((a, b) => b.spend - a.spend);

    const compare7d = {
      currentLabel: `${formatShortMd(curr7Since)}-${formatShortMd(curr7Until)}`,
      previousLabel: `${formatShortMd(prev7Since)}-${formatShortMd(prev7Until)}`,
      current: summarizeInsightRow(curr7Res.items?.[0]),
      previous: summarizeInsightRow(prev7Res.items?.[0]),
    };

    const audiences = (audiencesRes.items || []).map((a) => ({
      id: a.id || '',
      name: a.name || '-',
      subtype: a.subtype || '',
      lowerBound:
        typeof a.approximate_count_lower_bound === 'number' &&
        a.approximate_count_lower_bound >= 0
          ? a.approximate_count_lower_bound
          : null,
      upperBound:
        typeof a.approximate_count_upper_bound === 'number' &&
        a.approximate_count_upper_bound >= 0
          ? a.approximate_count_upper_bound
          : null,
    }));

    // Sort ads: Active first, then spend descending
    items.sort((a, b) => {
      const aActive = a.status.toUpperCase() === 'ACTIVE' ? 1 : 0;
      const bActive = b.status.toUpperCase() === 'ACTIVE' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return b.spend - a.spend;
    });

    res.json({
      account: {
        id: config.accountId,
        name: accountName,
        currency,
      },
      range: {
        since: effectiveSince,
        until: effectiveUntil,
      },
      summary,
      items,
      daily,
      placements,
      compare7d,
      audiences,
      count: items.length,
    });
  } catch {
    console.error('Meta Ads proxy request failed');
    res.status(500).json({
      errorCode: 'NETWORK_ERROR',
      error: '读取 Meta Ads 数据失败，请稍后重试',
    });
  }
}

app.get('/api/fb-ads', requireAdsAuth, handleFbAdsRequest);
app.get('/api/meta/ads', requireAdsAuth, handleFbAdsRequest);

// ---------- Public KPDN PriceCatcher Retail Proxy (No DB, KL -> Selangor) ----------
const KPDN_ITEM_CSV_URL = 'https://storage.data.gov.my/pricecatcher/lookup_item.csv';
const KPDN_PREMISE_CSV_URL = 'https://storage.data.gov.my/pricecatcher/lookup_premise.csv';
const KPDN_PRICE_BASE_URL = 'https://storage.data.gov.my/pricecatcher/pricecatcher_';
const KPDN_FRESH_WINDOW_DAYS = 14;
const KPDN_CACHE_TTL_MS = 30 * 60 * 1000;
const KPDN_FORCE_COOLDOWN_MS = 5 * 60 * 1000;

type KpdnChannel = 'hypermarket' | 'supermarket' | 'wet_market' | 'other';

interface KpdnPremiseMeta {
  premiseCode: string;
  premiseName: string;
  address: string;
  premiseType: string;
  channel: KpdnChannel;
  state: 'W.P. Kuala Lumpur' | 'Selangor';
  district: string;
}

interface KpdnCatalogEntry {
  itemCode: string;
  kpdnName: string;
  officialUnit: string;
  unit: string;
}

interface KpdnRawPriceRow {
  date: string;
  premiseCode: string;
  itemCode: string;
  price: number;
}

interface KpdnCompactStore {
  premiseCode: string;
  premiseName: string;
  address: string;
  premiseType: string;
  channel: KpdnChannel;
  state: 'W.P. Kuala Lumpur' | 'Selangor';
  district: string;
  price: number;
  date: string;
}

interface KpdnCompactItem {
  itemCode: string;
  kpdnName: string;
  officialUnit: string;
  unit: string;
  region: 'KL' | 'Selangor' | null;
  isLastQuote: boolean;
  updatedDate: string;
  summary: { min: number; avg: number; max: number; count: number } | null;
  trendPoints: Array<{ date: string; label: string; avg: number }>;
  trendPct: number;
  stores: KpdnCompactStore[];
}

interface KpdnRetailPayload {
  updatedDate: string;
  fetchedAt: number;
  monthsChecked: string[];
  stale: boolean;
  items: KpdnCompactItem[];
}

let kpdnCache: KpdnRetailPayload | null = null;
let kpdnInFlight: Promise<KpdnRetailPayload> | null = null;
let kpdnLastUpstreamAttemptAt = 0;

function kpdnRound2(n: number): number {
  return Math.round(n * 100) / 100;
}

function kpdnFormatShortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
}

function kpdnNormalizeUnit(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (clean === '1kg' || clean === '1 kg') return '1 kg';
  if (clean === '1 biji' || clean === 'sebiji' || clean === '1biji') return '1 pc';
  return raw.trim() || '1 unit';
}

function kpdnParseCsvLine(line: string): string[] {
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

function kpdnClassifyChannel(premiseType: string): KpdnChannel | null {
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

function kpdnGetMonthKeysAsc(): string[] {
  const myt = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const y = myt.getUTCFullYear();
  const m = myt.getUTCMonth();
  const prevDate = new Date(Date.UTC(y, m - 1, 1));
  const prev = `${prevDate.getUTCFullYear()}-${String(
    prevDate.getUTCMonth() + 1,
  ).padStart(2, '0')}`;
  const current = `${y}-${String(m + 1).padStart(2, '0')}`;
  return [prev, current];
}

function kpdnGetFreshCutoffIso(): string {
  const mytTodayMs = Date.now() + 8 * 60 * 60 * 1000;
  const mytDayStartMs = Date.UTC(
    new Date(mytTodayMs).getUTCFullYear(),
    new Date(mytTodayMs).getUTCMonth(),
    new Date(mytTodayMs).getUTCDate(),
  );
  const cutoff = new Date(mytDayStartMs - KPDN_FRESH_WINDOW_DAYS * 86_400_000);
  const y = cutoff.getUTCFullYear();
  const m = String(cutoff.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cutoff.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function kpdnBuildRegionMetrics(
  itemRows: KpdnRawPriceRow[],
  premises: Map<string, KpdnPremiseMeta>,
): {
  updatedDate: string;
  summary: { min: number; avg: number; max: number; count: number };
  trendPoints: Array<{ date: string; label: string; avg: number }>;
  trendPct: number;
  stores: KpdnCompactStore[];
} | null {
  if (itemRows.length === 0) return null;

  const storeMap = new Map<string, KpdnRawPriceRow>();
  const rowsByDate = new Map<string, KpdnRawPriceRow[]>();

  for (const row of itemRows) {
    if (!premises.has(row.premiseCode)) continue;
    const existing = storeMap.get(row.premiseCode);
    if (!existing || row.date >= existing.date) {
      storeMap.set(row.premiseCode, row);
    }
    const list = rowsByDate.get(row.date);
    if (list) list.push(row);
    else rowsByDate.set(row.date, [row]);
  }

  if (storeMap.size === 0) return null;

  const stores: KpdnCompactStore[] = [];
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let itemMaxDate = '';

  for (const row of storeMap.values()) {
    const p = premises.get(row.premiseCode);
    if (!p) continue;
    const price = kpdnRound2(row.price);
    stores.push({
      premiseCode: p.premiseCode,
      premiseName: p.premiseName,
      address: p.address,
      premiseType: p.premiseType,
      channel: p.channel,
      state: p.state,
      district: p.district,
      price,
      date: row.date,
    });
    if (price < min) min = price;
    if (price > max) max = price;
    sum += price;
    if (row.date > itemMaxDate) itemMaxDate = row.date;
  }

  if (stores.length === 0) return null;

  stores.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.premiseName.localeCompare(b.premiseName);
  });

  const summary = {
    min: kpdnRound2(min),
    avg: kpdnRound2(sum / stores.length),
    max: kpdnRound2(max),
    count: stores.length,
  };

  // Exact same per-store latest-price-as-of-date algorithm so last point === summary.avg
  const allDatesAsc = Array.from(rowsByDate.keys()).sort();
  const chartDateSet = new Set(allDatesAsc.slice(-7));
  const runningByStore = new Map<string, number>();
  const trendPoints: Array<{ date: string; label: string; avg: number }> = [];

  for (const date of allDatesAsc) {
    const dayRows = rowsByDate.get(date);
    if (dayRows) {
      for (const row of dayRows) {
        runningByStore.set(row.premiseCode, row.price);
      }
    }
    if (chartDateSet.has(date) && runningByStore.size > 0) {
      let daySum = 0;
      for (const val of runningByStore.values()) daySum += val;
      trendPoints.push({
        date,
        label: kpdnFormatShortDate(date),
        avg: kpdnRound2(daySum / runningByStore.size),
      });
    }
  }

  const firstVal = trendPoints[0]?.avg ?? summary.avg;
  const lastVal = trendPoints[trendPoints.length - 1]?.avg ?? summary.avg;
  const trendPct =
    trendPoints.length >= 2 && firstVal > 0
      ? kpdnRound2(((lastVal - firstVal) / firstVal) * 100)
      : 0;

  return { updatedDate: itemMaxDate, summary, trendPoints, trendPct, stores };
}

async function fetchKpdnMonthRows(
  monthKey: string,
  validCodes: Set<string>,
  premises: Map<string, KpdnPremiseMeta>,
  signal: AbortSignal,
): Promise<{ rows: KpdnRawPriceRow[]; ok: boolean }> {
  const url = `${KPDN_PRICE_BASE_URL}${monthKey}.csv`;
  const csvRes = await fetch(url, { method: 'GET', signal });
  if (!csvRes.ok || !csvRes.body) {
    return { rows: [], ok: false };
  }

  const reader = csvRes.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const rows: KpdnRawPriceRow[] = [];
  let carry = '';
  let skippedHeader = false;

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (!skippedHeader) {
      skippedHeader = true;
      return;
    }
    if (!line) return;
    const parts = line.split(',');
    if (parts.length < 4) return;

    const itemCode = parts[2].trim();
    if (!validCodes.has(itemCode)) return;

    const premiseCode = parts[1].trim();
    if (!premises.has(premiseCode)) return;

    const date = parts[0].trim();
    if (!DATE_RE.test(date)) return;

    const price = Number(parts[3]);
    if (!Number.isFinite(price) || price <= 0 || price > 250) return;

    rows.push({ date, premiseCode, itemCode, price });
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    carry += decoder.decode(value, { stream: true });
    let nlIdx = carry.indexOf('\n');
    let start = 0;
    while (nlIdx !== -1) {
      processLine(carry.slice(start, nlIdx));
      start = nlIdx + 1;
      nlIdx = carry.indexOf('\n', start);
    }
    carry = carry.slice(start);
  }
  carry += decoder.decode();
  if (carry.length > 0) processLine(carry);

  return { rows, ok: true };
}

async function fetchAndBuildKpdnRetailPayload(): Promise<KpdnRetailPayload> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const [itemRes, premiseRes] = await Promise.all([
      fetch(KPDN_ITEM_CSV_URL, { method: 'GET', signal: controller.signal }),
      fetch(KPDN_PREMISE_CSV_URL, { method: 'GET', signal: controller.signal }),
    ]);

    if (!itemRes.ok) throw new Error(`KPDN lookup_item HTTP ${itemRes.status}`);
    if (!premiseRes.ok) {
      throw new Error(`KPDN lookup_premise HTTP ${premiseRes.status}`);
    }

    const [itemCsv, premiseCsv] = await Promise.all([
      itemRes.text(),
      premiseRes.text(),
    ]);

    const catalog: KpdnCatalogEntry[] = [];
    const validCodes = new Set<string>();
    const itemLines = itemCsv.split(/\r?\n/);
    for (let i = 1; i < itemLines.length; i++) {
      const line = itemLines[i];
      if (!line) continue;
      const cols = kpdnParseCsvLine(line);
      if (cols.length < 5) continue;
      const itemCode = cols[0].trim();
      const kpdnName = cols[1].trim();
      const officialUnit = cols[2].trim();
      const itemCategory = cols[4].trim().toUpperCase();
      if (!itemCode || !kpdnName || validCodes.has(itemCode)) continue;
      if (itemCategory !== 'BUAH-BUAHAN') continue;
      validCodes.add(itemCode);
      catalog.push({
        itemCode,
        kpdnName,
        officialUnit,
        unit: kpdnNormalizeUnit(officialUnit),
      });
    }

    const premises = new Map<string, KpdnPremiseMeta>();
    const premiseLines = premiseCsv.split(/\r?\n/);
    for (let i = 1; i < premiseLines.length; i++) {
      const line = premiseLines[i];
      if (!line) continue;
      const cols = kpdnParseCsvLine(line);
      if (cols.length < 6) continue;
      const premiseCode = cols[0].trim();
      const premiseName = cols[1].trim();
      const address = cols[2].trim().replace(/,\s*$/, '');
      const premiseType = cols[3].trim();
      const state = cols[4].trim();
      const district = cols[5].trim();
      if (!premiseCode || !premiseName) continue;
      if (state !== 'W.P. Kuala Lumpur' && state !== 'Selangor') continue;
      const channel = kpdnClassifyChannel(premiseType);
      if (!channel) continue;
      premises.set(premiseCode, {
        premiseCode,
        premiseName,
        address,
        premiseType,
        channel,
        state,
        district:
          district || (state === 'W.P. Kuala Lumpur' ? 'Kuala Lumpur' : 'Selangor'),
      });
    }

    // Fetch BOTH previous and current months in parallel so Jan 1 rollover never empties quotes
    const monthKeysAsc = kpdnGetMonthKeysAsc();
    const monthResults = await Promise.all(
      monthKeysAsc.map((mk) =>
        fetchKpdnMonthRows(mk, validCodes, premises, controller.signal),
      ),
    );

    const anyMonthOk = monthResults.some((r) => r.ok);
    if (!anyMonthOk) {
      throw new Error('Failed to fetch both current and previous KPDN month CSVs');
    }

    const klByItem = new Map<string, KpdnRawPriceRow[]>();
    const selByItem = new Map<string, KpdnRawPriceRow[]>();
    let anyRowCount = 0;

    // Merge chronologically (prev month first, then current month)
    for (const res of monthResults) {
      for (const row of res.rows) {
        const p = premises.get(row.premiseCode);
        if (!p) continue;
        anyRowCount++;
        const target = p.state === 'W.P. Kuala Lumpur' ? klByItem : selByItem;
        const list = target.get(row.itemCode);
        if (list) list.push(row);
        else target.set(row.itemCode, [row]);
      }
    }

    if (anyRowCount === 0) {
      throw new Error('No KL or Selangor BUAH-BUAHAN rows found across 2 months');
    }

    const freshCutoffIso = kpdnGetFreshCutoffIso();
    let overallMaxDate = '';
    const items: KpdnCompactItem[] = [];

    for (const entry of catalog) {
      const klAll = klByItem.get(entry.itemCode) ?? [];
      const selAll = selByItem.get(entry.itemCode) ?? [];
      const klFreshRows = klAll.filter((r) => r.date >= freshCutoffIso);
      const selFreshRows = selAll.filter((r) => r.date >= freshCutoffIso);

      // 1. Prefer quotes strictly within the last 14 days (KL -> Selangor)
      const klFreshMetrics = kpdnBuildRegionMetrics(klFreshRows, premises);
      if (klFreshMetrics) {
        if (klFreshMetrics.updatedDate > overallMaxDate) {
          overallMaxDate = klFreshMetrics.updatedDate;
        }
        items.push({
          itemCode: entry.itemCode,
          kpdnName: entry.kpdnName,
          officialUnit: entry.officialUnit,
          unit: entry.unit,
          region: 'KL',
          isLastQuote: false,
          updatedDate: klFreshMetrics.updatedDate,
          summary: klFreshMetrics.summary,
          trendPoints: klFreshMetrics.trendPoints,
          trendPct: klFreshMetrics.trendPct,
          stores: klFreshMetrics.stores,
        });
        continue;
      }

      const selFreshMetrics = kpdnBuildRegionMetrics(selFreshRows, premises);
      if (selFreshMetrics) {
        if (selFreshMetrics.updatedDate > overallMaxDate) {
          overallMaxDate = selFreshMetrics.updatedDate;
        }
        items.push({
          itemCode: entry.itemCode,
          kpdnName: entry.kpdnName,
          officialUnit: entry.officialUnit,
          unit: entry.unit,
          region: 'Selangor',
          isLastQuote: false,
          updatedDate: selFreshMetrics.updatedDate,
          summary: selFreshMetrics.summary,
          trendPoints: selFreshMetrics.trendPoints,
          trendPct: selFreshMetrics.trendPct,
          stores: selFreshMetrics.stores,
        });
        continue;
      }

      // 2. Only when zero quotes exist in the last 14 days, fall back to last quote in the 2-month window
      const klLastMetrics = kpdnBuildRegionMetrics(klAll, premises);
      if (klLastMetrics) {
        if (klLastMetrics.updatedDate > overallMaxDate) {
          overallMaxDate = klLastMetrics.updatedDate;
        }
        items.push({
          itemCode: entry.itemCode,
          kpdnName: entry.kpdnName,
          officialUnit: entry.officialUnit,
          unit: entry.unit,
          region: 'KL',
          isLastQuote: true,
          updatedDate: klLastMetrics.updatedDate,
          summary: klLastMetrics.summary,
          trendPoints: klLastMetrics.trendPoints,
          trendPct: klLastMetrics.trendPct,
          stores: klLastMetrics.stores,
        });
        continue;
      }

      const selLastMetrics = kpdnBuildRegionMetrics(selAll, premises);
      if (selLastMetrics) {
        if (selLastMetrics.updatedDate > overallMaxDate) {
          overallMaxDate = selLastMetrics.updatedDate;
        }
        items.push({
          itemCode: entry.itemCode,
          kpdnName: entry.kpdnName,
          officialUnit: entry.officialUnit,
          unit: entry.unit,
          region: 'Selangor',
          isLastQuote: true,
          updatedDate: selLastMetrics.updatedDate,
          summary: selLastMetrics.summary,
          trendPoints: selLastMetrics.trendPoints,
          trendPct: selLastMetrics.trendPct,
          stores: selLastMetrics.stores,
        });
        continue;
      }

      items.push({
        itemCode: entry.itemCode,
        kpdnName: entry.kpdnName,
        officialUnit: entry.officialUnit,
        unit: entry.unit,
        region: null,
        isLastQuote: false,
        updatedDate: '',
        summary: null,
        trendPoints: [],
        trendPct: 0,
        stores: [],
      });
    }

    return {
      updatedDate: overallMaxDate,
      fetchedAt: Date.now(),
      monthsChecked: monthKeysAsc.filter((_, idx) => monthResults[idx].ok),
      stale: false,
      items,
    };
  } finally {
    clearTimeout(timeout);
  }
}

app.get('/api/kpdn-retail', async (req, res) => {
  const force = req.query['force'] === '1';
  const now = Date.now();
  const cacheFresh = kpdnCache !== null && now - kpdnCache.fetchedAt < KPDN_CACHE_TTL_MS;
  const forceAllowed = now - kpdnLastUpstreamAttemptAt >= KPDN_FORCE_COOLDOWN_MS;

  if (kpdnCache && (cacheFresh && !(force && forceAllowed))) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(kpdnCache);
    return;
  }

  try {
    if (!kpdnInFlight) {
      kpdnLastUpstreamAttemptAt = now;
      kpdnInFlight = fetchAndBuildKpdnRetailPayload().finally(() => {
        kpdnInFlight = null;
      });
    }
    const payload = await kpdnInFlight;
    kpdnCache = payload;
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(payload);
  } catch (err) {
    console.error('KPDN retail fetch failed:', err instanceof Error ? err.message : err);
    if (kpdnCache) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...kpdnCache, stale: true });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({
      error: 'KPDN retail data temporarily unavailable',
    });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
