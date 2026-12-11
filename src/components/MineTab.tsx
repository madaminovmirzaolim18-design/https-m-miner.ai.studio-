import { ArrowRight, Check, Flame, Snowflake } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AnnouncementEntry } from '../types/miner';
import { DailyStreakModal } from './DailyStreakModal';

interface FloatChip {
  id: number;
  x: number;
  y: number;
}

interface MineTabProps {
  balance: number;
  dailyMined: number;
  dailyLimit: number;
  tapReward: number;
  trxRate: number;
  streakDays: number;
  canCheckin: boolean;
  nextStreakDay: number;
  nextStreakReward: number;
  featuredAnnouncement: AnnouncementEntry | null;
  onOpenNews: () => void;
  onClaimStreak: () => Promise<{ alreadyClaimed: boolean; reward: number; streakDays: number }>;
  onTap: (x: number, y: number) => boolean;
}

const PROMO_IMAGE = '/src/assets/images/winter_promo_banner_1796962388792.jpg';

export function MineTab({
  dailyMined,
  dailyLimit,
  tapReward,
  trxRate,
  streakDays,
  canCheckin,
  nextStreakDay,
  nextStreakReward,
  featuredAnnouncement,
  onOpenNews,
  onClaimStreak,
  onTap,
}: MineTabProps) {
  const [floats, setFloats] = useState<FloatChip[]>([]);
  const [limitNotice, setLimitNotice] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [streakModalOpen, setStreakModalOpen] = useState(false);
  const [tapPulse, setTapPulse] = useState(false);
  const nextId = useRef(1);

  const remainingPct = Math.max(0, Math.min(100, ((dailyLimit - dailyMined) / dailyLimit) * 100));
  const isLimitReached = dailyMined + tapReward > dailyLimit + 1e-12;

  const handleCoinTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const ok = onTap(e.clientX, e.clientY);
    if (!ok) {
      setLimitNotice(true);
      setTimeout(() => setLimitNotice(false), 2600);
      return;
    }

    setTapPulse(true);
    setTimeout(() => setTapPulse(false), 120);

    const id = nextId.current++;
    setFloats((prev) => [...prev.slice(-14), { id, x: e.clientX, y: e.clientY }]);
    setTimeout(() => {
      setFloats((prev) => prev.filter((item) => item.id !== id));
    }, 850);
  };

  return (
    <section className="w-full max-w-lg mx-auto flex flex-col items-center justify-center gap-4">
      {/* Vector Winter-Gold M-Coin Medallion Arena */}
      <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
        <svg
          viewBox="0 0 260 260"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <circle
            cx="130"
            cy="130"
            r="122"
            fill="none"
            stroke="rgba(186, 230, 253, 0.16)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle
            cx="130"
            cy="130"
            r="104"
            fill="none"
            stroke="rgba(252, 211, 77, 0.22)"
            strokeWidth="1"
          />
        </svg>

        <button
          type="button"
          onClick={handleCoinTap}
          aria-label="Mine M-Coin"
          className={`relative z-10 w-44 h-44 sm:w-48 sm:h-48 rounded-full flex items-center justify-center cursor-pointer transition-transform duration-100 select-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-300/60 ${
            tapPulse ? 'scale-[0.94]' : 'scale-100 hover:scale-[1.015]'
          }`}
        >
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-[0_14px_34px_rgba(245,158,11,0.34)]">
            <defs>
              <radialGradient id="coinFace" cx="32%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#FEF3C7" />
                <stop offset="35%" stopColor="#FBBF24" />
                <stop offset="75%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#78350F" />
              </radialGradient>
              <linearGradient id="coinRim" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="50%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#FCD34D" />
              </linearGradient>
              <radialGradient id="coinCore" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#92400E" />
              </radialGradient>
            </defs>

            <circle cx="100" cy="100" r="96" fill="url(#coinRim)" />
            <circle cx="100" cy="100" r="89" fill="url(#coinFace)" />
            <circle
              cx="100"
              cy="100"
              r="76"
              fill="url(#coinCore)"
              stroke="rgba(254, 243, 199, 0.55)"
              strokeWidth="2"
            />
            <circle
              cx="100"
              cy="100"
              r="83"
              fill="none"
              stroke="rgba(255, 251, 235, 0.3)"
              strokeWidth="1.5"
              strokeDasharray="3 5"
            />
            <text
              x="100"
              y="124"
              textAnchor="middle"
              fill="#FFFBEB"
              fontSize="76"
              fontWeight="800"
              fontFamily="Outfit, sans-serif"
            >
              M
            </text>
          </svg>
        </button>
      </div>

      {limitNotice && (
        <div
          role="status"
          className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs font-medium text-amber-200 text-center"
        >
          Kunlik mayning limiti ({dailyLimit.toFixed(8)} M) tugadi. Ertaga yana davom eting.
        </div>
      )}

      <div className="w-full flex flex-col gap-2.5">
        <div className="w-full h-10 rounded-xl bg-slate-900/90 border border-sky-200/20 relative overflow-hidden flex items-center justify-center">
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-600 via-sky-500 to-sky-300 transition-[width] duration-200"
            style={{ width: `${remainingPct}%` }}
          />
          <span className="relative z-10 text-xs font-semibold font-mono tabular-nums text-white drop-shadow">
            Daily Limit: {dailyMined.toFixed(8)} / {dailyLimit.toFixed(8)} M
          </span>
        </div>

        <div className="w-full px-4 py-2.5 rounded-xl bg-slate-900/85 border border-sky-200/15 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-300">
            Rate:{' '}
            <strong className="font-mono tabular-nums text-slate-100">
              {tapReward.toFixed(8)} M
            </strong>
            /tap
          </span>
          <span className="font-mono tabular-nums font-semibold text-amber-300">
            1 M = {trxRate} TRX {isLimitReached ? '· Limit' : ''}
          </span>
        </div>

        {/* Daily Streak Check-In Bonus Trigger */}
        <button
          type="button"
          onClick={() => setStreakModalOpen(true)}
          className={`w-full min-h-[54px] px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
            canCheckin
              ? 'bg-amber-500/12 border-amber-400/45 hover:border-amber-300/70'
              : 'bg-slate-900/85 border-sky-200/15 hover:border-sky-300/35'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                canCheckin
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {canCheckin ? <Flame className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-100 truncate">
                Kunlik Seriya Bonusi
              </p>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                {streakDays > 0 ? `${streakDays} kun ketma-ket` : '1-kun boshlanishi'} · 7 kunlik sikl
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${
              canCheckin
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {canCheckin ? `+${nextStreakReward.toFixed(8)} M` : 'Olingan'}
          </span>
        </button>
      </div>

      {/* Featured Winter Promo / News Card */}
      <button
        type="button"
        onClick={onOpenNews}
        className="w-full rounded-2xl overflow-hidden border border-sky-200/15 bg-slate-900/90 hover:border-sky-300/35 text-left transition-colors group"
      >
        <div className="relative h-24 sm:h-28 w-full overflow-hidden">
          {!imgFailed ? (
            <img
              src={PROMO_IMAGE}
              alt="Qishki mavsumiy aksiya"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full bg-[radial-gradient(circle_at_30%_30%,#1e3a5f_0%,#091526_70%)] flex items-center justify-center">
              <Snowflake className="w-8 h-8 text-sky-300/40" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-3.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-sky-200 flex items-center gap-1.5">
                <Snowflake className="w-3 h-3 text-sky-300" />
                <span>{featuredAnnouncement ? featuredAnnouncement.season_tag : 'Qishki mavsum'}</span>
              </p>
              <p className="text-sm font-bold text-white truncate mt-0.5">
                {featuredAnnouncement
                  ? featuredAnnouncement.title
                  : 'Qishki aksiyalar va yangiliklarni ko‘rish'}
              </p>
            </div>
            <span className="w-8 h-8 rounded-xl bg-slate-900/90 border border-sky-200/20 flex items-center justify-center text-sky-300 shrink-0">
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
        </div>
      </button>

      {floats.map((chip) => (
        <span
          key={chip.id}
          aria-hidden="true"
          className="float-tap font-mono tabular-nums text-sm font-bold text-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
          style={{ left: `${chip.x - 42}px`, top: `${chip.y - 24}px` }}
        >
          +{tapReward.toFixed(8)}
        </span>
      ))}

      <DailyStreakModal
        open={streakModalOpen}
        streakDays={streakDays}
        canCheckin={canCheckin}
        nextStreakDay={nextStreakDay}
        nextStreakReward={nextStreakReward}
        onClose={() => setStreakModalOpen(false)}
        onClaim={onClaimStreak}
      />
    </section>
  );
}
