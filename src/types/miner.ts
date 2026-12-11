export type TabId = 'mine' | 'news' | 'tasks' | 'friends' | 'leaderboard' | 'wallet';
export type TaskId = 'tg_channel' | 'tg_chat' | 'daily';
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

export interface LeaderboardResponse {
  topUsers: LeaderboardEntry[];
  totalMiners: number;
  joinedToday: number;
  totalReferrals: number;
  totalSupplyMined: number;
  currentUser: {
    rank: number;
    user_id: number;
    username: string;
    first_name: string;
    balance: number;
    referrals: number;
  } | null;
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

export interface PaymentConfig {
  botUsername: string;
  communityUrl?: string;
  clickConfigured: boolean;
  hasBotToken: boolean;
  hasProviderToken: boolean;
  currency: 'UZS';
  minUzs: number;
  maxUzs: number;
  uzsPerM: number;
  mPer1000Uzs: number;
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

export interface AdminAuthStatus {
  passcodeConfigured: boolean;
  envPasscodeActive: boolean;
  isTelegramAdmin: boolean;
}
