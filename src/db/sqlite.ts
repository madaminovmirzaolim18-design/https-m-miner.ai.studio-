import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import path from 'node:path';

export const TAP_REWARD = 0.00000001;
export const DAILY_LIMIT = 0.00000200;
export const REF_BONUS = 0.00000500;
export const TRX_RATE = 0.08;
export const MIN_WITHDRAW = 0.00001000;
export const MIN_UZS_DEPOSIT = 1000;
export const MAX_UZS_DEPOSIT = 5_000_000;
export const M_PER_1000_UZS = 0.00005000;
export const UZS_PER_M = Math.round(1000 / M_PER_1000_UZS);

export const TASK_REWARDS = {
  tg_channel: 0.00000050,
  tg_chat: 0.00000050,
  daily: 0.00000025,
} as const;

export const STREAK_REWARDS = [
  0.00000025,
  0.00000050,
  0.00000075,
  0.00000100,
  0.00000150,
  0.00000200,
  0.00000500,
] as const;

export type TaskId = keyof typeof TASK_REWARDS;
export type AnnouncementKind = 'promo' | 'news';

export interface UserState {
  user_id: number;
  username: string;
  first_name: string;
  balance: number;
  daily_mined: number;
  last_mine_date: string;
  referrals: number;
  claimed_tasks: Record<string, boolean>;
  streak_days: number;
  last_checkin_date: string;
  can_checkin: boolean;
  next_streak_day: number;
  next_streak_reward: number;
  rank: number;
  total_miners: number;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  first_name: string;
  balance: number;
  balance_trx: number;
  referrals: number;
}

export interface TransactionEntry {
  id: number;
  user_id?: number;
  type: 'withdraw' | 'deposit' | 'click_deposit';
  network: string | null;
  wallet_or_txid: string;
  amount_m: number;
  amount_trx: number;
  amount_uzs: number;
  invoice_payload: string | null;
  status: string;
  created_at: string;
}

export interface AnnouncementEntry {
  id: number;
  kind: AnnouncementKind;
  title: string;
  summary: string;
  season_tag: string;
  bonus_m: number;
  is_active: boolean;
  claimed: boolean;
  claim_count: number;
  created_at: string;
}

const DB_PATH = path.resolve(process.cwd(), 'm_miner.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    username TEXT NOT NULL DEFAULT '',
    first_name TEXT NOT NULL DEFAULT 'Miner',
    balance REAL NOT NULL DEFAULT 0,
    daily_mined REAL NOT NULL DEFAULT 0,
    last_mine_date TEXT NOT NULL DEFAULT '',
    referred_by INTEGER,
    referrals INTEGER NOT NULL DEFAULT 0,
    claimed_tasks TEXT NOT NULL DEFAULT '{}',
    streak_days INTEGER NOT NULL DEFAULT 0,
    last_checkin_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_users_balance ON users (balance DESC, referrals DESC);

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    network TEXT,
    wallet_or_txid TEXT NOT NULL,
    amount_m REAL NOT NULL,
    amount_trx REAL NOT NULL,
    amount_uzs INTEGER NOT NULL DEFAULT 0,
    invoice_payload TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(user_id)
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('promo', 'news')),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    season_tag TEXT NOT NULL DEFAULT 'Qishki mavsum',
    bonus_m REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS promo_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    announcement_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (announcement_id, user_id),
    FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
  );
`);

const txCols = db.prepare('PRAGMA table_info(transactions)').all() as Array<{ name: string }>;
const txColNames = new Set(txCols.map((c) => c.name));
if (!txColNames.has('amount_uzs')) {
  db.exec('ALTER TABLE transactions ADD COLUMN amount_uzs INTEGER NOT NULL DEFAULT 0;');
}
if (!txColNames.has('invoice_payload')) {
  db.exec('ALTER TABLE transactions ADD COLUMN invoice_payload TEXT;');
}
db.exec(
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_payload ON transactions (invoice_payload) WHERE invoice_payload IS NOT NULL;'
);

const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
const userColNames = new Set(userCols.map((c) => c.name));
if (!userColNames.has('streak_days')) {
  db.exec('ALTER TABLE users ADD COLUMN streak_days INTEGER NOT NULL DEFAULT 0;');
}
if (!userColNames.has('last_checkin_date')) {
  db.exec("ALTER TABLE users ADD COLUMN last_checkin_date TEXT NOT NULL DEFAULT '';");
}

function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

function setSetting(key: string, value: string): void {
  db.prepare(`
    INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

