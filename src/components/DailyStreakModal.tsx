import { Check, Flame, Lock, X } from 'lucide-react';
import { useEffect, useState } from 'react';

const STREAK_REWARDS = [
  0.00000025,
  0.00000050,
  0.00000075,
  0.00000100,
  0.00000150,
  0.00000200,
  0.00000500,
] as const;

interface DailyStreakModalProps {
  open: boolean;
  streakDays: number;
  canCheckin: boolean;
  nextStreakDay: number;
  nextStreakReward: number;
  onClose: () => void;
  onClaim: () => Promise<{ alreadyClaimed: boolean; reward: number; streakDays: number }>;
}

export function DailyStreakModal({
  open,
  streakDays,
  canCheckin,
  nextStreakDay,
  nextStreakReward,
  onClose,
  onClaim,
}: DailyStreakModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      setFeedback(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const completedInCycle = canCheckin
    ? streakDays % 7
    : streakDays > 0
      ? ((streakDays - 1) % 7) + 1
      : 0;

  const handleClaim = async () => {
    if (!canCheckin || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onClaim();
      if (res.alreadyClaimed) {
        setFeedback({ type: 'ok', text: 'Bugungi seriya bonusi allaqachon olingan.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `${res.streakDays}-kun tabrigi! +${res.reward.toFixed(8)} M hisobingizga qo‘shildi.`,
        });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Bonusni olishda xatolik yuz berdi. Qayta urinib ko‘ring.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="streak-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-sky-200/20 p-5 sm:p-6 flex flex-col gap-4 shadow-2xl"
      >
        <div className="sm:hidden w-10 h-1 bg-slate-700 rounded-full mx-auto -mt-1" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="streak-modal-title" className="font-display text-lg font-bold text-white truncate">
                Kunlik Seriya Bonusi
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                Joriy seriya: {streakDays} kun · 7 kunlik sikl
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Modalni yopish"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Har kuni ilovaga kiring va ketma-ket kunlar uchun oshib boruvchi M-Coin mukofotlarini oling. Bir kun o‘tkazib yuborilsa, seriya 1-kundan boshlanadi.
        </p>

        {feedback && (
          <div
            role="status"
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid grid-cols-4 gap-2">
          {STREAK_REWARDS.map((reward, index) => {
            const dayNum = index + 1;
            const isCompleted = dayNum <= completedInCycle;
            const isTodayClaimable = canCheckin && dayNum === nextStreakDay;
            const isDay7 = dayNum === 7;

            return (
              <div
                key={dayNum}
                className={`rounded-xl border p-2.5 flex flex-col items-center justify-between text-center gap-1.5 ${
                  isDay7 ? 'col-span-2' : ''
                } ${
                  isTodayClaimable
                    ? 'bg-amber-500/15 border-amber-400/60'
                    : isCompleted
                      ? 'bg-emerald-500/10 border-emerald-400/30'
                      : 'bg-slate-950/75 border-slate-800'
                }`}
              >
                <span className="text-[11px] font-semibold text-slate-300">
                  {dayNum}-kun
                </span>

                <div className="flex items-center justify-center h-6">
                  {isCompleted ? (
                    <Check className="w-4 h-4 text-emerald-300" />
                  ) : isTodayClaimable ? (
                    <Flame className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </div>

                <span
                  className={`text-[11px] font-mono tabular-nums font-bold ${
                    isTodayClaimable
                      ? 'text-amber-300'
                      : isCompleted
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                  }`}
                >
                  +{reward.toFixed(8)}
                </span>

                <span className="text-[10px] text-slate-400">
                  {isCompleted ? 'Olingan' : isTodayClaimable ? 'Tayyor' : 'Kutilmoqda'}
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!canCheckin || submitting}
          onClick={() => void handleClaim()}
          className={`min-h-[48px] w-full rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            canCheckin
              ? 'bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950'
              : 'bg-slate-800 border border-slate-700 text-slate-400 cursor-default'
          } disabled:opacity-75`}
        >
          {submitting ? (
            <span>Saqlanmoqda...</span>
          ) : canCheckin ? (
            <span>
              {nextStreakDay}-kun bonusini olish (+{nextStreakReward.toFixed(8)} M)
            </span>
          ) : (
            <span>Bugungi bonus olingan · Ertaga qayting</span>
          )}
        </button>
      </div>
    </div>
  );
}
