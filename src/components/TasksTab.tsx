import { Check, ExternalLink, Gift, MessageCircle, Megaphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PaymentConfig, TaskId } from '../types/miner';

interface TasksTabProps {
  claimedTasks: Record<string, boolean>;
  onClaimTask: (taskId: TaskId) => Promise<{ alreadyClaimed: boolean; reward: number }>;
}

const TASKS: Array<{
  id: TaskId;
  keyFn: (today: string) => string;
  title: string;
  reward: number;
  buttonLabel: string;
  icon: 'channel' | 'chat' | 'daily';
  hasExternalLink?: boolean;
}> = [
  {
    id: 'tg_channel',
    keyFn: () => 'tg_channel',
    title: 'Rasmiy Telegram kanal',
    reward: 0.00000050,
    buttonLabel: 'Bajarish',
    icon: 'channel',
    hasExternalLink: true,
  },
  {
    id: 'tg_chat',
    keyFn: () => 'tg_chat',
    title: "Hamjamiyat chatiga qo'shilish",
    reward: 0.00000050,
    buttonLabel: 'Bajarish',
    icon: 'chat',
    hasExternalLink: true,
  },
  {
    id: 'daily',
    keyFn: (today) => `daily_${today}`,
    title: 'Kunlik kirish bonusi',
    reward: 0.00000025,
    buttonLabel: 'Olish',
    icon: 'daily',
  },
];

export function TasksTab({ claimedTasks, onClaimTask }: TasksTabProps) {
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [communityUrl, setCommunityUrl] = useState('https://t.me/mine_game2026');
  const todayKey = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    fetch('/api/payment/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PaymentConfig | null) => {
        if (data?.communityUrl && data.communityUrl.startsWith('https://')) {
          setCommunityUrl(data.communityUrl);
        }
      })
      .catch(() => {});
  }, []);

  const handleClaim = async (taskId: TaskId, title: string, hasExternalLink?: boolean) => {
    if (hasExternalLink) {
      const tg = window.Telegram?.WebApp;
      if (tg?.initData && tg?.openTelegramLink) {
        tg.openTelegramLink(communityUrl);
      }
    }

    setBusyTask(taskId);
    setFeedback(null);
    try {
      const res = await onClaimTask(taskId);
      if (res.alreadyClaimed) {
        setFeedback(`${title} allaqachon bajarilgan.`);
      } else {
        setFeedback(`+${res.reward.toFixed(8)} M balansga qo'shildi!`);
      }
    } catch {
      setFeedback("Vazifani saqlashda xatolik yuz berdi.");
    } finally {
      setBusyTask(null);
    }
  };

  return (
    <section className="w-full max-w-xl mx-auto flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-50">Vazifalar</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Topshiriqlarni bajaring va M-Coin mukofotlarini oling.
          </p>
        </div>

        <a
          href={communityUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900/90 border border-sky-200/20 hover:border-sky-300/40 text-xs font-semibold text-sky-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Kanal</span>
        </a>
      </div>

      {feedback && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/30 text-xs font-medium text-sky-200"
        >
          {feedback}
        </div>
      )}

      <div className="flex flex-col gap-3">
        {TASKS.map((task) => {
          const isClaimed = Boolean(claimedTasks[task.keyFn(todayKey)]);
          const isBusy = busyTask === task.id;
          return (
            <div
              key={task.id}
              className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    task.icon === 'daily'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-sky-500/15 text-sky-300'
                  }`}
                >
                  {task.icon === 'channel' && <Megaphone className="w-5 h-5" />}
                  {task.icon === 'chat' && <MessageCircle className="w-5 h-5" />}
                  {task.icon === 'daily' && <Gift className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-100 truncate">{task.title}</h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    +{task.reward.toFixed(8)} M
                  </p>
                </div>
              </div>

              {task.hasExternalLink && !isClaimed ? (
                <a
                  href={communityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void handleClaim(task.id, task.title, true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white active:scale-[0.98] transition-all"
                >
                  <span>{isBusy ? 'Saqlanmoqda...' : task.buttonLabel}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={isClaimed || isBusy}
                  onClick={() => void handleClaim(task.id, task.title, task.hasExternalLink)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all ${
                    isClaimed
                      ? 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 cursor-default'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950 active:scale-[0.98]'
                  } disabled:opacity-75`}
                >
                  {isClaimed ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Bajarildi</span>
                    </>
                  ) : isBusy ? (
                    <span>Saqlanmoqda...</span>
                  ) : (
                    <span>{task.buttonLabel}</span>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