// One-time cleanup of initial seeded placeholder entries so only real joined users are counted
if (!getSetting('real_users_cleanup_v1')) {
  const legacySeedIds = [
    100482910, 100918234, 100572819, 100239481, 100847261,
    100394812, 100648291, 100738192, 100192837, 100481920, 100519283,
  ];
  const placeholders = legacySeedIds.map(() => '?').join(',');
  db.prepare(`
    DELETE FROM users
    WHERE user_id IN (${placeholders})
      AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.user_id = users.user_id)
  `).run(...legacySeedIds);
  setSetting('real_users_cleanup_v1', 'done');
}

// Initial winter-season announcement & news entries (can be edited/deleted by admin)
if (!getSetting('announcements_seeded_v1')) {
  const count = (db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number }).c;
  if (count === 0) {
    db.prepare(`
      INSERT INTO announcements (kind, title, summary, season_tag, bonus_m, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(
      'promo',
      'Qishki Mavsum Start Bonusi',
      "Dekabr oyi munosabati bilan har bir ro'yxatdan o'tgan haqiqiy mayner ushbu mavsumiy aksiyadan bir martalik bonus olishi mumkin.",
      'Qishki aksiya',
      0.00000100
    );
    db.prepare(`
      INSERT INTO announcements (kind, title, summary, season_tag, bonus_m, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(
      'news',
      'CLICK orqali tezkor balans to‘ldirish ulandi',
      "Endi Hamyon bo'limida UZS orqali to'g'ridan-to'g'ri CLICK tizimi yordamida hisobingizni to'ldirishingiz mumkin.",
      'Yangilik',
      0
    );
  }
  setSetting('announcements_seeded_v1', 'done');
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayKey(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

function round8(val: number): number {
  return Math.round(val * 1e8) / 1e8;
}

interface RawUserRow {
  user_id: number;
  username: string;
  first_name: string;
  balance: number;
  daily_mined: number;
  last_mine_date: string;
  referred_by: number | null;
  referrals: number;
  claimed_tasks: string;
  streak_days: number;
  last_checkin_date: string;
}

function parseClaimedTasks(raw: string): Record<string, boolean> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
  } catch {
    // ignore malformed JSON
  }
  return {};
}

function computeUserRank(userId: number, balance: number, referrals: number): { rank: number; total_miners: number } {
  const rankRow = db.prepare(`
    SELECT COUNT(*) + 1 as rank
    FROM users
    WHERE balance > ? OR (balance = ? AND referrals > ?) OR (balance = ? AND referrals = ? AND user_id < ?)
  `).get(balance, balance, referrals, balance, referrals, userId) as { rank: number };

  const totalRow = db.prepare('SELECT COUNT(*) as total FROM users').get() as { total: number };
  return { rank: rankRow.rank, total_miners: totalRow.total };
}

function computeStreakInfo(streakDays: number, lastCheckinDate: string) {
  const today = getTodayKey();
  const yesterday = getYesterdayKey();
  const checkedInToday = lastCheckinDate === today;
  const effectiveStreak = checkedInToday
    ? streakDays
    : lastCheckinDate === yesterday
      ? streakDays
      : 0;
  const canCheckin = !checkedInToday;
  const nextStreakDay = canCheckin ? (effectiveStreak % 7) + 1 : ((Math.max(1, effectiveStreak) - 1) % 7) + 1;
  const nextStreakReward = STREAK_REWARDS[nextStreakDay - 1];

  return {
    effectiveStreak,
    canCheckin,
    nextStreakDay,
    nextStreakReward,
  };
}

function formatUserState(row: RawUserRow): UserState {
  const today = getTodayKey();
  const dailyMined = row.last_mine_date === today ? round8(row.daily_mined) : 0;
  const { rank, total_miners } = computeUserRank(row.user_id, row.balance, row.referrals);
  const streak = computeStreakInfo(row.streak_days || 0, row.last_checkin_date || '');

  return {
    user_id: row.user_id,
    username: row.username,
    first_name: row.first_name,
    balance: round8(row.balance),
    daily_mined: dailyMined,
    last_mine_date: today,
    referrals: row.referrals,
    claimed_tasks: parseClaimedTasks(row.claimed_tasks),
    streak_days: streak.effectiveStreak,
    last_checkin_date: row.last_checkin_date || '',
    can_checkin: streak.canCheckin,
    next_streak_day: streak.nextStreakDay,
    next_streak_reward: streak.nextStreakReward,
    rank,
    total_miners,
  };
}

export function syncUser(params: {
  userId: number;
  username?: string;
  firstName?: string;
  referredBy?: number | null;
}): UserState {
  const today = getTodayKey();
  const cleanUsername = (params.username ?? '').slice(0, 64);
  const cleanFirstName = (params.firstName ?? 'Miner').trim().slice(0, 64) || 'Miner';

  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT * FROM users WHERE user_id = ?').get(params.userId) as RawUserRow | undefined;

    if (!existing) {
      let validRef: number | null = null;
      if (params.referredBy && params.referredBy !== params.userId) {
        const referrer = db.prepare('SELECT user_id FROM users WHERE user_id = ?').get(params.referredBy) as { user_id: number } | undefined;
        if (referrer) {
          validRef = referrer.user_id;
          db.prepare(`
            UPDATE users
            SET referrals = referrals + 1,
                balance = ROUND(balance + ?, 8),
                updated_at = datetime('now')
            WHERE user_id = ?
          `).run(REF_BONUS, validRef);
        }
      }

      db.prepare(`
        INSERT INTO users (user_id, username, first_name, balance, daily_mined, last_mine_date, referred_by, referrals, claimed_tasks)
        VALUES (?, ?, ?, 0, 0, ?, ?, 0, '{}')
      `).run(params.userId, cleanUsername, cleanFirstName, today, validRef);
    } else {
      const nextDaily = existing.last_mine_date === today ? existing.daily_mined : 0;
      db.prepare(`
        UPDATE users
        SET username = COALESCE(NULLIF(?, ''), username),
            first_name = COALESCE(NULLIF(?, ''), first_name),
            daily_mined = ?,
            last_mine_date = ?,
            updated_at = datetime('now')
        WHERE user_id = ?
      `).run(cleanUsername, cleanFirstName, nextDaily, today, params.userId);
    }

    return db.prepare('SELECT * FROM users WHERE user_id = ?').get(params.userId) as RawUserRow;
  });

  return formatUserState(tx());
}

