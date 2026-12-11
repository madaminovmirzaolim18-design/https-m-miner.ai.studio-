import { Check, Eye, EyeOff, Gift, Lock, Newspaper, Plus, Snowflake, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AdminAuthStatus, AnnouncementEntry, AnnouncementKind } from '../types/miner';

interface NewsTabProps {
  userId: number;
  initData: string;
  onPromoClaimed: (newBalance: number) => void;
}

const COVER_IMAGE = '/src/assets/images/winter_news_cover_1796962389191.jpg';

export function NewsTab({ userId, initData, onPromoClaimed }: NewsTabProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | AnnouncementKind>('all');
  const [imgFailed, setImgFailed] = useState(false);

  const [showAdmin, setShowAdmin] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminAuthStatus | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [kind, setKind] = useState<AnnouncementKind>('promo');
  const [title, setTitle] = useState('');
  const [seasonTag, setSeasonTag] = useState('Qishki mavsum');
  const [summary, setSummary] = useState('');
  const [bonusM, setBonusM] = useState('0.00000100');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [claimingId, setClaimingId] = useState<number | null>(null);

  const loadAnnouncements = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch(`/api/announcements?userId=${encodeURIComponent(String(userId))}`, {
        headers,
      });
      if (res.ok) {
        const json = (await res.json()) as { announcements: AnnouncementEntry[] };
        setAnnouncements(json.announcements || []);
      }
    } catch {
      // keep existing items
    } finally {
      setLoading(false);
    }
  }, [userId, adminToken]);

  const loadAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData }),
      });
      if (res.ok) {
        const json = (await res.json()) as AdminAuthStatus;
        setAdminStatus(json);
      }
    } catch {
      // ignore
    }
  }, [initData]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    if (showAdmin && !adminStatus) {
      void loadAdminStatus();
    }
  }, [showAdmin, adminStatus, loadAdminStatus]);

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const json = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !json.token) {
        setAdminError(json.error || "Parolni o'rnatib bo'lmadi.");
        return;
      }
      setAdminToken(json.token);
      setPasscodeInput('');
      await loadAdminStatus();
    } catch {
      setAdminError('Server bilan ulanishda xatolik.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAdminError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput, initData }),
      });
      const json = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !json.token) {
        setAdminError(json.error || "Kirish rad etildi.");
        return;
      }
      setAdminToken(json.token);
      setPasscodeInput('');
    } catch {
      setAdminError('Server bilan ulanishda xatolik.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setFeedback(null);
    setCreating(true);
    try {
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          kind,
          title,
          summary,
          seasonTag,
          bonusM: kind === 'promo' ? Number(bonusM) || 0 : 0,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || "Saqlashda xatolik yuz berdi." });
        return;
      }
      setTitle('');
      setSummary('');
      setFeedback({
        type: 'ok',
        text: kind === 'promo' ? 'Yangi aksiya joylandi.' : 'Yangi yangilik joylandi.',
      });
      await loadAnnouncements();
    } catch {
      setFeedback({ type: 'err', text: "Serverga yuborishda xatolik yuz berdi." });
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/announcements/${id}/toggle`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await loadAnnouncements();
  };

  const handleDelete = async (id: number) => {
    if (!adminToken) return;
    await fetch(`/api/admin/announcements/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await loadAnnouncements();
  };

  const handleClaimPromo = async (id: number) => {
    setClaimingId(id);
    setFeedback(null);
    try {
      const res = await fetch('/api/announcements/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, initData, announcementId: id }),
      });
      const json = (await res.json()) as {
        error?: string;
        user?: { balance: number };
        bonus?: number;
        alreadyClaimed?: boolean;
      };
      if (!res.ok || !json.user) {
        setFeedback({ type: 'err', text: json.error || 'Bonus olishda xatolik.' });
        return;
      }
      onPromoClaimed(json.user.balance);
      setFeedback({
        type: 'ok',
        text: json.alreadyClaimed
          ? 'Siz ushbu aksiya bonusini allaqachon olgansiz.'
          : `+${(json.bonus ?? 0).toFixed(8)} M aksiya bonusi hisobingizga qo'shildi!`,
      });
      await loadAnnouncements();
    } catch {
      setFeedback({ type: 'err', text: 'Tarmoq xatoligi yuz berdi.' });
    } finally {
      setClaimingId(null);
    }
  };

  const visibleItems = announcements.filter((item) => {
    if (filter === 'all') return true;
    return item.kind === filter;
  });

  return (
    <section className="w-full max-w-3xl mx-auto flex flex-col gap-5 pb-4">
      {/* Winter Seasonal Cover */}
      <div className="relative rounded-2xl overflow-hidden border border-sky-200/15 bg-slate-900/90 h-44 sm:h-52">
        {!imgFailed ? (
          <img
            src={COVER_IMAGE}
            alt="M-Miner Qishki mavsum aksiyalar va yangiliklar"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-[radial-gradient(circle_at_30%_30%,#1e3a5f_0%,#091526_70%)] flex items-center justify-center">
            <Snowflake className="w-12 h-12 text-sky-300/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/50 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-sky-200/90 flex items-center gap-1.5">
              <Snowflake className="w-3.5 h-3.5 text-sky-300" />
              <span>Qishki mavsum · Dekabr 2026</span>
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
              Aksiyalar va Yangiliklar
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowAdmin((prev) => !prev)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-950/80 border border-sky-300/25 hover:border-sky-300/50 text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
          >
            {adminToken ? <Plus className="w-3.5 h-3.5 text-amber-300" /> : <Lock className="w-3.5 h-3.5 text-sky-300" />}
            <span>{showAdmin ? 'Yopish' : 'Kiritish (Admin)'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Admin Create / Manage Panel */}
      {showAdmin && (
        <div className="rounded-2xl bg-slate-900/90 border border-sky-300/20 p-4 sm:p-5 flex flex-col gap-4">
          {!adminToken ? (
            <div className="flex flex-col gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {adminStatus && !adminStatus.passcodeConfigured
                    ? 'Admin parolini birinchi marta o‘rnating'
                    : 'Aksiya va yangilik kiritish uchun admin kirishi'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {adminStatus && !adminStatus.passcodeConfigured
                    ? 'Xavfsiz boshqaruv uchun kamida 4 belgili parol yarating (serverda shifrlanib saqlanadi).'
                    : 'Parolni kiriting yoki Telegram ADMIN_ID orqali kiring.'}
                </p>
              </div>

              {adminError && (
                <p className="text-xs text-rose-300 font-medium">{adminError}</p>
              )}

              {adminStatus?.isTelegramAdmin ? (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleAdminLogin()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                >
                  {authBusy ? 'Tekshirilmoqda...' : 'Telegram Admin sifatida ochish'}
                </button>
              ) : (
                <form
                  onSubmit={(e) =>
                    void (adminStatus && !adminStatus.passcodeConfigured
                      ? handleAdminBootstrap(e)
                      : handleAdminLogin(e))
                  }
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="password"
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder={
                      adminStatus && !adminStatus.passcodeConfigured
                        ? 'Yangi admin paroli (min. 4 belgi)'
                        : 'Admin parolini kiriting...'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-300/25 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-60"
                  >
                    {authBusy
                      ? 'Yuklanmoqda...'
                      : adminStatus && !adminStatus.passcodeConfigured
                        ? 'Saqlash va ochish'
                        : 'Kirish'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateAnnouncement(e)} className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  Yangi aksiya yoki yangilik qo‘shish
                </h3>
                <button
                  type="button"
                  onClick={() => setAdminToken(null)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Chiqish
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setKind('promo')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    kind === 'promo' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>Aksiya (Bonusli)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setKind('news')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    kind === 'news' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Newspaper className="w-3.5 h-3.5" />
                  <span>Yangilik</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Sarlavha (masalan: Qishki Chegirma)"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-300/25 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
                <input
                  type="text"
                  value={seasonTag}
                  onChange={(e) => setSeasonTag(e.target.value)}
                  placeholder="Mavsum yorlig'i (masalan: Qishki mavsum)"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-300/25 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <textarea
                required
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Batafsil matnni kiriting..."
                className="p-3.5 rounded-xl bg-slate-950 border border-sky-300/25 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 resize-none"
              />

              {kind === 'promo' && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="promo-bonus-input" className="text-xs text-slate-300">
                    Foydalanuvchiga beriladigan aksiya bonusi (M-Coin, ixtiyoriy: 0 bo‘lsa bonussiz e’lon)
                  </label>
                  <input
                    id="promo-bonus-input"
                    type="number"
                    step="0.00000001"
                    min="0"
                    max="1"
                    value={bonusM}
                    onChange={(e) => setBonusM(e.target.value)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-300/25 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={creating}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{creating ? 'Joylanmoqda...' : 'Bazaga saqlash va e’lon qilish'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-sky-200/15">
        {(
          [
            { id: 'all', label: 'Barchasi' },
            { id: 'promo', label: 'Aksiyalar' },
            { id: 'news', label: 'Yangiliklar' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filter === tab.id ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Announcements List */}
      {loading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-900/70 border border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/85 border border-sky-200/15 p-8 text-center">
          <Newspaper className="w-8 h-8 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-200">Hozircha e’lonlar yo‘q</p>
          <p className="text-xs text-slate-400 mt-1">
            Admin bo‘limidan yangi qishki aksiya yoki yangilik qo‘shishingiz mumkin.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visibleItems.map((item) => (
            <article
              key={item.id}
              className={`rounded-2xl border p-4 sm:p-5 flex flex-col gap-3 transition-colors ${
                item.is_active
                  ? 'bg-slate-900/85 border-sky-200/15'
                  : 'bg-slate-950/70 border-slate-800/80 opacity-65'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className={item.kind === 'promo' ? 'text-amber-300 font-semibold' : 'text-sky-300 font-semibold'}>
                      {item.kind === 'promo' ? 'Aksiya' : 'Yangilik'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.season_tag}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.created_at.slice(0, 10)}</span>
                    {item.kind === 'promo' && item.bonus_m > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{item.claim_count} ta oldi</span>
                      </>
                    )}
                    {!item.is_active && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">Nofaol</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-slate-50 mt-1">
                    {item.title}
                  </h3>
                </div>

                {adminToken && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggle(item.id)}
                      aria-label={item.is_active ? 'Nofaol qilish' : 'Faollashtirish'}
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
                    >
                      {item.is_active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      aria-label="O'chirish"
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-300 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <p className="text-sm text-slate-300 leading-relaxed">{item.summary}</p>

              {item.kind === 'promo' && item.bonus_m > 0 && item.is_active && (
                <div className="pt-1 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                    Bonus: +{item.bonus_m.toFixed(8)} M
                  </span>
                  <button
                    type="button"
                    disabled={item.claimed || claimingId === item.id}
                    onClick={() => void handleClaimPromo(item.id)}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      item.claimed
                        ? 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 cursor-default'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950 active:scale-[0.98]'
                    }`}
                  >
                    {item.claimed ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Olingan</span>
                      </>
                    ) : claimingId === item.id ? (
                      <span>Saqlanmoqda...</span>
                    ) : (
                      <>
                        <Gift className="w-3.5 h-3.5" />
                        <span>Bonusni olish</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
