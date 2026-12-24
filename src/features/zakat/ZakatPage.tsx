import React, { useEffect, useMemo, useState } from 'react';
import { IconCoins, IconShieldCheck } from '../../components/Icons';
import { getEffectiveCityIndustry } from '../../data/industries';
import { formatUzs } from '../../engine/format';
import { calculateZakat } from '../../engine/islamicBank';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

export const ZakatPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const payZakat = useAppStore((s) => s.payZakat);

  const me = gameState?.players.find((p) => p.id === localPlayerId);
  const myFirm = gameState?.firms.find((f) => f.id === me?.firmId);
  const effCity = gameState
    ? getEffectiveCityIndustry(gameState.settings.cityId, gameState.settings.industryId ?? 'bakery')
    : null;

  const [bizCash, setBizCash] = useState(myFirm?.cash ?? 50_000_000);
  const [invVal, setInvVal] = useState(
    myFirm && effCity ? Math.round(myFirm.inventory * effCity.avc) : 0
  );
  const [personalCash, setPersonalCash] = useState(me?.personalCash ?? 5_000_000);
  const [mudarabaBal, setMudarabaBal] = useState(me?.mudarabaFundBalance ?? 0);
  const [payables, setPayables] = useState(0);
  const [nisab, setNisab] = useState(85_000_000);
  const [hawl, setHawl] = useState(true);
  const [paidToast, setPaidToast] = useState(false);

  useEffect(() => {
    if (!me || !myFirm || !effCity) return;
    setBizCash(myFirm.cash);
    setInvVal(Math.round(myFirm.inventory * effCity.avc));
    setPersonalCash(me.personalCash);
    setMudarabaBal(me.mudarabaFundBalance);
    const murDue = myFirm.murabahaContracts.reduce((s, m) => s + Math.max(0, m.remainingAmount), 0);
    const qardDue = myFirm.qardContracts.reduce((s, q) => s + (q.active ? Math.max(0, q.remainingAmount) : 0), 0);
    setPayables(murDue + qardDue);
  }, [me?.id, myFirm?.cash, myFirm?.inventory, me?.personalCash, me?.mudarabaFundBalance]);

  const result = useMemo(
    () =>
      calculateZakat({
        businessCash: bizCash,
        inventoryValue: invVal,
        personalCash,
        mudarabaBalance: mudarabaBal,
        shortTermPayables: payables,
        nisabUzs: nisab,
        hawlCompleted: hawl
      }),
    [bizCash, invVal, personalCash, mudarabaBal, payables, nisab, hawl]
  );

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="bg-surface border border-border rounded-2xl p-5 space-y-2">
        <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
          <IconCoins className="w-5 h-5 text-accent" />
          <span>{t.zakat_title}</span>
        </h1>
        <div className="p-3 rounded-xl bg-surfaceAlt border border-warning/50 text-xs flex items-center gap-2">
          <IconShieldCheck className="w-4 h-4 text-warning shrink-0" />
          <span>{t.zakat_disclaimer}</span>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="block text-textSecondary">
          {t.zakat_biz_cash}
          <input
            type="number"
            min={0}
            value={bizCash}
            onChange={(e) => setBizCash(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="block text-textSecondary">
          {t.zakat_inv_val}
          <input
            type="number"
            min={0}
            value={invVal}
            onChange={(e) => setInvVal(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="block text-textSecondary">
          {t.zakat_personal_cash}
          <input
            type="number"
            min={0}
            value={personalCash}
            onChange={(e) => setPersonalCash(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="block text-textSecondary">
          {t.zakat_mudaraba}
          <input
            type="number"
            min={0}
            value={mudarabaBal}
            onChange={(e) => setMudarabaBal(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="block text-textSecondary">
          {t.zakat_payables}
          <input
            type="number"
            min={0}
            value={payables}
            onChange={(e) => setPayables(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="block text-textSecondary">
          {t.zakat_nisab}
          <input
            type="number"
            min={1}
            value={nisab}
            onChange={(e) => setNisab(Number(e.target.value))}
            className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
          />
        </label>
        <label className="sm:col-span-2 flex items-center gap-2 min-h-[44px] cursor-pointer text-textPrimary font-medium">
          <input
            type="checkbox"
            checked={hawl}
            onChange={(e) => setHawl(e.target.checked)}
            className="w-4 h-4 accent-teal-600"
          />
          <span>{t.zakat_hawl}</span>
        </label>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
        <div className="flex justify-between text-sm">
          <span className="text-textSecondary">{t.zakat_net_wealth}:</span>
          <strong>{formatUzs(result.netZakatableWealth, lang)}</strong>
        </div>
        <div className="flex justify-between text-base border-t border-border pt-3">
          <span className="font-bold">{t.zakat_due}:</span>
          <strong className="text-accent">{formatUzs(result.zakatDue, lang)}</strong>
        </div>

        {me && result.zakatDue > 0 && (
          <button
            type="button"
            disabled={me.personalCash < result.zakatDue}
            onClick={() => {
              if (payZakat(result.zakatDue)) {
                playSfx('coin', sfxEnabled);
                setPaidToast(true);
              }
            }}
            className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-bold text-sm disabled:opacity-40"
          >
            {t.zakat_pay_btn}
          </button>
        )}
        {paidToast && <p className="text-xs font-semibold text-success">{t.zakat_paid_ok}</p>}
      </div>
    </div>
  );
};