export function recordTaps(userId: number, taps: number): { user: UserState; added: number; limitReached: boolean } {
  const today = getTodayKey();

  const tx = db.transaction(() => {
    let row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!row) {
      db.prepare(`
        INSERT INTO users (user_id, username, first_name, balance, daily_mined, last_mine_date, referrals, claimed_tasks)
        VALUES (?, '', 'Miner', 0, 0, ?, 0, '{}')
      `).run(userId, today);
      row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    }

    const currentDaily = row.last_mine_date === today ? row.daily_mined : 0;
    const remaining = Math.max(0, round8(DAILY_LIMIT - currentDaily));
    const requested = round8(taps * TAP_REWARD);
    const added = Math.min(remaining, requested);

    const nextBalance = round8(row.balance + added);
    const nextDaily = round8(currentDaily + added);

    db.prepare(`
      UPDATE users
      SET balance = ?,
          daily_mined = ?,
          last_mine_date = ?,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(nextBalance, nextDaily, today, userId);

    const updated = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    return {
      user: formatUserState(updated),
      added,
      limitReached: added < requested || nextDaily >= DAILY_LIMIT - 1e-12,
    };
  });

  return tx();
}

export function claimTask(userId: number, taskId: TaskId): { user: UserState; alreadyClaimed: boolean; reward: number } {
  const today = getTodayKey();
  const storageKey = taskId === 'daily' ? `daily_${today}` : taskId;
  const reward = TASK_REWARDS[taskId];

  const tx = db.transaction(() => {
    let row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!row) {
      db.prepare(`
        INSERT INTO users (user_id, username, first_name, balance, daily_mined, last_mine_date, referrals, claimed_tasks)
        VALUES (?, '', 'Miner', 0, 0, ?, 0, '{}')
      `).run(userId, today);
      row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    }

    const claimed = parseClaimedTasks(row.claimed_tasks);
    if (claimed[storageKey]) {
      return { user: formatUserState(row), alreadyClaimed: true, reward: 0 };
    }

    claimed[storageKey] = true;
    const nextBalance = round8(row.balance + reward);

    db.prepare(`
      UPDATE users
      SET balance = ?,
          claimed_tasks = ?,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(nextBalance, JSON.stringify(claimed), userId);

    const updated = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    return { user: formatUserState(updated), alreadyClaimed: false, reward };
  });

  return tx();
}

