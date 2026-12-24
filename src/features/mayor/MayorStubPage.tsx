import React from 'react';
import { IconScale } from '../../components/Icons';
import { createDefaultPolicy } from '../../engine/bots';
import { formatUzs } from '../../engine/format';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';

export const MayorStubPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const policy = gameState?.policy ?? createDefaultPolicy('neoclassic');

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="bg-surface border border-border rounded-2xl p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <IconScale className="w-5 h-5 text-accent" />
            <span>{t.mayor_title}</span>
          </h1>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-surfaceAlt border border-border text-accent">
            {t.common_stage2_badge}
          </span>
        </div>
        <p className="text-xs sm:text-sm text-textSecondary">{t.mayor_stage2_notice}</p>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
        <h2 className="font-bold text-sm">{t.mayor_current_policy}</h2>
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
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.bank_mur_markup}</span>
            <strong>{formatUzs(policy.murabahaMarkupPerUnit, lang)} / {t.common_units}</strong>
          </div>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border flex justify-between">
            <span className="text-textSecondary">{t.bank_tab_mudaraba}</span>
            <strong>{Math.round((1 - policy.mudarabaBankShare) * 100)} / {Math.round(policy.mudarabaBankShare * 100)}</strong>
          </div>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2 text-xs text-textSecondary">
        <p>{t.mayor_ceiling_fiqh_note}</p>
        <p className="pt-2 border-t border-border">{t.mayor_constraints_note}</p>
      </div>
    </div>
  );
};