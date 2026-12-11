import {
  ArrowDownToLine,
  ArrowUpRight,
  Calculator,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PaymentConfig, TransactionEntry } from '../types/miner';

interface WalletTabProps {
  balance: number;
  trxRate: number;
  minWithdraw: number;
  transactions: TransactionEntry[];
  onWithdraw: (params: { network: string; wallet: string; amountM: number }) => Promise<void>;
  onDeposit: (params: { amountTrx: number; txid: string }) => Promise<void>;
  onCreateClickInvoice: (amountUzs: number) => Promise<{
    invoiceUrl: string;
    payload: string;
    amountUzs: number;
    amountM: number;
  }>;
  onCheckClickStatus: (payload: string) => Promise<{ status: string }>;
}

const PRESET_UZS = [10000, 25000, 50000, 100000];

export function WalletTab({
  balance,
  trxRate,
  minWithdraw,
  transactions,
  onWithdraw,
  onDeposit,
  onCreateClickInvoice,
  onCheckClickStatus,
}: WalletTabProps) {
  const [mode, setMode] = useState<'deposit' | 'withdraw' | 'rate'>('deposit');
  const [depositMethod, setDepositMethod] = useState<'click' | 'trx'>('click');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);

  const [amountUzs, setAmountUzs] = useState('10000');
  const [pendingInvoice, setPendingInvoice] = useState<{
    invoiceUrl: string;
    payload: string;
    amountUzs: number;
    amountM: number;
  } | null>(null);
  const [missingSecrets, setMissingSecrets] = useState<{
    botToken: boolean;
    providerToken: boolean;
  } | null>(null);

  const [network, setNetwork] = useState('TRX (TRC20)');
  const [wallet, setWallet] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [depositTrx, setDepositTrx] = useState('');
  const [txid, setTxid] = useState('');
  const [calcM, setCalcM] = useState('10');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/payment/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PaymentConfig | null) => {
        if (data) setPaymentConfig(data);
      })
      .catch(() => {
        // fallback handled by UI defaults
      });
  }, []);

  const uzsPer1000M = paymentConfig?.mPer1000Uzs ?? 0.00005;
  const minUzs = paymentConfig?.minUzs ?? 1000;
  const maxUzs = paymentConfig?.maxUzs ?? 5_000_000;
  const parsedUzs = Math.max(0, Math.round(Number(amountUzs) || 0));
  const estimatedM = (parsedUzs / 1000) * uzsPer1000M;

  const pollInvoiceUntilPaid = async (payload: string) => {
    for (let i = 0; i < 6; i++) {
      const res = await onCheckClickStatus(payload);
      if (res.status === 'paid') {
        setPendingInvoice(null);
        setStatusMsg({ type: 'ok', text: "CLICK to'lovi tasdiqlandi va M-Coin balansingizga qo'shildi." });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    setStatusMsg({
      type: 'ok',
      text: "To'lov yakunlandi. Telegram webhook tasdiqlashi bilan balans avtomatik yangilanadi.",
    });
  };

  const handleClickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setMissingSecrets(null);

    if (!Number.isInteger(parsedUzs) || parsedUzs < minUzs || parsedUzs > maxUzs) {
      setStatusMsg({
        type: 'err',
        text: `Miqdor ${minUzs.toLocaleString('en-US')} dan ${maxUzs.toLocaleString('en-US')} UZS gacha bo'lishi kerak.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const invoice = await onCreateClickInvoice(parsedUzs);
      setPendingInvoice(invoice);

      const tg = window.Telegram?.WebApp;
      const canUseNativeInvoice = Boolean(tg?.openInvoice && tg?.isVersionAtLeast?.('6.1'));
      if (canUseNativeInvoice) {
        tg!.openInvoice!(invoice.invoiceUrl, (status) => {
          if (status === 'paid') {
            void pollInvoiceUntilPaid(invoice.payload);
          } else if (status === 'cancelled') {
            setStatusMsg({ type: 'err', text: "CLICK to'lovi bekor qilindi." });
          } else if (status === 'failed') {
            setStatusMsg({ type: 'err', text: "CLICK to'lovi amalga oshmadi." });
          }
        });
      } else if (tg?.initData && tg?.openTelegramLink) {
        tg.openTelegramLink(invoice.invoiceUrl);
        setStatusMsg({
          type: 'ok',
          text: "Telegram CLICK to'lov oynasi ochildi. To'lovdan so'ng 'Tekshirish' tugmasini bosing.",
        });
      } else {
        setStatusMsg({
          type: 'ok',
          text: "Telegram CLICK to'lov havolasi yaratildi. Quyidagi tugma orqali to'lang.",
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('MISSING_SECRETS:')) {
        const parts = err.message.replace('MISSING_SECRETS:', '').split(',');
        setMissingSecrets({
          botToken: parts.includes('BOT_TOKEN'),
          providerToken: parts.includes('TELEGRAM_PAYMENT_PROVIDER_TOKEN'),
        });
      } else {
        setStatusMsg({
          type: 'err',
          text: err instanceof Error ? err.message : "CLICK invoice yaratishda xatolik yuz berdi.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualCheck = async () => {
    if (!pendingInvoice) return;
    setCheckingStatus(true);
    try {
      const res = await onCheckClickStatus(pendingInvoice.payload);
      if (res.status === 'paid') {
        setPendingInvoice(null);
        setStatusMsg({ type: 'ok', text: "CLICK to'lovi tasdiqlandi va balansga qo'shildi." });
      } else {
        setStatusMsg({ type: 'err', text: "To'lov hali yakunlanmagan (pending)." });
      }
    } catch {
      setStatusMsg({ type: 'err', text: "To'lov holatini tekshirib bo'lmadi." });
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCopyInvoice = async () => {
    if (!pendingInvoice) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(pendingInvoice.invoiceUrl);
      }
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      setCopiedPayload(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    const amountM = parseFloat(withdrawAmount);
    if (!wallet.trim()) {
      setStatusMsg({ type: 'err', text: 'Hamyon manzilini kiriting.' });
      return;
    }
    if (!amountM || amountM < minWithdraw) {
      setStatusMsg({ type: 'err', text: `Minimal yechib olish miqdori: ${minWithdraw.toFixed(8)} M` });
      return;
    }
    if (amountM > balance) {
      setStatusMsg({ type: 'err', text: "Balansda yetarli mablag' yo'q." });
      return;
    }

    setSubmitting(true);
    try {
      await onWithdraw({ network, wallet: wallet.trim(), amountM });
      setWallet('');
      setWithdrawAmount('');
      setStatusMsg({ type: 'ok', text: "Pul yechish so'rovi SQLite bazasiga yuborildi." });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    const amountTrx = parseFloat(depositTrx);
    if (!amountTrx || amountTrx <= 0) {
      setStatusMsg({ type: 'err', text: 'Yuborilgan TRX miqdorini kiriting.' });
      return;
    }
    if (!txid.trim() || txid.trim().length < 6) {
      setStatusMsg({ type: 'err', text: 'Tranzaksiya kodi (TXID) ni kiriting.' });
      return;
    }

    setSubmitting(true);
    try {
      await onDeposit({ amountTrx, txid: txid.trim() });
      setDepositTrx('');
      setTxid('');
      setStatusMsg({ type: 'ok', text: "TRX tranzaksiya so'rovi tekshirishga yuborildi." });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    } finally {
      setSubmitting(false);
    }
  };

  const calcNumeric = parseFloat(calcM) || 0;

  return (
    <section className="w-full max-w-xl mx-auto flex flex-col gap-4 pb-4">
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-sky-400/20">
        <button
          type="button"
          onClick={() => {
            setMode('deposit');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            mode === 'deposit' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ArrowDownToLine className="w-3.5 h-3.5" />
          <span>Depozit</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('withdraw');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            mode === 'withdraw' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>Yechish</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('rate');
            setStatusMsg(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            mode === 'rate' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" />
          <span>Kurs</span>
        </button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {mode === 'deposit' && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/75 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setDepositMethod('click');
                setStatusMsg(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                depositMethod === 'click'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>CLICK (UZS)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDepositMethod('trx');
                setStatusMsg(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                depositMethod === 'trx'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>TRX (TXID)</span>
            </button>
          </div>

          {depositMethod === 'click' ? (
            <form
              onSubmit={(e) => void handleClickPay(e)}
              className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex flex-col gap-3.5"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-100">CLICK orqali balansni to‘ldirish</h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                  <span>@{paymentConfig?.botUsername ?? 'mine_game2026_bot'}</span>
                  <span aria-hidden="true">·</span>
                  <span>UZS</span>
                  <span aria-hidden="true">·</span>
                  <span className={paymentConfig?.clickConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                    {paymentConfig?.clickConfigured ? 'CLICK ulangan' : 'Server kaliti kutilmoqda'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {PRESET_UZS.map((preset) => {
                  const selected = parsedUzs === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountUzs(String(preset))}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-mono tabular-nums font-semibold transition-colors ${
                        selected
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {(preset / 1000).toFixed(0)}k
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="click-uzs-input" className="text-xs font-medium text-slate-300">
                  To‘lov summasi (UZS)
                </label>
                <input
                  id="click-uzs-input"
                  type="number"
                  min={minUzs}
                  max={maxUzs}
                  step={1000}
                  value={amountUzs}
                  onChange={(e) => setAmountUzs(e.target.value)}
                  placeholder="Masalan: 10000"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">Hisobga tushadigan M-Coin:</span>
                <span className="font-mono tabular-nums font-bold text-amber-300">
                  +{estimatedM.toFixed(8)} M
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] w-full rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-slate-950 text-xs font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-60"
              >
                <CreditCard className="w-4 h-4" />
                <span>{submitting ? 'Invoice yaratilmoqda...' : 'CLICK orqali to‘lash'}</span>
              </button>

              {missingSecrets && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-200 leading-relaxed">
                  <p className="font-semibold text-amber-100">
                    Real CLICK to‘lovini yoqish uchun server Secrets bo‘limiga quyidagilarni kiriting:
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-amber-200/90">
                    {missingSecrets.botToken ? '• BOT_TOKEN (@BotFather bot tokeni)\n' : ''}
                    {missingSecrets.providerToken
                      ? '• TELEGRAM_PAYMENT_PROVIDER_TOKEN (CLICK Terminal tokeni)'
                      : ''}
                  </p>
                </div>
              )}

              {pendingInvoice && (
                <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">CLICK Invoice tayyor</span>
                    <span className="font-mono tabular-nums text-amber-300 font-semibold">
                      {pendingInvoice.amountUzs.toLocaleString('en-US')} UZS
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={pendingInvoice.invoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Telegram’da to‘lash</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleCopyInvoice()}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
                    >
                      {copiedPayload ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPayload ? 'Nusxalandi' : 'Havola'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => void handleManualCheck()}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>Tekshirish</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form
              onSubmit={(e) => void handleDepositSubmit(e)}
              className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex flex-col gap-3"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-100">TRX tranzaksiya orqali so‘rov</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  1 TRX = 12.5 M. O‘tkazma TXID kodini kiriting — operator tasdiqlagach balansga qo‘shiladi.
                </p>
              </div>

              <input
                type="number"
                step="0.0001"
                value={depositTrx}
                onChange={(e) => setDepositTrx(e.target.value)}
                placeholder="Yuborilgan TRX miqdori (masalan: 1)"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />

              <input
                type="text"
                value={txid}
                onChange={(e) => setTxid(e.target.value)}
                placeholder="Tranzaksiya kodi (TXID / Hash)"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] w-full rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 text-xs font-bold transition-all disabled:opacity-60"
              >
                {submitting ? 'Yuborilmoqda...' : 'Tekshirishga yuborish'}
              </button>
            </form>
          )}
        </div>
      )}

      {mode === 'withdraw' && (
        <form
          onSubmit={(e) => void handleWithdrawSubmit(e)}
          className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex flex-col gap-3"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Kripto hamyonga yechish</h3>
            <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
              Minimal yechish: {minWithdraw.toFixed(8)} M
            </p>
          </div>

          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value)}
            aria-label="Tarmoqni tanlang"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
          >
            <option value="TRX (TRC20)">TRX (TRC20)</option>
            <option value="TON">TON Network</option>
            <option value="USDT (TRC20)">USDT (TRC20)</option>
          </select>

          <input
            type="text"
            value={wallet}
            onChange={(e) => setWallet(e.target.value)}
            placeholder="Hamyon manzilini kiriting..."
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />

          <input
            type="number"
            step="0.00000001"
            value={withdrawAmount}
            onChange={(e) => setWithdrawAmount(e.target.value)}
            placeholder="Miqdor (M-Coin)"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] w-full rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 text-xs font-bold transition-all disabled:opacity-60"
          >
            {submitting ? 'Yuborilmoqda...' : "So'rov yuborish"}
          </button>
        </form>
      )}

      {mode === 'rate' && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4">
            <h3 className="text-sm font-semibold text-slate-100">Jonli Kurslar</h3>
            <p className="text-sm font-bold font-mono tabular-nums text-sky-300 mt-1.5">
              1.00000000 M = {trxRate.toFixed(8)} TRX
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-400 mt-1">
              1,000 UZS (CLICK) = {uzsPer1000M.toFixed(8)} M
            </p>
          </div>

          <div className="rounded-2xl bg-slate-900/85 border border-sky-400/20 p-4 flex flex-col gap-2.5">
            <label htmlFor="rate-calc-input" className="text-sm font-semibold text-slate-100">
              Tezkor Kalkulyator
            </label>
            <input
              id="rate-calc-input"
              type="number"
              value={calcM}
              onChange={(e) => setCalcM(e.target.value)}
              placeholder="M-Coin miqdorini kiriting"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-400/25 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400"
            />
            <p className="text-xs text-slate-300">
              Natija:{' '}
              <strong className="font-mono tabular-nums text-amber-300">
                {(calcNumeric * trxRate).toFixed(8)} TRX
              </strong>
            </p>
          </div>
        </div>
      )}

      {transactions.length > 0 && (
        <div className="rounded-2xl bg-slate-900/85 border border-sky-400/15 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-300">
            So‘nggi amallar
          </div>
          <div className="divide-y divide-slate-800/70">
            {transactions.slice(0, 8).map((tx) => (
              <div key={tx.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-200">
                    {tx.type === 'click_deposit'
                      ? `CLICK · ${tx.amount_uzs.toLocaleString('en-US')} UZS`
                      : tx.type === 'withdraw'
                        ? `Yechish · ${tx.network}`
                        : 'Depozit · TRX'}
                  </p>
                  <p className="text-slate-500 font-mono truncate">{tx.wallet_or_txid}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono tabular-nums font-semibold text-amber-300">
                    {tx.type === 'withdraw' ? '-' : '+'}
                    {tx.amount_m.toFixed(8)} M
                  </p>
                  <p
                    className={`text-[11px] font-medium capitalize ${
                      tx.status === 'paid' ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {tx.status}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