export function claimDailyStreak(userId: number): {
  user: UserState;
  alreadyClaimed: boolean;
  reward: number;
  streakDays: number;
} {
  const today = getTodayKey();
  const yesterday = getYesterdayKey();

  const tx = db.transaction(() => {
    let row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!row) {
      db.prepare(`
        INSERT INTO users (user_id, username, first_name, balance, daily_mined, last_mine_date, referrals, claimed_tasks, streak_days, last_checkin_date)
        VALUES (?, '', 'Miner', 0, 0, ?, 0, '{}', 0, '')
      `).run(userId, today);
      row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    }

    if (row.last_checkin_date === today) {
      return {
        user: formatUserState(row),
        alreadyClaimed: true,
        reward: 0,
        streakDays: row.streak_days || 1,
      };
    }

    const nextStreak = row.last_checkin_date === yesterday ? (row.streak_days || 0) + 1 : 1;
    const reward = STREAK_REWARDS[(nextStreak - 1) % 7];
    const nextBalance = round8(row.balance + reward);

    db.prepare(`
      UPDATE users
      SET balance = ?,
          streak_days = ?,
          last_checkin_date = ?,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(nextBalance, nextStreak, today, userId);

    const updated = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    return {
      user: formatUserState(updated),
      alreadyClaimed: false,
      reward,
      streakDays: nextStreak,
    };
  });

  return tx();
}

export function createWithdraw(
  userId: number,
  params: { network: string; wallet: string; amountM: number }
): { user: UserState; transaction: TransactionEntry } {
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!row) {
      throw new Error('User not found');
    }

    const amountM = round8(params.amountM);
    if (amountM < MIN_WITHDRAW) {
      throw new Error(`Minimum withdrawal is ${MIN_WITHDRAW.toFixed(8)} M`);
    }
    if (amountM > row.balance + 1e-12) {
      throw new Error('Insufficient balance');
    }

    const nextBalance = round8(row.balance - amountM);
    const amountTrx = round8(amountM * TRX_RATE);

    db.prepare(`
      UPDATE users
      SET balance = ?,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(nextBalance, userId);

    const info = db.prepare(`
      INSERT INTO transactions (user_id, type, network, wallet_or_txid, amount_m, amount_trx, amount_uzs, status)
      VALUES (?, 'withdraw', ?, ?, ?, ?, 0, 'pending')
    `).run(userId, params.network, params.wallet, amountM, amountTrx);

    const txRow = db.prepare('SELECT * FROM transactions WHERE id = ?').get(info.lastInsertRowid) as TransactionEntry;
    const updatedUser = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;

    return {
      user: formatUserState(updatedUser),
      transaction: txRow,
    };
  });

  return tx();
}

export function createDeposit(
  userId: number,
  params: { amountTrx: number; txid: string }
): { transaction: TransactionEntry } {
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT user_id FROM users WHERE user_id = ?').get(userId) as { user_id: number } | undefined;
    if (!row) {
      throw new Error('User not found');
    }

    const amountTrx = round8(params.amountTrx);
    const expectedM = round8(amountTrx / TRX_RATE);

    const info = db.prepare(`
      INSERT INTO transactions (user_id, type, network, wallet_or_txid, amount_m, amount_trx, amount_uzs, status)
      VALUES (?, 'deposit', 'TRX (TRC20)', ?, ?, ?, 0, 'pending')
    `).run(userId, params.txid, expectedM, amountTrx);

    const txRow = db.prepare('SELECT * FROM transactions WHERE id = ?').get(info.lastInsertRowid) as TransactionEntry;
    return { transaction: txRow };
  });

  return tx();
}

