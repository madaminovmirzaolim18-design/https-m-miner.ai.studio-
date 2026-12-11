import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import {
  MAX_UZS_DEPOSIT,
  MIN_UZS_DEPOSIT,
  M_PER_1000_UZS,
  TASK_REWARDS,
  UZS_PER_M,
  claimAnnouncementPromo,
  claimDailyStreak,
  claimInitialAdminPasscode,
  claimTask,
  createAnnouncement,
  createClickInvoice,
  createDeposit,
  createWithdraw,
  deleteAnnouncement,
  getLeaderboard,
  getTransactionByPayload,
  getUserTransactions,
  isStoredAdminPasscodeSet,
  listAnnouncements,
  markClickInvoicePaid,
  recordTaps,
  syncUser,
  toggleAnnouncementActive,
  updateUserProfile,
  verifyStoredAdminPasscode,
  type AnnouncementKind,
  type TaskId,
} from './src/db/sqlite.ts';

dotenv.config();

const PORT = 3000;
const DEFAULT_BOT_USERNAME = 'mine_game2026_bot';
const DEFAULT_COMMUNITY_URL = process.env.TELEGRAM_CHANNEL_URL?.trim() || 'https://t.me/mine_game2026';
let resolvedBotUsername = DEFAULT_BOT_USERNAME;
const ALLOWED_NETWORKS = new Set(['TRX (TRC20)', 'TON', 'USDT (TRC20)']);
const EPHEMERAL_ADMIN_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function getBotConfig() {
  const botToken = process.env.BOT_TOKEN?.trim() || '';
  const providerToken = process.env.TELEGRAM_PAYMENT_PROVIDER_TOKEN?.trim() || '';
  const adminId = process.env.ADMIN_ID?.trim() || '';
  const adminPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  const appUrl = process.env.APP_URL?.trim() || '';
  const webhookSecret =
    process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ||
    (botToken
      ? crypto.createHmac('sha256', botToken).update('m_miner_webhook').digest('hex').slice(0, 32)
      : '');
  return { botToken, providerToken, adminId, adminPasscode, appUrl, webhookSecret };
}

function parsePositiveUserId(value: unknown): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(num) || num <= 0 || num > 9_999_999_999_999) {
    return null;
  }
  return num;
}

function verifyTelegramInitData(initData: string, botToken: string): {
  user?: { id: number; username?: string; first_name?: string };
} | null {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const userRaw = params.get('user');
    if (!userRaw) return {};
    const parsedUser = JSON.parse(userRaw) as { id?: unknown; username?: unknown; first_name?: unknown };
    const id = parsePositiveUserId(parsedUser.id);
    if (!id) return null;

    return {
      user: {
        id,
        username: typeof parsedUser.username === 'string' ? parsedUser.username : undefined,
        first_name: typeof parsedUser.first_name === 'string' ? parsedUser.first_name : undefined,
      },
    };
  } catch {
    return null;
  }
}

function resolveAuthenticatedUser(req: express.Request): {
  userId: number;
  username?: string;
  firstName?: string;
  isVerifiedTelegram: boolean;
} | null {
  const { botToken } = getBotConfig();
  const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';

  if (botToken && initData) {
    const verified = verifyTelegramInitData(initData, botToken);
    if (verified?.user) {
      return {
        userId: verified.user.id,
        username: verified.user.username,
        firstName: verified.user.first_name,
        isVerifiedTelegram: true,
      };
    }
    return null;
  }

  const userId = parsePositiveUserId(req.body?.userId);
  if (!userId) return null;

  return {
    userId,
    username: typeof req.body?.username === 'string' ? req.body.username : undefined,
    firstName: typeof req.body?.firstName === 'string' ? req.body.firstName : undefined,
    isVerifiedTelegram: false,
  };
}

