import { SectionGuide } from '../../components/SectionGuide';
import React, { useEffect, useState } from 'react';
import { NumberInput } from '../../components/NumberInput';
import { IconScale } from '../../components/Icons';
import { createDefaultPolicy } from '../../engine/bots';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

export const MayorPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);

  const castElectionVote = useAppStore((s) => s.castElectionVote);
  const saveMayorPolicyForNextRound = useAppStore((s) => s.saveMayorPolicyForNextRound);

  const policy = gameState?.policy ?? createDefaultPolicy('neoclassic');
  const me = gameState?.players.find((p) => p.id === localPlayerId);
  const onlineMode = useAppStore((s) => s.onlineMode);
  const isMayor = Boolean(gameState && me && gameState.currentMayorPlayerId === me.id);

  const [taxPct, setTaxPct] = useState(Math.round(policy.profitTaxRate * 100));
  const [salesTaxPct, setSalesTaxPct] = useState(Math.round((policy.salesTaxRate ?? 0) * 100));
  const [ceilingEnabled, setCeilingEnabled] = useState(policy.priceCeilingEnabled);
  const [ceilingVal, setCeilingVal] = useState(policy.priceCeiling ?? 5_500);
  const [subsidyVal, setSubsidyVal] = useState(policy.residentSubsidy);
  const [murMarkup, setMurMarkup] = useState(policy.murabahaMarkupPerUnit);
  const [mudBankPct, setMudBankPct] = useState(Math.round(policy.mudarabaBankShare * 100));
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setTaxPct(Math.round(policy.profitTaxRate * 100));
    setSalesTaxPct(Math.round((policy.salesTaxRate ?? 0) * 100));
    setCeilingEnabled(policy.priceCeilingEnabled);
    setCeilingVal(policy.priceCeiling ?? 5_500);
    setSubsidyVal(policy.residentSubsidy);
    setMurMarkup(policy.murabahaMarkupPerUnit);
    setMudBankPct(Math.round(policy.mudarabaBankShare * 100));
    setSavedNotice(false);
  }, [
    policy.profitTaxRate,
    policy.salesTaxRate,
    policy.priceCeilingEnabled,
    policy.priceCeiling,
    policy.residentSubsidy,
    policy.murabahaMarkupPerUnit,
    policy.mudarabaBankShare
  ]);

  const election = gameState?.electionState;

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="bg-surface border border-border rounded-2xl p-5 space-y-2">
        <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
          <IconScale className="w-5 h-5 text-accent" />
          <span>{t.mayor_title}</span>
        </h1>
        <p className="text-xs sm:text-sm text-textSecondary">{t.mayor_stage2_notice}</p>
        {onlineMode && isMayor && <SectionGuide section="mayor" exclude={election?.status === 'voting' ? [] : ['mayor-election']} />}
      </div>

      {election && (
        <div data-game-guide="mayor-election" className="bg-surface border border-accent rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-accent">{t.mayor_elections_title}</h2>
            <span className="text-xs text-textSecondary">{t.common_round} {election.round}</span>
          </div>

          {election.status === 'voting' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {election.candidates.map((cand) => {
                const voted = me && election.humanVotes[me.id] === cand.playerId;
                return (
                  <div
                    key={cand.playerId}
                    className={`p-3.5 rounded-xl border space-y-2 text-xs ${
                      voted ? 'border-accent bg-surfaceAlt ring-2 ring-accent/20' : 'border-border bg-surfaceAlt'
                    }`}
                  >
                    <div className="font-bold text-sm flex justify-between">
                      <span>{cand.name}</span>
                      <span>{Math.round(cand.proposedTaxRate * 100)}% tax</span>
                    </div>
                    <p className="text-textSecondary">{lang === 'uz' ? cand.programUz : cand.programRu}</p>
                    <div>{t.game_subsidy_short}: <strong>{formatUzs(cand.proposedSubsidy, lang)}</strong></div>
                    <button
                      type="button"
                      disabled={!me || me.isBot}
                      onClick={() => {
                        playSfx('click', sfxEnabled);
                        castElectionVote(cand.playerId);
                      }}
                      className="w-full touch-target px-3 rounded-lg bg-accent text-accentText font-semibold disabled:opacity-50"
                    >
                      {voted ? t.mayor_voted_badge : t.mayor_vote_btn}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-sm font-semibold">
              {t.mayor_winner_banner}:{' '}
              {election.candidates.find((c) => c.playerId === election.winnerPlayerId)?.name ?? '—'}
            </div>
          )}
        </div>
      )}

      <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
        <h2 data-game-guide="mayor-policy" className="font-bold text-sm">{t.mayor_current_policy}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.lobby_ruler_preset}</span>
            <strong>{t[`ruler_${policy.rulerPreset}`]}</strong>
          </div>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.game_tax_short}</span>
            <strong>{Math.round(policy.profitTaxRate * 100)}%</strong>
          </div>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.game_sales_tax_short}</span>
            <strong>{Math.round((policy.salesTaxRate ?? 0) * 100)}%</strong>
          </div>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.game_ceiling_short}</span>
            <strong>
              {policy.priceCeilingEnabled && policy.priceCeiling
                ? formatUzs(policy.priceCeiling, lang)
                : t.game_ceiling_none}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.game_subsidy_short}</span>
            <strong>{formatUzs(policy.residentSubsidy, lang)}</strong>
          </div>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
        <h2 data-game-guide="mayor-controls" className="font-bold text-sm">{t.mayor_cabinet_title}</h2>
        {!isMayor ? (
          <p className="text-xs text-textSecondary">{t.mayor_no_authority}</p>
        ) : (
          <div className="space-y-3 text-xs">
            <label className="block">
              {t.game_tax_short} (±10 p.p.): <strong>{taxPct}%</strong>
              <input type="range" min={0} max={60} step={1} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} className="w-full mt-1 accent-teal-600" />
            </label>

            <label className="block">
              {t.mayor_sales_tax_label}: <strong>{salesTaxPct}%</strong>
              <input type="range" min={0} max={15} step={1} value={salesTaxPct} onChange={(e) => setSalesTaxPct(Number(e.target.value))} className="w-full mt-1 accent-teal-600" />
            </label>

            <label className="block">
              {t.game_subsidy_short}: <strong>{formatUzs(subsidyVal, lang)}</strong>
              <input type="range" min={0} max={500_000} step={25_000} value={subsidyVal} onChange={(e) => setSubsidyVal(Number(e.target.value))} className="w-full mt-1 accent-teal-600" />
            </label>

            <label className="flex items-center gap-2 min-h-[44px]">
              <input type="checkbox" checked={ceilingEnabled} onChange={(e) => setCeilingEnabled(e.target.checked)} className="w-4 h-4 accent-teal-600" />
              <span>{t.game_ceiling_short}</span>
            </label>

            {ceilingEnabled && (
              <label className="block">
                {t.game_ceiling_short}: <strong>{formatUzs(ceilingVal, lang)}</strong>
                <input type="range" min={2_000} max={30_000} step={200} value={ceilingVal} onChange={(e) => setCeilingVal(Number(e.target.value))} className="w-full mt-1 accent-teal-600" />
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                {t.bank_mur_markup}
                <NumberInput min={0} max={2_000} step={50} value={murMarkup} onValueChange={setMurMarkup} className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt" />
              </label>
              <label className="block">
                {t.bank_tab_mudaraba} (Bank %)
                <NumberInput min={10} max={70} step={5} value={mudBankPct} onValueChange={setMudBankPct} className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt" />
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                playSfx('confirm', sfxEnabled);
                saveMayorPolicyForNextRound({
                  profitTaxRate: taxPct / 100,
                  salesTaxRate: salesTaxPct / 100,
                  priceCeilingEnabled: ceilingEnabled,
                  priceCeiling: ceilingEnabled ? ceilingVal : null,
                  residentSubsidy: subsidyVal,
                  murabahaMarkupPerUnit: murMarkup,
                  mudarabaBankShare: mudBankPct / 100
                });
                setSavedNotice(true);
              }}
              data-game-guide="mayor-apply" className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent text-accentText font-bold text-sm"
            >
              {t.mayor_apply_next_round}
            </button>
            {savedNotice && <p className="text-success font-semibold">{t.mayor_saved_next_round}</p>}
          </div>
        )}
      </div>

      {(gameState?.mayorHistory?.length ?? 0) > 0 && (
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
          <h2 className="font-bold text-sm">{t.mayor_term_report_title}</h2>
          {gameState!.mayorHistory!.map((rep, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1.5">
              <div className="font-bold">{rep.mayorName} ({t.common_round} {rep.termStartRound}–{rep.termEndRound})</div>
              {rep.conflictFirmId && <div className="text-warning">{t.mayor_conflict_notice}</div>}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>{t.game_macro_gdp}: {formatUzsCompact(rep.gdpBefore, lang)} → {formatUzsCompact(rep.gdpAfter, lang)}</div>
                <div>{t.game_macro_cpi}: {rep.cpiBefore.toFixed(2)} → {rep.cpiAfter.toFixed(2)}</div>
                <div>{t.game_macro_gini}: {rep.giniBefore} → {rep.giniAfter}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2 text-xs text-textSecondary">
        <p>{t.mayor_ceiling_fiqh_note}</p>
        <p className="pt-2 border-t border-border">{t.mayor_constraints_note}</p>
      </div>
    </div>
  );
};