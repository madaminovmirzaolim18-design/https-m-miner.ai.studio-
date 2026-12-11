import { ClipboardList, Gem, Newspaper, Pickaxe, Snowflake, Trophy, Users, Wallet } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DesktopOverviewRail } from './components/DesktopOverviewRail';
import { FriendsTab } from './components/FriendsTab';
import { LeaderboardTab } from './components/LeaderboardTab';
import { MineTab } from './components/MineTab';
import { NewsTab } from './components/NewsTab';
import { SnowOverlay } from './components/SnowOverlay';
import { TasksTab } from './components/TasksTab';
import { WalletTab } from './components/WalletTab';
import type { AnnouncementEntry, TabId, TaskId, TransactionEntry, UserState } from './types/miner';

const TAP_REWARD = 0.00000001;
const DAILY_LIMIT = 0.00000200;
const REF_BONUS = 0.00000500;
const TRX_RATE = 0.08;
const MIN_WITHDRAW = 0.00001000;

interface TelegramWebApp {
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  ready?: () => void;
  expand?: () => void;
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      username?: string;
      first_name?: string;
    };
  };
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
  };
  openInvoice?: (url: string, callback?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void) => void;
  openTelegramLink?: (url: string) => void;
  sendData?: (data: string) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

function getClientIdentity(): {
  userId: number;
  username: string;
  firstName: string;
  initData: string;
  referredBy: number | null;
} {
  const tg = window.Telegram?.WebApp;
  const tgUser = tg?.initDataUnsafe?.user;
  const startParam = tg?.initDataUnsafe?.start_param || new URLSearchParams(window.location.search).get('start') || '';
  let referredBy: number | null = null;
  if (startParam.startsWith('ref_')) {
    const parsedRef = Number(startParam.replace('ref_', ''));
    if (Number.isInteger(parsedRef) && parsedRef > 0) {
      referredBy = parsedRef;
    }
  }

  if (tgUser && Number.isInteger(tgUser.id) && tgUser.id > 0) {
    return {
      userId: tgUser.id,
      username: tgUser.username || '',
      firstName: tgUser.first_name || 'Miner',
      initData: tg?.initData || '',
      referredBy,
    };
  }

  const savedId = Number(localStorage.getItem('m_miner_user_id'));
  if (Number.isInteger(savedId) && savedId > 0) {
    return {
      userId: savedId,
      username: '',
      firstName: `Miner #${String(savedId).slice(-4)}`,
      initData: '',
      referredBy,
    };
  }

  const generatedId = 200_000_000 + Math.floor(Math.random() * 700_000_000);
  localStorage.setItem('m_miner_user_id', String(generatedId));
  return {
    userId: generatedId,
    username: '',
    firstName: `Miner #${String(generatedId).slice(-4)}`,
    initData: '',
    referredBy,
  };
}

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Pickaxe }> = [
  { id: 'mine', label: 'Mine', icon: Pickaxe },
  { id: 'news', label: 'Aksiya', icon: Newspaper },
  { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'leaderboard', label: 'Top 10', icon: Trophy },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
];