function issueAdminSessionToken(): string {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', EPHEMERAL_ADMIN_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', EPHEMERAL_ADMIN_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

async function callTelegramApi<T = unknown>(
  botToken: string,
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; result?: T; description?: string };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function registerTelegramWebhookIfConfigured(): Promise<void> {
  const { botToken, appUrl, webhookSecret } = getBotConfig();
  if (!botToken) return;

  try {
    const meResp = await callTelegramApi<{ username?: string }>(botToken, 'getMe', {});
    if (meResp.ok && meResp.result?.username) {
      resolvedBotUsername = meResp.result.username;
    }

    if (appUrl.startsWith('https://')) {
      const webhookUrl = `${appUrl.replace(/\/+$/, '')}/api/telegram/webhook`;
      await callTelegramApi(botToken, 'setWebhook', {
        url: webhookUrl,
        secret_token: webhookSecret,
        allowed_updates: ['message', 'pre_checkout_query'],
      });
    }
  } catch (err) {
    console.warn('Telegram bot bootstrap skipped:', err instanceof Error ? err.message : err);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/payment/config', (_req, res) => {
    const { botToken, providerToken } = getBotConfig();
    res.json({
      botUsername: resolvedBotUsername,
      communityUrl: DEFAULT_COMMUNITY_URL,
      clickConfigured: Boolean(botToken && providerToken),
      hasBotToken: Boolean(botToken),
      hasProviderToken: Boolean(providerToken),
      currency: 'UZS',
      minUzs: MIN_UZS_DEPOSIT,
      maxUzs: MAX_UZS_DEPOSIT,
      uzsPerM: UZS_PER_M,
      mPer1000Uzs: M_PER_1000_UZS,
    });
  });

  app.get('/api/leaderboard', (req, res) => {
    const userIdParam = req.query.userId ? parsePositiveUserId(req.query.userId) : null;
    const data = getLeaderboard(userIdParam ?? undefined);
    res.json(data);
  });

  app.get('/api/announcements', (req, res) => {
    const userIdParam = req.query.userId ? parsePositiveUserId(req.query.userId) : null;
    const isAdmin = verifyAdminSessionToken(req.header('authorization'));
    const items = listAnnouncements(userIdParam ?? undefined, isAdmin);
    res.json({ announcements: items });
  });

  app.post('/api/announcements/claim', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const announcementId = Number(req.body?.announcementId);
    if (!Number.isInteger(announcementId) || announcementId <= 0) {
      res.status(400).json({ error: 'Valid announcementId is required' });
      return;
    }

    try {
      syncUser({
        userId: identity.userId,
        username: identity.username,
        firstName: identity.firstName,
      });
      const result = claimAnnouncementPromo(identity.userId, announcementId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Claim failed' });
    }
  });

  app.post('/api/admin/status', (req, res) => {
    const { botToken, adminId, adminPasscode } = getBotConfig();
    const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
    const parsedAdminId = parsePositiveUserId(adminId);

    let isTelegramAdmin = false;
    if (botToken && initData && parsedAdminId) {
      const verified = verifyTelegramInitData(initData, botToken);
      if (verified?.user?.id === parsedAdminId) {
        isTelegramAdmin = true;
      }
    }

    const envPasscodeActive = Boolean(adminPasscode);
    const passcodeConfigured = envPasscodeActive || isStoredAdminPasscodeSet();
    res.json({
      passcodeConfigured,
      envPasscodeActive,
      isTelegramAdmin,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const { adminPasscode } = getBotConfig();
    if (adminPasscode || isStoredAdminPasscodeSet()) {
      res.status(409).json({ error: 'Admin paroli allaqachon o‘rnatilgan.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    try {
      const created = claimInitialAdminPasscode(passcode);
      if (!created) {
        res.status(409).json({ error: 'Admin paroli allaqachon o‘rnatilgan.' });
        return;
      }
      res.json({ token: issueAdminSessionToken() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bootstrap failed' });
    }
  });

  app.post('/api/admin/login', (req, res) => {
    const { botToken, adminId, adminPasscode } = getBotConfig();
    const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
    const parsedAdminId = parsePositiveUserId(adminId);

    if (botToken && initData && parsedAdminId) {
      const verified = verifyTelegramInitData(initData, botToken);
      if (verified?.user?.id === parsedAdminId) {
        res.json({ token: issueAdminSessionToken() });
        return;
      }
    }

    const candidate = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!candidate) {
      res.status(401).json({ error: 'Parolni kiriting.' });
      return;
    }

    if (adminPasscode) {
      const a = Buffer.from(candidate);
      const b = Buffer.from(adminPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        res.json({ token: issueAdminSessionToken() });
        return;
      }
      res.status(401).json({ error: "Admin paroli noto'g'ri." });
      return;
    }

    if (verifyStoredAdminPasscode(candidate)) {
      res.json({ token: issueAdminSessionToken() });
      return;
    }

    res.status(401).json({ error: "Admin paroli noto'g'ri." });
  });

  app.post('/api/admin/announcements', (req, res) => {
    if (!verifyAdminSessionToken(req.header('authorization'))) {
      res.status(401).json({ error: 'Admin ruxsati talab qilinadi.' });
      return;
    }

    const kind = req.body?.kind === 'promo' || req.body?.kind === 'news' ? (req.body.kind as AnnouncementKind) : null;
    if (!kind) {
      res.status(400).json({ error: 'Invalid kind (promo or news)' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title : '';
    const summary = typeof req.body?.summary === 'string' ? req.body.summary : '';
    const seasonTag = typeof req.body?.seasonTag === 'string' ? req.body.seasonTag : 'Qishki mavsum';
    const bonusM = Number(req.body?.bonusM || 0);

    try {
      const created = createAnnouncement({
        kind,
        title,
        summary,
        seasonTag,
        bonusM: Number.isFinite(bonusM) ? bonusM : 0,
      });
      res.json({ announcement: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create item' });
    }
  });

  app.patch('/api/admin/announcements/:id/toggle', (req, res) => {
    if (!verifyAdminSessionToken(req.header('authorization'))) {
      res.status(401).json({ error: 'Admin ruxsati talab qilinadi.' });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid ID' });
      return;
    }
    const updated = toggleAnnouncementActive(id);
    if (!updated) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json({ announcement: updated });
  });

  app.delete('/api/admin/announcements/:id', (req, res) => {
    if (!verifyAdminSessionToken(req.header('authorization'))) {
      res.status(401).json({ error: 'Admin ruxsati talab qilinadi.' });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid ID' });
      return;
    }
    const deleted = deleteAnnouncement(id);
    if (!deleted) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/user/sync', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId or Telegram initData is required' });
      return;
    }

    const referredBy = parsePositiveUserId(req.body?.referredBy);
    const user = syncUser({
      userId: identity.userId,
      username: identity.username,
      firstName: identity.firstName,
      referredBy,
    });

    const transactions = getUserTransactions(identity.userId);
    res.json({ user, transactions });
  });

  app.post('/api/user/profile', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const firstName = typeof req.body?.firstName === 'string' ? req.body.firstName : '';
    const username = typeof req.body?.username === 'string' ? req.body.username : '';

    try {
      const user = updateUserProfile(identity.userId, { firstName, username });
      res.json({ user });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Profile update failed' });
    }
  });

  app.post('/api/mine', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const rawTaps = Number(req.body?.taps);
    if (!Number.isInteger(rawTaps) || rawTaps < 1 || rawTaps > 25) {
      res.status(400).json({ error: 'taps must be an integer between 1 and 25' });
      return;
    }

    const result = recordTaps(identity.userId, rawTaps);
    res.json(result);
  });

  app.post('/api/task/claim', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const taskId = req.body?.taskId;
    if (typeof taskId !== 'string' || !(taskId in TASK_REWARDS)) {
      res.status(400).json({ error: 'Invalid taskId' });
      return;
    }

    const result = claimTask(identity.userId, taskId as TaskId);
    res.json(result);
  });

  app.post('/api/streak/checkin', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    syncUser({
      userId: identity.userId,
      username: identity.username,
      firstName: identity.firstName,
    });
    const result = claimDailyStreak(identity.userId);
    res.json(result);
  });

  app.post('/api/payment/click/create-invoice', async (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const amountUzs = Number(req.body?.amountUzs);
    if (!Number.isInteger(amountUzs) || amountUzs < MIN_UZS_DEPOSIT || amountUzs > MAX_UZS_DEPOSIT) {
      res.status(400).json({
        error: `To'lov miqdori ${MIN_UZS_DEPOSIT.toLocaleString('en-US')} dan ${MAX_UZS_DEPOSIT.toLocaleString('en-US')} UZS gacha bo'lishi kerak`,
      });
      return;
    }

    const { botToken, providerToken } = getBotConfig();
    if (!botToken || !providerToken) {
      res.status(503).json({
        error: 'MISSING_SECRETS',
        missingBotToken: !botToken,
        missingProviderToken: !providerToken,
      });
      return;
    }

    try {
      syncUser({
        userId: identity.userId,
        username: identity.username,
        firstName: identity.firstName,
      });
      const { transaction, amountM, payload } = createClickInvoice(identity.userId, amountUzs);

      const tgResp = await callTelegramApi<string>(botToken, 'createInvoiceLink', {
        title: 'M-Miner Balans',
        description: `${amountUzs.toLocaleString('en-US')} UZS evaziga ${amountM.toFixed(8)} M-Coin hisobingizga qo'shiladi.`,
        payload,
        provider_token: providerToken,
        currency: 'UZS',
        prices: [
          {
            label: `${amountM.toFixed(8)} M-Coin`,
            amount: amountUzs * 100,
          },
        ],
      });

      if (!tgResp.ok || !tgResp.result) {
        res.status(502).json({
          error: tgResp.description || 'Telegram invoice yaratishda xatolik yuz berdi',
        });
        return;
      }

      res.json({
        invoiceUrl: tgResp.result,
        payload,
        amountUzs,
        amountM,
        transaction,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'CLICK invoice yaratishda xatolik',
      });
    }
  });

  app.post('/api/payment/click/status', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const payload = typeof req.body?.payload === 'string' ? req.body.payload.trim() : '';
    if (!payload) {
      res.status(400).json({ error: 'Invoice payload is required' });
      return;
    }

    const tx = getTransactionByPayload(payload);
    if (!tx || tx.user_id !== identity.userId) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const user = syncUser({ userId: identity.userId });
    const transactions = getUserTransactions(identity.userId);
    res.json({ transaction: tx, user, transactions });
  });

  app.post('/api/wallet/withdraw', async (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const network = typeof req.body?.network === 'string' ? req.body.network.trim() : '';
    const wallet = typeof req.body?.wallet === 'string' ? req.body.wallet.trim() : '';
    const amountM = Number(req.body?.amountM);

    if (!ALLOWED_NETWORKS.has(network)) {
      res.status(400).json({ error: 'Unsupported network' });
      return;
    }
    if (wallet.length < 8 || wallet.length > 128) {
      res.status(400).json({ error: 'Valid wallet address is required' });
      return;
    }
    if (!Number.isFinite(amountM) || amountM <= 0) {
      res.status(400).json({ error: 'Valid withdrawal amount is required' });
      return;
    }

    try {
      const result = createWithdraw(identity.userId, { network, wallet, amountM });

      const { botToken, adminId } = getBotConfig();
      const parsedAdminId = parsePositiveUserId(adminId);
      if (botToken && parsedAdminId) {
        const mention = result.user.username
          ? `@${escapeHtml(result.user.username)}`
          : escapeHtml(result.user.first_name);
        void callTelegramApi(botToken, 'sendMessage', {
          chat_id: parsedAdminId,
          parse_mode: 'HTML',
          text:
            `🔔 <b>YANGI PUL YECHISH SO'ROVI</b>\n\n` +
            `👤 Foydalanuvchi: ${mention} (<code>${result.user.user_id}</code>)\n` +
            `🌐 Tarmoq: <code>${escapeHtml(network)}</code>\n` +
            `💰 Miqdor: <code>${result.transaction.amount_m.toFixed(8)} M</code> (<code>${result.transaction.amount_trx.toFixed(8)} TRX</code>)\n` +
            `💳 Hamyon: <code>${escapeHtml(wallet)}</code>`,
        });
      }

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Withdrawal failed';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/wallet/deposit', (req, res) => {
    const identity = resolveAuthenticatedUser(req);
    if (!identity) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const amountTrx = Number(req.body?.amountTrx);
    const txid = typeof req.body?.txid === 'string' ? req.body.txid.trim() : '';

    if (!Number.isFinite(amountTrx) || amountTrx <= 0 || amountTrx > 1_000_000) {
      res.status(400).json({ error: 'Valid TRX amount is required' });
      return;
    }
    if (txid.length < 6 || txid.length > 128) {
      res.status(400).json({ error: 'Valid transaction hash (TXID) is required' });
      return;
    }

    try {
      const result = createDeposit(identity.userId, { amountTrx, txid });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Deposit submission failed';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/telegram/webhook', async (req, res) => {
    const { botToken, providerToken, adminId, appUrl, webhookSecret } = getBotConfig();
    if (!botToken) {
      res.status(503).json({ error: 'Bot not configured' });
      return;
    }

    const headerSecret = req.header('x-telegram-bot-api-secret-token') || '';
    if (webhookSecret && headerSecret !== webhookSecret) {
      res.status(401).json({ error: 'Invalid webhook secret' });
      return;
    }

    const update = req.body as Record<string, unknown> | undefined;
    if (!update) {
      res.json({ ok: true });
      return;
    }

    try {
      const preCheckout = update.pre_checkout_query as
        | { id?: string; invoice_payload?: string; total_amount?: number; currency?: string }
        | undefined;
      if (preCheckout?.id) {
        const payload = preCheckout.invoice_payload || '';
        const tx = getTransactionByPayload(payload);
        const isValid =
          Boolean(tx) &&
          tx!.status === 'pending' &&
          preCheckout.currency === 'UZS' &&
          preCheckout.total_amount === tx!.amount_uzs * 100;

        await callTelegramApi(botToken, 'answerPreCheckoutQuery', {
          pre_checkout_query_id: preCheckout.id,
          ok: isValid,
          ...(isValid ? {} : { error_message: "To'lov ma'lumoti topilmadi yoki muddati tugagan." }),
        });
        res.json({ ok: true });
        return;
      }

      const message = update.message as
        | {
            chat?: { id?: number };
            from?: { id?: number; username?: string; first_name?: string };
            text?: string;
            successful_payment?: {
              invoice_payload?: string;
              telegram_payment_charge_id?: string;
              total_amount?: number;
              currency?: string;
            };
            web_app_data?: { data?: string };
          }
        | undefined;

      if (message?.successful_payment?.invoice_payload) {
        const sp = message.successful_payment;
        const chargeId = sp.telegram_payment_charge_id || `tg_${Date.now()}`;
        const paidResult = markClickInvoicePaid(sp.invoice_payload!, chargeId);

        if (paidResult && message.chat?.id) {
          await callTelegramApi(botToken, 'sendMessage', {
            chat_id: message.chat.id,
            parse_mode: 'HTML',
            text:
              `✅ <b>CLICK to'lovingiz tasdiqlandi!</b>\n\n` +
              `💵 To'landi: <code>${paidResult.transaction.amount_uzs.toLocaleString('en-US')} UZS</code>\n` +
              `💎 Qo'shildi: <code>+${paidResult.transaction.amount_m.toFixed(8)} M</code>\n` +
              `💰 Joriy balans: <code>${paidResult.user.balance.toFixed(8)} M</code>`,
          });
        }

        const parsedAdminId = parsePositiveUserId(adminId);
        if (paidResult?.newlyCredited && parsedAdminId) {
          await callTelegramApi(botToken, 'sendMessage', {
            chat_id: parsedAdminId,
            parse_mode: 'HTML',
            text:
              `💳 <b>YANGI CLICK TO'LOV!</b>\n\n` +
              `👤 Foydalanuvchi: <code>${paidResult.user.user_id}</code>\n` +
              `💵 Summa: <code>${paidResult.transaction.amount_uzs.toLocaleString('en-US')} UZS</code>\n` +
              `💎 Berildi: <code>${paidResult.transaction.amount_m.toFixed(8)} M</code>`,
          });
        }

        res.json({ ok: true });
        return;
      }

      if (message?.from?.id && message.text?.startsWith('/start')) {
        const parts = message.text.trim().split(/\s+/);
        const startArg = parts[1] || '';
        const referredBy = startArg.startsWith('ref_')
          ? parsePositiveUserId(startArg.replace('ref_', ''))
          : null;

        const user = syncUser({
          userId: message.from.id,
          username: message.from.username,
          firstName: message.from.first_name,
          referredBy,
        });

        const webAppBase = appUrl || `https://t.me/${DEFAULT_BOT_USERNAME}`;
        if (message.chat?.id && webAppBase.startsWith('https://')) {
          await callTelegramApi(botToken, 'sendMessage', {
            chat_id: message.chat.id,
            parse_mode: 'HTML',
            text:
              `❄️ Salom, <b>${escapeHtml(user.first_name)}</b>! <b>M-Miner Qishki Mavsum</b> botiga xush kelibsiz!\n\n` +
              `💎 Balansingiz: <code>${user.balance.toFixed(8)} M</code>\n` +
              `🏆 Reytingdagi o'rningiz: <code>#${user.rank}</code>\n\n` +
              `Ilovani ochish uchun pastdagi tugmani bosing 👇`,
            reply_markup: {
              keyboard: [[{ text: "⛏️ M-Miner'ni ochish", web_app: { url: webAppBase } }]],
              resize_keyboard: true,
            },
          });
        }
        res.json({ ok: true });
        return;
      }

      if (message?.web_app_data?.data && message.from?.id && message.chat?.id && providerToken) {
        const parsed = JSON.parse(message.web_app_data.data) as {
          action?: string;
          amount_uzs?: number;
        };
        if (parsed.action === 'click_deposit' && Number.isInteger(parsed.amount_uzs)) {
          const amountUzs = parsed.amount_uzs!;
          const { amountM, payload } = createClickInvoice(message.from.id, amountUzs);
          await callTelegramApi(botToken, 'sendInvoice', {
            chat_id: message.chat.id,
            title: 'M-Miner Balans',
            description: `${amountUzs.toLocaleString('en-US')} UZS evaziga ${amountM.toFixed(8)} M-Coin`,
            payload,
            provider_token: providerToken,
            currency: 'UZS',
            prices: [{ label: `${amountM.toFixed(8)} M-Coin`, amount: amountUzs * 100 }],
          });
        }
      }
    } catch (err) {
      console.error('Telegram webhook handler error:', err);
    }

    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`M-Miner server running on http://0.0.0.0:${PORT}`);
    void registerTelegramWebhookIfConfigured();
  });
}

startServer().catch((err) => {
  console.error('Failed to start M-Miner server:', err);
  process.exit(1);
});
