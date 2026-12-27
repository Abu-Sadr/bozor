import { SectionGuide } from '../../components/SectionGuide';
import React, { useMemo, useState } from 'react';
import { NumberInput } from '../../components/NumberInput';
import { IconCoins, IconShieldCheck } from '../../components/Icons';
import { getEffectiveCityIndustry } from '../../data/industries';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import {
  canRequestQardAlHasan,
  IJARA_CAPACITY_BONUS,
  IJARA_DURATION_ROUNDS,
  IJARA_RENT_PER_ROUND,
  previewMurabaha,
  previewSalam,
  QARD_MAX_AMOUNT
} from '../../engine/islamicBank';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

export const IslamicBankPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const lastError = useAppStore((s) => s.lastActionError);
  const clearActionError = useAppStore((s) => s.clearActionError);

  const takeMurabaha = useAppStore((s) => s.takeMurabaha);
  const takeMudarabaBusinessInvestment = useAppStore((s) => s.takeMudarabaBusinessInvestment);
  const investPersonalMudaraba = useAppStore((s) => s.investPersonalMudaraba);
  const withdrawPersonalMudaraba = useAppStore((s) => s.withdrawPersonalMudaraba);
  const takeQardAlHasan = useAppStore((s) => s.takeQardAlHasan);
  const takeIjara = useAppStore((s) => s.takeIjara);
  const takeSalam = useAppStore((s) => s.takeSalam);
  const pledgeRahn = useAppStore((s) => s.pledgeRahn);

  const [tab, setTab] = useState<'murabaha' | 'mudaraba' | 'qard' | 'ijara' | 'salam' | 'rahn' | 'compare'>('murabaha');
  const [murUnits, setMurUnits] = useState(1_000);
  const [murInstallments, setMurInstallments] = useState(3);
  const [mudBizAmount, setMudBizAmount] = useState(5_000_000);
  const [mudPersonalAmount, setMudPersonalAmount] = useState(500_000);
  const [qardAmount, setQardAmount] = useState(5_000_000);
  const [salamUnits, setSalamUnits] = useState(1_000);
  const [rahnUnits, setRahnUnits] = useState(200);

  const me = gameState?.players.find((p) => p.id === localPlayerId);
  const myFirm = gameState?.firms.find((f) => f.id === me?.firmId);
  const city = gameState
    ? getEffectiveCityIndustry(gameState.settings.cityId, gameState.settings.industryId ?? 'bakery')
    : getEffectiveCityIndustry('tashkent', 'bakery');
  const contractsAllowed = Boolean(
    gameState && (gameState.phase === 'business' || gameState.phase === 'consumer')
  );

  const murPreview = useMemo(() => {
    if (!gameState) return null;
    return previewMurabaha(murUnits, city.avc, murInstallments, gameState.policy);
  }, [gameState, murUnits, city.avc, murInstallments]);

  const salamPrev = useMemo(() => previewSalam(salamUnits, city.avc), [salamUnits, city.avc]);
  const qardCheck = myFirm ? canRequestQardAlHasan(myFirm) : null;

  const translateErr = (key: string | null) => {
    if (!key) return null;
    return t[key as keyof typeof t] ?? key;
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <IconCoins className="w-5 h-5 text-accent" />
            <span>{t.bank_title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-textSecondary">{t.bank_subtitle}</p>
          <div className="mt-2"><SectionGuide section="bank" /></div>
        </div>
        {gameState && (
          <div className="text-xs bg-surfaceAlt border border-border rounded-xl px-3 py-2">
            <div>{t.game_macro_treasury}: <strong>{formatUzsCompact(gameState.treasuryBalance, lang)}</strong></div>
            {myFirm && (
              <div>{t.game_firm_cash}: <strong>{formatUzsCompact(myFirm.cash, lang)}</strong></div>
            )}
          </div>
        )}
      </div>

      {!gameState && (
        <div className="bg-surface border border-border rounded-2xl p-4 text-sm text-textSecondary">
          {t.bank_no_active_game}
        </div>
      )}

      {lastError && (
        <div className="bg-surface border border-danger/60 rounded-xl p-3 text-xs text-danger flex items-center justify-between">
          <span>{translateErr(lastError)}</span>
          <button type="button" onClick={clearActionError} className="font-bold px-2">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {(
          [
            { id: 'murabaha', label: t.bank_tab_murabaha },
            { id: 'mudaraba', label: t.bank_tab_mudaraba },
            { id: 'qard', label: t.bank_tab_qard },
            { id: 'ijara', label: t.bank_tab_ijara },
            { id: 'salam', label: t.bank_tab_salam },
            { id: 'rahn', label: t.bank_tab_rahn },
            { id: 'compare', label: t.bank_tab_compare }
          ] as const
        ).map((item) => (
          <button
            key={item.id} data-game-guide={`bank-${item.id}`}
            type="button"
            onClick={() => setTab(item.id)}
            className={`touch-target px-2.5 py-2 rounded-xl border text-xs font-semibold ${
              tab === item.id
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surface text-textPrimary border-border hover:border-accent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'murabaha' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-4 space-y-4">
            <label className="block text-xs font-medium text-textSecondary">
              {t.bank_mur_units}: <strong className="text-textPrimary">{murUnits} {t.common_units}</strong>
              <input type="range" min={200} max={4_000} step={200} value={murUnits} onChange={(e) => setMurUnits(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
            </label>
            <label className="block text-xs font-medium text-textSecondary">
              {t.bank_mur_installments}: <strong className="text-textPrimary">{murInstallments}</strong>
              <input type="range" min={1} max={6} step={1} value={murInstallments} onChange={(e) => setMurInstallments(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
            </label>
            {murPreview && (
              <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-2 text-xs">
                <div className="flex justify-between"><span>{t.bank_mur_supplier_cost}</span><strong>{formatUzs(murPreview.supplierCost, lang)}</strong></div>
                <div className="flex justify-between"><span>{t.bank_mur_markup}</span><strong>+{formatUzs(murPreview.bankMarkup, lang)}</strong></div>
                <div className="flex justify-between border-t border-border pt-1.5 text-sm"><span className="font-semibold">{t.bank_mur_total}</span><strong className="text-accent">{formatUzs(murPreview.totalAmount, lang)}</strong></div>
                <div className="flex flex-wrap gap-1.5">
                  {murPreview.schedule.map((amt, idx) => (
                    <span key={idx} className="px-2 py-1 rounded bg-surface border border-border">#{idx + 1}: {formatUzsCompact(amt, lang)}</span>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-textSecondary">{t.bank_mur_ownership_note}</p>
            <button type="button" disabled={!contractsAllowed || !myFirm || myFirm.status !== 'active'} onClick={() => { if (takeMurabaha(murUnits, murInstallments)) playSfx('coin', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_mur_btn}</button>
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_mur_why}</p>
          </div>
        </div>
      )}

      {tab === 'mudaraba' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
              <h2 className="font-bold text-sm">{t.bank_mud_biz_title}</h2>
              <p className="text-xs text-textSecondary">{t.bank_mud_biz_desc}</p>
              <label className="block text-xs font-medium text-textSecondary">
                {t.bank_mud_biz_amount}: <strong className="text-textPrimary">{formatUzs(mudBizAmount, lang)}</strong>
                <input type="range" min={2_000_000} max={20_000_000} step={1_000_000} value={mudBizAmount} onChange={(e) => setMudBizAmount(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
              </label>
              <button type="button" disabled={!contractsAllowed || !myFirm || myFirm.status !== 'active'} onClick={() => { if (takeMudarabaBusinessInvestment(mudBizAmount)) playSfx('coin', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_mud_biz_btn}</button>
            </div>
            <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
              <h2 className="font-bold text-sm">{t.bank_mud_acc_title}</h2>
              <p className="text-xs text-textSecondary">{t.bank_mud_acc_desc}</p>
              {me && <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border text-xs flex justify-between"><span>{t.bank_mud_acc_balance}:</span><strong className="text-accent">{formatUzs(me.mudarabaFundBalance, lang)}</strong></div>}
              <label className="block text-xs font-medium text-textSecondary">
                {t.bank_mud_acc_amount}: <strong className="text-textPrimary">{formatUzs(mudPersonalAmount, lang)}</strong>
                <input type="range" min={100_000} max={5_000_000} step={100_000} value={mudPersonalAmount} onChange={(e) => setMudPersonalAmount(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={!contractsAllowed || !me} onClick={() => { if (investPersonalMudaraba(mudPersonalAmount)) playSfx('coin', sfxEnabled); }} className="touch-target px-3 py-2 rounded-xl bg-accent text-accentText text-xs sm:text-sm font-semibold disabled:opacity-40">{t.bank_mud_acc_invest_btn}</button>
                <button type="button" disabled={!contractsAllowed || !me || me.mudarabaFundBalance <= 0} onClick={() => { if (withdrawPersonalMudaraba(mudPersonalAmount)) playSfx('confirm', sfxEnabled); }} className="touch-target px-3 py-2 rounded-xl border border-border bg-surfaceAlt text-xs sm:text-sm font-semibold disabled:opacity-40">{t.bank_mud_acc_withdraw_btn}</button>
              </div>
            </div>
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_mud_why}</p>
          </div>
        </div>
      )}

      {tab === 'qard' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-4 space-y-4">
            <h2 className="font-bold text-sm">{t.bank_qard_title}</h2>
            <p className="text-xs text-textSecondary">{t.bank_qard_desc}</p>
            <label className="block text-xs font-medium text-textSecondary">
              {t.bank_qard_amount}: <strong className="text-textPrimary">{formatUzs(qardAmount, lang)}</strong>
              <input type="range" min={1_000_000} max={QARD_MAX_AMOUNT} step={500_000} value={qardAmount} onChange={(e) => setQardAmount(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
            </label>
            {qardCheck && !qardCheck.allowed && <div className="p-2.5 rounded-xl bg-surfaceAlt border border-warning/50 text-xs text-warning">{translateErr(qardCheck.reasonKey)}</div>}
            <button type="button" disabled={!contractsAllowed || !qardCheck?.allowed} onClick={() => { if (takeQardAlHasan(qardAmount)) playSfx('coin', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_qard_btn}</button>
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_qard_why}</p>
          </div>
        </div>
      )}

      {tab === 'ijara' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-4 space-y-4">
            <h2 className="font-bold text-sm">{t.bank_tab_ijara}</h2>
            <p className="text-xs text-textSecondary">{t.bank_ijara_desc}</p>
            <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1">
              <div>+{IJARA_CAPACITY_BONUS} {t.common_units} ({IJARA_DURATION_ROUNDS} {t.common_round})</div>
              <div><strong>{formatUzs(IJARA_RENT_PER_ROUND, lang)}</strong> / {t.common_round}</div>
            </div>
            <button type="button" disabled={!contractsAllowed || !myFirm || myFirm.status !== 'active'} onClick={() => { if (takeIjara()) playSfx('confirm', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_ijara_btn}</button>
            {(myFirm?.ijaraContracts?.length ?? 0) > 0 && (
              <div className="text-xs space-y-1 pt-2 border-t border-border">
                <div className="font-bold">{t.bank_ijara_active}:</div>
                {myFirm!.ijaraContracts!.map((ij) => (
                  <div key={ij.id}>+{ij.capacityBonus} {t.common_units} · {ij.roundsRemaining} {t.common_round}</div>
                ))}
              </div>
            )}
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_ijara_why}</p>
          </div>
        </div>
      )}

      {tab === 'salam' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-4 space-y-4">
            <h2 className="font-bold text-sm">{t.bank_tab_salam}</h2>
            <p className="text-xs text-textSecondary">{t.bank_salam_desc}</p>
            <label className="block text-xs font-medium text-textSecondary">
              {t.bank_salam_units}: <strong className="text-textPrimary">{salamUnits} {t.common_units}</strong>
              <input type="range" min={200} max={4_000} step={200} value={salamUnits} onChange={(e) => setSalamUnits(Number(e.target.value))} className="w-full mt-1.5 accent-teal-600" />
            </label>
            <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1">
              <div className="flex justify-between"><span>{t.bank_salam_price}:</span><strong>{formatUzs(salamPrev.unitPrice, lang)}</strong></div>
              <div className="flex justify-between"><span>{t.bank_salam_total}:</span><strong className="text-accent">{formatUzs(salamPrev.prepaidAmount, lang)}</strong></div>
            </div>
            <button type="button" disabled={!contractsAllowed || !myFirm || myFirm.cash < salamPrev.prepaidAmount} onClick={() => { if (takeSalam(salamUnits)) playSfx('coin', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_salam_btn}</button>
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_salam_why}</p>
          </div>
        </div>
      )}

      {tab === 'rahn' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-4 space-y-4">
            <h2 className="font-bold text-sm">{t.bank_tab_rahn}</h2>
            <p className="text-xs text-textSecondary">{t.bank_rahn_desc}</p>
            <label className="block text-xs font-medium text-textSecondary">
              {t.bank_rahn_units} ({t.game_inventory}: {myFirm?.inventory ?? 0})
              <NumberInput min={1} max={Math.max(1, myFirm?.inventory ?? 1)} value={rahnUnits} onValueChange={setRahnUnits} className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm" />
            </label>
            <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs flex justify-between">
              <span>{t.bank_rahn_value}:</span>
              <strong>{formatUzs(Math.round(rahnUnits * city.avc * 0.8), lang)}</strong>
            </div>
            <button type="button" disabled={!contractsAllowed || !myFirm || myFirm.inventory < rahnUnits} onClick={() => { if (pledgeRahn(rahnUnits)) playSfx('confirm', sfxEnabled); }} className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40">{t.bank_rahn_btn}</button>
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-2 h-fit">
            <div className="font-bold text-sm text-accent flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.bank_why_halal}</span></div>
            <p className="text-xs text-textSecondary leading-relaxed">{t.bank_rahn_why}</p>
          </div>
        </div>
      )}

      {tab === 'compare' && (
        <div className="bg-surface border border-border rounded-2xl p-4 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-border text-textSecondary">
                <th className="py-2.5 pr-3">{t.bank_cmp_col_tool}</th>
                <th className="py-2.5 pr-3">{t.bank_cmp_col_risk}</th>
                <th className="py-2.5 pr-3">{t.bank_cmp_col_cost}</th>
                <th className="py-2.5">{t.bank_cmp_col_bep}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_murabaha}</td>
                <td className="py-3 pr-3">{t.bank_cmp_mur_risk}</td>
                <td className="py-3 pr-3">{murPreview ? `${formatUzs(murPreview.bankMarkup, lang)} (${murPreview.units} ${t.common_units})` : `${formatUzs(gameState?.policy.murabahaMarkupPerUnit ?? 300, lang)} / ${t.common_units}`}</td>
                <td className="py-3">{t.bank_cmp_mur_bep}</td>
              </tr>
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_mudaraba}</td>
                <td className="py-3 pr-3">{t.bank_cmp_mud_risk}</td>
                <td className="py-3 pr-3">{t.bank_cmp_mud_cost}</td>
                <td className="py-3">{t.bank_cmp_mud_bep}</td>
              </tr>
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_qard}</td>
                <td className="py-3 pr-3">{t.bank_cmp_qard_risk}</td>
                <td className="py-3 pr-3">{t.bank_cmp_qard_cost}</td>
                <td className="py-3">{t.bank_cmp_qard_bep}</td>
              </tr>
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_ijara}</td>
                <td className="py-3 pr-3">{t.bank_cmp_ijara_risk}</td>
                <td className="py-3 pr-3">{t.bank_cmp_ijara_cost}</td>
                <td className="py-3">{t.bank_cmp_ijara_bep}</td>
              </tr>
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_salam}</td>
                <td className="py-3 pr-3">{t.bank_cmp_salam_risk}</td>
                <td className="py-3 pr-3">{t.bank_cmp_salam_cost}</td>
                <td className="py-3">{t.bank_cmp_salam_bep}</td>
              </tr>
              <tr>
                <td className="py-3 pr-3 font-bold text-accent">{t.bank_tab_rahn}</td>
                <td className="py-3 pr-3">{t.bank_cmp_rahn_risk}</td>
                <td className="py-3 pr-3">{t.bank_cmp_rahn_cost}</td>
                <td className="py-3">{t.bank_cmp_rahn_bep}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};