export default function App() {
  const [identity] = useState(() => getClientIdentity());
  const [activeTab, setActiveTab] = useState<TabId>('mine');
  const [user, setUser] = useState<UserState>({
    user_id: identity.userId,
    username: identity.username,
    first_name: identity.firstName,
    balance: 0,
    daily_mined: 0,
    last_mine_date: new Date().toISOString().slice(0, 10),
    referrals: 0,
    claimed_tasks: {},
    streak_days: 0,
    last_checkin_date: '',
    can_checkin: true,
    next_streak_day: 1,
    next_streak_reward: 0.00000025,
    rank: 0,
    total_miners: 0,
  });
  const [transactions, setTransactions] = useState<TransactionEntry[]>([]);
  const [featuredAnnouncement, setFeaturedAnnouncement] = useState<AnnouncementEntry | null>(null);
  const [syncing, setSyncing] = useState(true);

  const pendingTapsRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);

  const syncUserState = useCallback(async () => {
    try {
      const [syncRes, annRes] = await Promise.all([
        fetch('/api/user/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: identity.userId,
            username: identity.username,
            firstName: identity.firstName,
            initData: identity.initData,
            referredBy: identity.referredBy,
          }),
        }),
        fetch(`/api/announcements?userId=${encodeURIComponent(String(identity.userId))}`),
      ]);
      if (syncRes.ok) {
        const data = (await syncRes.json()) as { user: UserState; transactions: TransactionEntry[] };
        setUser(data.user);
        setTransactions(data.transactions || []);
      }
      if (annRes.ok) {
        const annJson = (await annRes.json()) as { announcements: AnnouncementEntry[] };
        const firstActive = annJson.announcements?.find((a) => a.is_active) ?? null;
        setFeaturedAnnouncement(firstActive);
      }
    } catch {
      // Keep UI interactive even if network blips
    } finally {
      setSyncing(false);
    }
  }, [identity]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
    }
    void syncUserState();
  }, [syncUserState]);

  const flushTaps = useCallback(async () => {
    const tapsToSend = pendingTapsRef.current;
    if (tapsToSend <= 0) return;

    const batch = Math.min(25, tapsToSend);
    pendingTapsRef.current -= batch;

    try {
      const res = await fetch('/api/mine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          taps: batch,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user: UserState };
        if (pendingTapsRef.current === 0) {
          setUser(data.user);
        }
      }
    } catch {
      // ignore transient error
    }

    if (pendingTapsRef.current > 0) {
      flushTimerRef.current = window.setTimeout(() => {
        void flushTaps();
      }, 150);
    }
  }, [identity]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  const handleTap = useCallback((): boolean => {
    let allowed = false;
    setUser((prev) => {
      if (prev.daily_mined + TAP_REWARD > DAILY_LIMIT + 1e-12) {
        return prev;
      }
      allowed = true;
      return {
        ...prev,
        balance: Math.round((prev.balance + TAP_REWARD) * 1e8) / 1e8,
        daily_mined: Math.round((prev.daily_mined + TAP_REWARD) * 1e8) / 1e8,
      };
    });

    if (!allowed) return false;

    const tg = window.Telegram?.WebApp;
    if (tg?.isVersionAtLeast?.('6.1')) {
      tg.HapticFeedback?.impactOccurred?.('light');
    }
    pendingTapsRef.current += 1;

    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      void flushTaps();
    }, 240);

    return true;
  }, [flushTaps]);

  const handleClaimTask = useCallback(
    async (taskId: TaskId): Promise<{ alreadyClaimed: boolean; reward: number }> => {
      const res = await fetch('/api/task/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          taskId,
        }),
      });
      if (!res.ok) {
        throw new Error('Failed to claim task');
      }
      const data = (await res.json()) as {
        user: UserState;
        alreadyClaimed: boolean;
        reward: number;
      };
      setUser(data.user);
      return { alreadyClaimed: data.alreadyClaimed, reward: data.reward };
    },
    [identity]
  );

  const handleClaimStreak = useCallback(async (): Promise<{
    alreadyClaimed: boolean;
    reward: number;
    streakDays: number;
  }> => {
    const res = await fetch('/api/streak/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: identity.userId,
        username: identity.username,
        firstName: identity.firstName,
        initData: identity.initData,
      }),
    });
    if (!res.ok) {
      throw new Error('Failed to claim daily streak');
    }
    const data = (await res.json()) as {
      user: UserState;
      alreadyClaimed: boolean;
      reward: number;
      streakDays: number;
    };
    setUser(data.user);
    return {
      alreadyClaimed: data.alreadyClaimed,
      reward: data.reward,
      streakDays: data.streakDays,
    };
  }, [identity]);

  const handleWithdraw = useCallback(
    async (params: { network: string; wallet: string; amountM: number }) => {
      const res = await fetch('/api/wallet/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          ...params,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        user?: UserState;
        transaction?: TransactionEntry;
      };
      if (!res.ok || !json.user) {
        throw new Error(json.error || 'Yechish amalga oshmadi');
      }
      setUser(json.user);
      if (json.transaction) {
        setTransactions((prev) => [json.transaction!, ...prev]);
      }

      if (window.Telegram?.WebApp?.sendData) {
        try {
          window.Telegram.WebApp.sendData(
            JSON.stringify({
              action: 'withdraw',
              network: params.network,
              wallet: params.wallet,
              amount_m: params.amountM.toFixed(8),
              amount_trx: (params.amountM * TRX_RATE).toFixed(8),
            })
          );
        } catch {
          // sendData is only available when launched via keyboard button
        }
      }
    },
    [identity]
  );

  const handleDeposit = useCallback(
    async (params: { amountTrx: number; txid: string }) => {
      const res = await fetch('/api/wallet/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          ...params,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        transaction?: TransactionEntry;
      };
      if (!res.ok) {
        throw new Error(json.error || "Depozit so'rovi yuborilmadi");
      }
      if (json.transaction) {
        setTransactions((prev) => [json.transaction!, ...prev]);
      }
    },
    [identity]
  );

  const handleCreateClickInvoice = useCallback(
    async (amountUzs: number) => {
      const res = await fetch('/api/payment/click/create-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          username: identity.username,
          firstName: identity.firstName,
          initData: identity.initData,
          amountUzs,
        }),
      });

      const json = (await res.json()) as {
        error?: string;
        missingBotToken?: boolean;
        missingProviderToken?: boolean;
        invoiceUrl?: string;
        payload?: string;
        amountUzs?: number;
        amountM?: number;
        transaction?: TransactionEntry;
      };

      if (!res.ok) {
        if (json.error === 'MISSING_SECRETS') {
          const missing: string[] = [];
          if (json.missingBotToken) missing.push('BOT_TOKEN');
          if (json.missingProviderToken) missing.push('TELEGRAM_PAYMENT_PROVIDER_TOKEN');
          throw new Error(`MISSING_SECRETS:${missing.join(',')}`);
        }
        throw new Error(json.error || 'CLICK invoice yaratishda xatolik');
      }

      if (json.transaction) {
        setTransactions((prev) => [json.transaction!, ...prev]);
      }

      return {
        invoiceUrl: json.invoiceUrl!,
        payload: json.payload!,
        amountUzs: json.amountUzs!,
        amountM: json.amountM!,
      };
    },
    [identity]
  );

  const handleCheckClickStatus = useCallback(
    async (payload: string) => {
      const res = await fetch('/api/payment/click/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          payload,
        }),
      });
      if (!res.ok) {
        throw new Error('Status check failed');
      }
      const json = (await res.json()) as {
        transaction: TransactionEntry;
        user: UserState;
        transactions: TransactionEntry[];
      };
      setUser(json.user);
      setTransactions(json.transactions);
      return { status: json.transaction.status };
    },
    [identity]
  );

  const handleUpdateProfile = useCallback(
    async (firstName: string, username: string) => {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          initData: identity.initData,
          firstName,
          username,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || 'Profil saqlanmadi');
      }
      const data = (await res.json()) as { user: UserState };
      setUser(data.user);
    },
    [identity]
  );

  const handleTabChange = (nextTab: TabId) => {
    setActiveTab(nextTab);
    if (nextTab === 'mine') {
      void fetch(`/api/announcements?userId=${encodeURIComponent(String(identity.userId))}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((annJson: { announcements?: AnnouncementEntry[] } | null) => {
          const firstActive = annJson?.announcements?.find((a) => a.is_active) ?? null;
          setFeaturedAnnouncement(firstActive);
        })
        .catch(() => {});
    }
  };

  const showDesktopRail = activeTab !== 'leaderboard';

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-dvh bg-[radial-gradient(circle_at_50%_14%,#122848_0%,#060e1e_62%,#030711_100%)] text-slate-50 flex flex-col">
        <SnowOverlay />

      {/* Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-30 h-14 bg-slate-950/85 backdrop-blur-md border-b border-sky-200/15">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleTabChange('mine')}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-200 to-amber-600 text-slate-950 text-xs font-black flex items-center justify-center">
              M
            </span>
            <span>M-Miner</span>
          </button>

          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-sky-200 border-sky-400'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => handleTabChange('leaderboard')}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900/90 border border-sky-200/20 hover:border-sky-300/40 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors"
          >
            <Snowflake className="w-3.5 h-3.5 text-sky-300" />
            <span className="font-mono tabular-nums">
              {user.rank > 0 ? `#${user.rank} · ${user.total_miners}` : 'Top 10'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-3.5 pb-24 lg:py-6">
        <div
          className={
            showDesktopRail
              ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6 lg:items-start'
              : 'w-full max-w-3xl mx-auto flex flex-col gap-4'
          }
        >
          <div className="min-w-0 flex flex-col gap-4">
            {/* Compact Balance Overview Strip */}
            <div className="w-full max-w-lg mx-auto rounded-2xl bg-slate-900/65 border border-sky-200/15 px-4 py-3 text-center backdrop-blur-sm">
              <p className="text-[11px] font-medium text-sky-200/75">My Balance</p>
              <div className="flex items-center justify-center gap-2 mt-0.5">
                <Gem className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300 shrink-0" />
                <span className="font-mono tabular-nums text-[28px] sm:text-4xl font-bold tracking-tight text-white leading-tight">
                  {syncing ? '0.00000000' : user.balance.toFixed(8)}
                </span>
              </div>
              <div className="flex items-center justify-center gap-2 text-xs text-slate-400 mt-1 font-mono tabular-nums">
                <span className="text-sky-300 font-semibold">
                  ≈ {(user.balance * TRX_RATE).toFixed(8)} TRX
                </span>
                {user.total_miners > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      O‘rningiz #{user.rank} / {user.total_miners}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Active View */}
            <div className="flex-1 flex flex-col justify-start">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  {activeTab === 'mine' && (
                    <MineTab
                      balance={user.balance}
                      dailyMined={user.daily_mined}
                      dailyLimit={DAILY_LIMIT}
                      tapReward={TAP_REWARD}
                      trxRate={TRX_RATE}
                      streakDays={user.streak_days}
                      canCheckin={user.can_checkin}
                      nextStreakDay={user.next_streak_day}
                      nextStreakReward={user.next_streak_reward}
                      featuredAnnouncement={featuredAnnouncement}
                      onOpenNews={() => handleTabChange('news')}
                      onClaimStreak={handleClaimStreak}
                      onTap={handleTap}
                    />
                  )}

                  {activeTab === 'news' && (
                    <NewsTab
                      userId={user.user_id}
                      initData={identity.initData}
                      onPromoClaimed={(newBalance) =>
                        setUser((prev) => ({ ...prev, balance: newBalance }))
                      }
                    />
                  )}

                  {activeTab === 'tasks' && (
                    <TasksTab claimedTasks={user.claimed_tasks} onClaimTask={handleClaimTask} />
                  )}

                  {activeTab === 'friends' && (
                    <FriendsTab userId={user.user_id} referrals={user.referrals} refBonus={REF_BONUS} />
                  )}

                  {activeTab === 'leaderboard' && (
                    <LeaderboardTab currentUserId={user.user_id} currentBalance={user.balance} />
                  )}

                  {activeTab === 'wallet' && (
                    <WalletTab
                      balance={user.balance}
                      trxRate={TRX_RATE}
                      minWithdraw={MIN_WITHDRAW}
                      transactions={transactions}
                      onWithdraw={handleWithdraw}
                      onDeposit={handleDeposit}
                      onCreateClickInvoice={handleCreateClickInvoice}
                      onCheckClickStatus={handleCheckClickStatus}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {showDesktopRail && (
            <DesktopOverviewRail
              user={user}
              trxRate={TRX_RATE}
              dailyLimit={DAILY_LIMIT}
              onOpenLeaderboard={() => handleTabChange('leaderboard')}
              onUpdateProfile={handleUpdateProfile}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-slate-950/95 backdrop-blur-md border-t border-sky-200/20 px-1 grid grid-cols-6 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabChange(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-0.5 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-sky-300 bg-sky-500/15'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] ${active ? 'text-sky-300' : ''}`} />
              <span className="text-[10px] font-semibold tracking-tight leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
      </div>
    </MotionConfig>
  );
}