export function uzsToMCoin(amountUzs: number): number {
  return round8((amountUzs / 1000) * M_PER_1000_UZS);
}

export function createClickInvoice(
  userId: number,
  amountUzs: number
): { transaction: TransactionEntry; amountM: number; payload: string } {
  const cleanUzs = Math.round(amountUzs);
  if (cleanUzs < MIN_UZS_DEPOSIT || cleanUzs > MAX_UZS_DEPOSIT) {
    throw new Error(`Amount must be between ${MIN_UZS_DEPOSIT} and ${MAX_UZS_DEPOSIT} UZS`);
  }

  const tx = db.transaction(() => {
    const row = db.prepare('SELECT user_id FROM users WHERE user_id = ?').get(userId) as { user_id: number } | undefined;
    if (!row) {
      throw new Error('User not found');
    }

    const amountM = uzsToMCoin(cleanUzs);
    const amountTrx = round8(amountM * TRX_RATE);
    const payload = `click_${userId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

    const info = db.prepare(`
      INSERT INTO transactions (user_id, type, network, wallet_or_txid, amount_m, amount_trx, amount_uzs, invoice_payload, status)
      VALUES (?, 'click_deposit', 'CLICK (UZS)', ?, ?, ?, ?, ?, 'pending')
    `).run(userId, payload, amountM, amountTrx, cleanUzs, payload);

    const txRow = db.prepare('SELECT * FROM transactions WHERE id = ?').get(info.lastInsertRowid) as TransactionEntry;
    return { transaction: txRow, amountM, payload };
  });

  return tx();
}

export function getTransactionByPayload(payload: string): TransactionEntry | null {
  const row = db.prepare('SELECT * FROM transactions WHERE invoice_payload = ?').get(payload) as TransactionEntry | undefined;
  return row ?? null;
}

export function markClickInvoicePaid(
  payload: string,
  chargeId: string
): { user: UserState; transaction: TransactionEntry; newlyCredited: boolean } | null {
  const tx = db.transaction(() => {
    const txRow = db.prepare('SELECT * FROM transactions WHERE invoice_payload = ?').get(payload) as (TransactionEntry & { user_id: number }) | undefined;
    if (!txRow) return null;

    if (txRow.status === 'paid') {
      const userRow = db.prepare('SELECT * FROM users WHERE user_id = ?').get(txRow.user_id) as RawUserRow;
      return { user: formatUserState(userRow), transaction: txRow, newlyCredited: false };
    }

    db.prepare(`
      UPDATE transactions
      SET status = 'paid',
          wallet_or_txid = ?
      WHERE id = ? AND status = 'pending'
    `).run(chargeId.slice(0, 128), txRow.id);

    db.prepare(`
      UPDATE users
      SET balance = ROUND(balance + ?, 8),
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(txRow.amount_m, txRow.user_id);

    const updatedTx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txRow.id) as TransactionEntry;
    const updatedUser = db.prepare('SELECT * FROM users WHERE user_id = ?').get(txRow.user_id) as RawUserRow;
    return { user: formatUserState(updatedUser), transaction: updatedTx, newlyCredited: true };
  });

  return tx();
}

export function updateUserProfile(
  userId: number,
  params: { firstName: string; username?: string }
): UserState {
  const cleanFirstName = params.firstName.trim().slice(0, 64);
  if (!cleanFirstName) {
    throw new Error('First name is required');
  }
  const cleanUsername = (params.username ?? '').trim().replace(/^@/, '').slice(0, 64);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE users
      SET first_name = ?,
          username = ?,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(cleanFirstName, cleanUsername, userId);

    const row = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!row) throw new Error('User not found');
    return formatUserState(row);
  });

  return tx();
}

