import { Check, Copy, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PaymentConfig } from '../types/miner';

interface FriendsTabProps {
  userId: number;
  referrals: number;
  refBonus: number;
}

export function FriendsTab({ userId, referrals, refBonus }: FriendsTabProps) {
  const [copied, setCopied] = useState(false);
  const [serverBotUsername, setServerBotUsername] = useState('mine_game2026_bot');

  useEffect(() => {
    fetch('/api/payment/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PaymentConfig | null) => {
        if (data?.botUsername) setServerBotUsername(data.botUsername);
      })
      .catch(() => {});
  }, []);

  const urlParams = new URLSearchParams(window.location.search);
  const botUsername = urlParams.get('bot') || serverBotUsername;
  const refLink = `https://t.me/${botUsername}?start=ref_${userId}`;

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(refLink);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = refLink;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="w-full max-w-xl mx-auto flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-50">Do‘stlar</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Har bir taklif qilingan do‘st uchun{' '}
          <span className="font-mono tabular-nums text-amber-300 font-semibold">
            +{refBonus.toFixed(8)} M
          </span>{' '}
          bonus oling.
        </p>
      </div>

      <div className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex flex-col gap-3">
        <label htmlFor="ref-link-input" className="text-xs font-medium text-slate-300">
          Sizning taklif havolangiz
        </label>
        <input
          id="ref-link-input"
          type="text"
          readOnly
          value={refLink}
          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-sky-400/25 text-xs font-mono text-slate-200 select-all focus:outline-none focus:border-sky-400"
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 active:scale-[0.99] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              <span>Havola nusxalandi</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Havolani nusxalash</span>
            </>
          )}
        </button>
      </div>

      <div className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-300 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-100">Taklif qilingan do‘stlar</p>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              Jami bonus: +{(referrals * refBonus).toFixed(8)} M
            </p>
          </div>
        </div>
        <span className="text-base font-bold font-mono tabular-nums text-sky-300">
          {referrals} ta
        </span>
      </div>
    </section>
  );
}
