import { Check, Crown, Flame, Pencil, Trophy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LeaderboardEntry, LeaderboardResponse, UserState } from '../types/miner';

interface DesktopOverviewRailProps {
  user: UserState;
  trxRate: number;
  dailyLimit: number;
  onOpenLeaderboard: () => void;
  onUpdateProfile: (firstName: string, username: string) => Promise<void>;
}

export function DesktopOverviewRail({
  user,
  trxRate,
  dailyLimit,
  onOpenLeaderboard,
  onUpdateProfile,
}: DesktopOverviewRailProps) {
  const [topThree, setTopThree] = useState<LeaderboardEntry[]>([]);
  const [totalMiners, setTotalMiners] = useState(user.total_miners);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(user.first_name);
  const [usernameInput, setUsernameInput] = useState(user.username);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setNameInput(user.first_name);
    setUsernameInput(user.username);
  }, [user.first_name, user.username]);

  useEffect(() => {
    fetch(`/api/leaderboard?userId=${encodeURIComponent(String(user.user_id))}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LeaderboardResponse | null) => {
        if (data) {
          setTopThree(data.topUsers.slice(0, 3));
          setTotalMiners(data.totalMiners);
        }
      })
      .catch(() => {});
  }, [user.user_id, user.balance]);

  const dailyPct = Math.min(100, Math.round((user.daily_mined / dailyLimit) * 100));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setSaving(true);
    setSaveError('');
    try {
      await onUpdateProfile(nameInput.trim(), usernameInput.trim());
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Saqlashda xatolik');
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="hidden lg:flex flex-col gap-4 sticky top-20">
      {/* Miner Profile Card */}
      <div className="rounded-2xl bg-slate-900/85 border border-sky-200/15 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/25 to-amber-500/20 border border-sky-200/20 flex items-center justify-center font-display text-sm font-bold text-sky-200 shrink-0">
              {(user.first_name || 'M').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-100 truncate">{user.first_name}</p>
              <p className="text-xs text-slate-400 truncate font-mono">
                {user.username ? `@${user.username}` : `ID ${user.user_id}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSaveError('');
              setEditing((prev) => !prev);
            }}
            aria-label="Profilni tahrirlash"
            className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-950/70 border border-slate-800 hover:border-sky-300/30 text-slate-400 hover:text-slate-100 flex items-center justify-center transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>

        {editing && (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-2 pt-1">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Ismingiz"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-950 border border-sky-200/20 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
            />
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Username (ixtiyoriy)"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-950 border border-sky-200/20 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
            />
            {saveError && (
              <p className="text-[11px] text-rose-300">{saveError}</p>
            )}
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</span>
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80 text-xs">
          <div>
            <p className="text-slate-400">Kunlik limit</p>
            <p className="font-mono tabular-nums font-semibold text-sky-300 mt-0.5">{dailyPct}% to‘ldi</p>
          </div>
          <div>
            <p className="text-slate-400">Seriya</p>
            <p className="font-mono tabular-nums font-semibold text-amber-300 mt-0.5 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              <span>{user.streak_days} kun</span>
            </p>
          </div>
        </div>
      </div>

      {/* Live Top 3 Leaderboard Snapshot */}
      <div className="rounded-2xl bg-slate-900/85 border border-sky-200/15 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-semibold text-slate-100">Yetakchilar</h3>
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="text-xs font-semibold text-sky-300 hover:text-sky-200 transition-colors"
          >
            Barchasi ({totalMiners})
          </button>
        </div>

        {topThree.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-400 flex flex-col items-center gap-1.5">
            <Users className="w-5 h-5 text-slate-500" />
            <span>Hozircha reyting bo‘sh</span>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-slate-800/70">
            {topThree.map((entry) => (
              <div key={entry.user_id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold font-mono tabular-nums shrink-0 ${
                      entry.rank === 1
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {entry.rank === 1 ? <Crown className="w-3.5 h-3.5" /> : entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      {entry.first_name}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {entry.username ? `@${entry.username}` : `ID ${entry.user_id}`}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold font-mono tabular-nums text-amber-300">
                    {entry.balance.toFixed(8)}
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-slate-400">
                    ≈ {(entry.balance * trxRate).toFixed(6)} TRX
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