export function getLeaderboard(currentUserId?: number): {
  topUsers: LeaderboardEntry[];
  totalMiners: number;
  joinedToday: number;
  totalReferrals: number;
  totalSupplyMined: number;
  currentUser: { rank: number; user_id: number; username: string; first_name: string; balance: number; referrals: number } | null;
} {
  const rows = db.prepare(`
    SELECT user_id, username, first_name, balance, referrals
    FROM users
    ORDER BY balance DESC, referrals DESC, user_id ASC
    LIMIT 10
  `).all() as Array<{
    user_id: number;
    username: string;
    first_name: string;
    balance: number;
    referrals: number;
  }>;

  const stats = db.prepare(`
    SELECT
      COUNT(*) as total_miners,
      COALESCE(SUM(balance), 0) as total_supply,
      COALESCE(SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END), 0) as joined_today,
      COALESCE(SUM(CASE WHEN referred_by IS NOT NULL THEN 1 ELSE 0 END), 0) as total_referrals
    FROM users
  `).get() as {
    total_miners: number;
    total_supply: number;
    joined_today: number;
    total_referrals: number;
  };

  const topUsers: LeaderboardEntry[] = rows.map((r, idx) => ({
    rank: idx + 1,
    user_id: r.user_id,
    username: r.username,
    first_name: r.first_name,
    balance: round8(r.balance),
    balance_trx: round8(r.balance * TRX_RATE),
    referrals: r.referrals,
  }));

  let currentUser: { rank: number; user_id: number; username: string; first_name: string; balance: number; referrals: number } | null = null;
  if (currentUserId && Number.isInteger(currentUserId) && currentUserId > 0) {
    const me = db.prepare('SELECT user_id, username, first_name, balance, referrals FROM users WHERE user_id = ?').get(currentUserId) as {
      user_id: number;
      username: string;
      first_name: string;
      balance: number;
      referrals: number;
    } | undefined;

    if (me) {
      const { rank } = computeUserRank(me.user_id, me.balance, me.referrals);
      currentUser = {
        rank,
        user_id: me.user_id,
        username: me.username,
        first_name: me.first_name,
        balance: round8(me.balance),
        referrals: me.referrals,
      };
    }
  }

  return {
    topUsers,
    totalMiners: stats.total_miners,
    joinedToday: stats.joined_today,
    totalReferrals: stats.total_referrals,
    totalSupplyMined: round8(stats.total_supply),
    currentUser,
  };
}

export function getUserTransactions(userId: number): TransactionEntry[] {
  return db.prepare(`
    SELECT id, user_id, type, network, wallet_or_txid, amount_m, amount_trx, amount_uzs, invoice_payload, status, created_at
    FROM transactions
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 15
  `).all(userId) as TransactionEntry[];
}

export function listAnnouncements(userId?: number, includeInactive = false): AnnouncementEntry[] {
  const rows = db.prepare(`
    SELECT
      a.id,
      a.kind,
      a.title,
      a.summary,
      a.season_tag,
      a.bonus_m,
      a.is_active,
      a.created_at,
      (SELECT COUNT(*) FROM promo_claims pc WHERE pc.announcement_id = a.id) as claim_count,
      CASE
        WHEN ? IS NOT NULL AND EXISTS (
          SELECT 1 FROM promo_claims pc2 WHERE pc2.announcement_id = a.id AND pc2.user_id = ?
        ) THEN 1
        ELSE 0
      END as claimed
    FROM announcements a
    WHERE (? = 1 OR a.is_active = 1)
    ORDER BY a.is_active DESC, a.id DESC
  `).all(userId ?? null, userId ?? null, includeInactive ? 1 : 0) as Array<{
    id: number;
    kind: AnnouncementKind;
    title: string;
    summary: string;
    season_tag: string;
    bonus_m: number;
    is_active: number;
    created_at: string;
    claim_count: number;
    claimed: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    summary: r.summary,
    season_tag: r.season_tag,
    bonus_m: round8(r.bonus_m),
    is_active: r.is_active === 1,
    claimed: r.claimed === 1,
    claim_count: r.claim_count,
    created_at: r.created_at,
  }));
}

export function createAnnouncement(params: {
  kind: AnnouncementKind;
  title: string;
  summary: string;
  seasonTag: string;
  bonusM: number;
}): AnnouncementEntry {
  const title = params.title.trim().slice(0, 120);
  const summary = params.summary.trim().slice(0, 600);
  const seasonTag = params.seasonTag.trim().slice(0, 48) || 'Qishki mavsum';
  const bonusM = params.kind === 'promo' ? Math.max(0, Math.min(1, round8(params.bonusM))) : 0;

  if (!title || !summary) {
    throw new Error('Title and summary are required');
  }

  const info = db.prepare(`
    INSERT INTO announcements (kind, title, summary, season_tag, bonus_m, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `).run(params.kind, title, summary, seasonTag, bonusM);

  const row = db.prepare(`
    SELECT id, kind, title, summary, season_tag, bonus_m, is_active, created_at
    FROM announcements WHERE id = ?
  `).get(info.lastInsertRowid) as {
    id: number;
    kind: AnnouncementKind;
    title: string;
    summary: string;
    season_tag: string;
    bonus_m: number;
    is_active: number;
    created_at: string;
  };

  return {
    ...row,
    bonus_m: round8(row.bonus_m),
    is_active: row.is_active === 1,
    claimed: false,
    claim_count: 0,
  };
}

