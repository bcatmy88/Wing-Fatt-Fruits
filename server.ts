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

// In-memory scrypt hash used ONLY when ADS_ADMIN_PASSWORD is unset (first-run preview setup)
let claimedPasswordHash: string | null = null;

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
      .update(`fruitledger-ads-v1:${envSessionSecret}:${claimedPasswordHash || ''}`, 'utf8')
      .digest('hex');
  }
  return crypto
    .createHmac('sha256', EPHEMERAL_FALLBACK_SECRET)
    .update(claimedPasswordHash || 'unset', 'utf8')
    .digest('hex');
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(plain, salt, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyEnvPassword(plain: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(plain, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyOwnerPassword(plain: string): boolean {
  if (!plain) return false;
  const envPwd = getEnvPassword();
  if (envPwd) {
    return verifyEnvPassword(plain, envPwd);
  }
  if (claimedPasswordHash) {
    return verifyScryptHash(plain, claimedPasswordHash);
  }
  return false;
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

// Per-IP login rate limiter (5 failed attempts / 15 min)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(key: string): boolean {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function requireAdsAuth(req: Request, res: Response, next: NextFunction): void {
  const hasPassword = Boolean(getEnvPassword() || claimedPasswordHash);
  if (!hasPassword) {
    res.status(401).json({
      errorCode: 'AUTH_REQUIRED',
      needsSetup: true,
      error: '请先设置访问密码',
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
  const hasPassword = Boolean(getEnvPassword() || claimedPasswordHash);
  const authenticated = hasPassword && verifySessionToken(extractBearerToken(req));
  res.json({
    configured: hasPassword,
    needsSetup: !hasPassword,
    authenticated,
  });
});

app.post('/api/auth/setup', (req, res) => {
  if (getEnvPassword() || claimedPasswordHash) {
    res.status(403).json({
      errorCode: 'ALREADY_CONFIGURED',
      error: '访问密码已设置',
    });
    return;
  }
  const password =
    typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6) {
    res.status(400).json({
      errorCode: 'WEAK_PASSWORD',
      error: '密码至少需要 6 个字符',
    });
    return;
  }
  const rememberMe = req.body?.rememberMe !== false;
  claimedPasswordHash = hashPassword(password);
  const session = signSessionToken(rememberMe);
  res.json(session);
});

app.post('/api/auth/login', (req, res) => {
  const hasPassword = Boolean(getEnvPassword() || claimedPasswordHash);
  if (!hasPassword) {
    res.status(401).json({
      errorCode: 'AUTH_REQUIRED',
      needsSetup: true,
      error: '请先设置访问密码',
    });
    return;
  }
  const key = getClientKey(req);
  if (isRateLimited(key)) {
    res.status(429).json({
      errorCode: 'RATE_LIMITED',
      error: '尝试次数过多，请 15 分钟后再试',
    });
    return;
  }
  const password =
    typeof req.body?.password === 'string' ? req.body.password : '';
  if (!verifyOwnerPassword(password)) {
    recordLoginFailure(key);
    res.status(401).json({
      errorCode: 'INVALID_PASSWORD',
      error: '密码错误',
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
