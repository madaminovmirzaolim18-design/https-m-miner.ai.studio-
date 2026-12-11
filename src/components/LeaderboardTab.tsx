import { Award, Crown, Medal, RefreshCw, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { LeaderboardResponse } from '../types/miner';

interface LeaderboardTabProps {
  currentUserId: number;
  currentBalance: number;
}

export function LeaderboardTab({ currentUserId, currentBalance }: LeaderboardTabProps) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const res = await fetch(`/api/leaderboard?userId=${encodeURIComponent(String(currentUserId))}`);
      if (!res.ok) {
        throw new Error('Failed to load leaderboard');
      }
      const json = (await res.json()) as LeaderboardResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch leaderboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void fetchLeaderboard(false);
  }, [fetchLeaderboard, currentBalance]);

  const topUsers = data?.topUsers ?? [];
  const tenthBalance = topUsers.length >= 10 ? topUsers[9].balance : 0;
  const userInTop10 = topUsers.some((u) => u.user_id === currentUserId);
  const gapToTop10 = !userInTop10 && tenthBalance > currentBalance
    ? Math.max(0, tenthBalance - currentBalance)
    : 0;

  return (
    <section className="w-full max-w-3xl mx-auto flex flex-col gap-5 pb-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-50 tracking-tight">
            Top 10 Leaderboard
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
            <span className="font-mono tabular-nums text-sky-300 font-semibold">
              {data ? `${data.totalMiners} ta real foydalanuvchi` : 'Yuklanmoqda'}
            </span>
            {data && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Bugun qo‘shilgan: {data.joinedToday}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Takliflar: {data.totalReferrals}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchLeaderboard(true)}
          disabled={refreshing}
          aria-label="Refresh leaderboard"
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/90 border border-sky-200/20 text-slate-200 hover:border-sky-300/40 hover:text-white active:scale-[0.98] transition-all flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 text-sky-300 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 rounded-2xl bg-slate-900/70 border border-slate-800/80 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-slate-900/85 border border-rose-500/30 p-6 text-center">
          <p className="text-sm text-rose-300 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => void fetchLeaderboard(true)}
            className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors"
          >
            Qayta urinish
          </button>
        </div>
      ) : topUsers.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-8 text-center">
          <Users className="w-8 h-8 text-slate-500 mx-auto mb-2" />
          <p className="text-sm text-slate-300 font-medium">Hozircha ro‘yxatdan o‘tgan foydalanuvchilar yo‘q</p>
          <p className="text-xs text-slate-500 mt-1">Ilovaga kirgan birinchi real foydalanuvchi shu yerda ko‘rinadi.</p>
        </div>
      ) : (
        <>
          {topUsers.length >= 3 && (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end pt-1">
              {[topUsers[1], topUsers[0], topUsers[2]].map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const isMe = entry.user_id === currentUserId;
                return (
                  <div
                    key={entry.user_id}
                    className={`rounded-2xl border p-3 sm:p-4 flex flex-col items-center text-center transition-colors ${
                      isFirst
                        ? 'bg-amber-500/10 border-amber-400/40 pb-5'
                        : isSecond
                          ? 'bg-slate-900/90 border-slate-400/30'
                          : 'bg-slate-900/90 border-amber-700/35'
                    } ${isMe ? 'ring-1 ring-sky-400/60' : ''}`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${
                        isFirst
                          ? 'bg-amber-400/20 text-amber-300'
                          : isSecond
                            ? 'bg-slate-300/15 text-slate-200'
                            : 'bg-amber-700/20 text-amber-400'
                      }`}
                    >
                      {isFirst ? (
                        <Crown className="w-5 h-5" />
                      ) : isSecond ? (
                        <Medal className="w-5 h-5" />
                      ) : (
                        <Award className="w-5 h-5" />
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400 font-mono tabular-nums">
                      #{entry.rank}
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-slate-100 truncate w-full mt-0.5">
                      {entry.first_name || 'Miner'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate w-full">
                      {entry.username ? `@${entry.username}` : `ID ${entry.user_id}`}
                    </p>
                    <p
                      className={`mt-2 text-xs sm:text-sm font-bold font-mono tabular-nums ${
                        isFirst ? 'text-amber-300' : 'text-sky-300'
                      }`}
                    >
                      {entry.balance.toFixed(8)}
                    </p>
                    <span className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      {entry.referrals} do‘st
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-2xl bg-slate-900/85 border border-sky-200/15 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between text-xs font-medium text-slate-400">
              <span>O‘rin va foydalanuvchi</span>
              <span>Balans (M-Coin)</span>
            </div>

            <div className="divide-y divide-slate-800/70">
              {topUsers.map((entry) => {
                const isMe = entry.user_id === currentUserId;
                const rankTone =
                  entry.rank === 1
                    ? 'text-amber-300 bg-amber-400/15 border-amber-400/30'
                    : entry.rank === 2
                      ? 'text-slate-200 bg-slate-300/10 border-slate-300/25'
                      : entry.rank === 3
                        ? 'text-amber-400 bg-amber-700/20 border-amber-600/30'
                        : 'text-slate-400 bg-slate-800/80 border-slate-700/60';

                return (
                  <div
                    key={entry.user_id}
                    className={`px-4 min-h-[60px] py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isMe ? 'bg-sky-500/10' : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center text-xs font-bold font-mono tabular-nums shrink-0 ${rankTone}`}
                      >
                        {entry.rank}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {entry.first_name || 'Miner'}
                          </span>
                          {isMe && (
                            <span className="text-[11px] font-semibold text-sky-300 shrink-0">
                              (Siz)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
                          <span className="truncate">
                            {entry.username ? `@${entry.username}` : `ID ${entry.user_id}`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {entry.referrals} ta do‘st
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-amber-300">
                        {entry.balance.toFixed(8)} M
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-sky-400/90">
                        ≈ {entry.balance_trx.toFixed(8)} TRX
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {data?.currentUser && !userInTop10 && (
            <div className="rounded-2xl bg-sky-500/10 border border-sky-400/30 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center text-xs font-bold font-mono tabular-nums text-sky-300 shrink-0">
                  #{data.currentUser.rank}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    Sizning joriy o‘rningiz
                  </p>
                  <p className="text-xs text-slate-300 truncate">
                    Top 10 ga kirish uchun yana{' '}
                    <span className="font-mono tabular-nums text-amber-300 font-semibold">
                      {gapToTop10.toFixed(8)} M
                    </span>{' '}
                    kerak
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-bold font-mono tabular-nums text-slate-50">
                  {data.currentUser.balance.toFixed(8)} M
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