export function toggleAnnouncementActive(id: number): AnnouncementEntry | null {
  const row = db.prepare('SELECT is_active FROM announcements WHERE id = ?').get(id) as { is_active: number } | undefined;
  if (!row) return null;
  const nextActive = row.is_active === 1 ? 0 : 1;
  db.prepare('UPDATE announcements SET is_active = ? WHERE id = ?').run(nextActive, id);

  const updated = db.prepare(`
    SELECT a.id, a.kind, a.title, a.summary, a.season_tag, a.bonus_m, a.is_active, a.created_at,
      (SELECT COUNT(*) FROM promo_claims pc WHERE pc.announcement_id = a.id) as claim_count
    FROM announcements a WHERE a.id = ?
  `).get(id) as {
    id: number;
    kind: AnnouncementKind;
    title: string;
    summary: string;
    season_tag: string;
    bonus_m: number;
    is_active: number;
    created_at: string;
    claim_count: number;
  };

  return {
    ...updated,
    bonus_m: round8(updated.bonus_m),
    is_active: updated.is_active === 1,
    claimed: false,
  };
}

export function deleteAnnouncement(id: number): boolean {
  const info = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  return info.changes > 0;
}

export function claimAnnouncementPromo(
  userId: number,
  announcementId: number
): { user: UserState; bonus: number; alreadyClaimed: boolean } {
  const tx = db.transaction(() => {
    const ann = db.prepare('SELECT * FROM announcements WHERE id = ?').get(announcementId) as {
      id: number;
      kind: AnnouncementKind;
      bonus_m: number;
      is_active: number;
    } | undefined;

    if (!ann || ann.is_active !== 1 || ann.kind !== 'promo' || ann.bonus_m <= 0) {
      throw new Error('Ushbu aksiya faol emas yoki bonus mavjud emas.');
    }

    const userRow = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow | undefined;
    if (!userRow) {
      throw new Error('User not found');
    }

    const existingClaim = db.prepare(`
      SELECT id FROM promo_claims WHERE announcement_id = ? AND user_id = ?
    `).get(announcementId, userId) as { id: number } | undefined;

    if (existingClaim) {
      return { user: formatUserState(userRow), bonus: 0, alreadyClaimed: true };
    }

    db.prepare(`
      INSERT INTO promo_claims (announcement_id, user_id) VALUES (?, ?)
    `).run(announcementId, userId);

    const nextBalance = round8(userRow.balance + ann.bonus_m);
    db.prepare(`
      UPDATE users SET balance = ?, updated_at = datetime('now') WHERE user_id = ?
    `).run(nextBalance, userId);

    const updatedUser = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as RawUserRow;
    return { user: formatUserState(updatedUser), bonus: round8(ann.bonus_m), alreadyClaimed: false };
  });

  return tx();
}

function hashPasscode(passcode: string, salt?: string): string {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 32).toString('hex');
  return `${actualSalt}:${derived}`;
}

function verifyHash(passcode: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const candidate = crypto.scryptSync(passcode, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function isStoredAdminPasscodeSet(): boolean {
  return Boolean(getSetting('admin_passcode_hash'));
}

export function claimInitialAdminPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error("Admin paroli kamida 4 ta belgidan iborat bo'lishi kerak.");
  }
  const tx = db.transaction(() => {
    if (getSetting('admin_passcode_hash')) {
      return false;
    }
    setSetting('admin_passcode_hash', hashPasscode(clean));
    return true;
  });
  return tx();
}

export function verifyStoredAdminPasscode(passcode: string): boolean {
  const stored = getSetting('admin_passcode_hash');
  if (!stored) return false;
  return verifyHash(passcode.trim(), stored);
}
