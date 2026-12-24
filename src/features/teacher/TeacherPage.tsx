import React, { useState } from 'react';
import { IconChartBar } from '../../components/Icons';
import { exportRoomReportsToCsv } from '../../engine/accounting';
import { formatUzsCompact } from '../../engine/format';
import type { MarketEvent } from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

export const TeacherPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const toggleTeacherPause = useAppStore((s) => s.toggleTeacherPause);
  const injectTeacherShock = useAppStore((s) => s.injectTeacherShock);

  const [shockKind, setShockKind] = useState<'raw_cost_surge' | 'demand_boom' | 'demand_slump'>('raw_cost_surge');

  const handleDownloadCsv = () => {
    if (!gameState) return;
    playSfx('confirm', sfxEnabled);
    const csv = exportRoomReportsToCsv(gameState);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `bozor_${gameState.settings.roomCode}_report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleInjectShock = () => {
    if (!gameState) return;
    playSfx('alert', sfxEnabled);
    const nextRound = gameState.currentRound + 1;
    const map: Record<typeof shockKind, MarketEvent> = {
      raw_cost_surge: {
        id: `teach_raw_${nextRound}`,
        round: nextRound,
        kind: 'raw_cost_surge',
        costMultiplier: 1.4,
        demandMultiplier: 1.0,
        titleRu: 'Шок преподавателя: стоимость сырья +40%!',
        titleUz: "O'qituvchi shoki: xomashyo narxi +40%!" // TODO: проверить носителем
      },
      demand_boom: {
        id: `teach_boom_${nextRound}`,
        round: nextRound,
        kind: 'demand_boom',
        costMultiplier: 1.0,
        demandMultiplier: 1.4,
        titleRu: 'Шок преподавателя: всплеск спроса +40%!',
        titleUz: "O'qituvchi shoki: talab +40% ga oshdi!" // TODO: проверить носителем
      },
      demand_slump: {
        id: `teach_slump_${nextRound}`,
        round: nextRound,
        kind: 'demand_slump',
        costMultiplier: 1.0,
        demandMultiplier: 0.7,
        titleRu: 'Шок преподавателя: спад спроса -30%!',
        titleUz: "O'qituvchi shoki: talab -30% ga tushdi!" // TODO: проверить носителем
      }
    };
    injectTeacherShock(map[shockKind]);
  };

  if (!gameState) {
    return (
      <div className="bg-surface border border-border rounded-2xl p-6 text-center text-sm text-textSecondary">
        {t.game_no_room}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <IconChartBar className="w-5 h-5 text-accent" />
            <span>{t.teach_title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-textSecondary">{t.teach_subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              playSfx('click', sfxEnabled);
              toggleTeacherPause();
            }}
            className={`touch-target px-4 py-2 rounded-xl border text-xs font-bold ${
              gameState.isPaused
                ? 'border-warning bg-surfaceAlt text-warning'
                : 'border-border bg-surfaceAlt hover:border-accent'
            }`}
          >
            {gameState.isPaused ? t.teach_resume_btn : t.teach_pause_btn}
          </button>
          <button
            type="button"
            disabled={gameState.reports.length === 0}
            onClick={handleDownloadCsv}
            className="touch-target px-4 py-2 rounded-xl bg-accent text-accentText text-xs font-bold disabled:opacity-40"
          >
            {t.teach_csv_btn}
          </button>
        </div>
      </div>

      {/* Shock Control */}
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <h2 className="font-bold text-sm">{t.teach_shock_title}</h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={shockKind}
            onChange={(e) => setShockKind(e.target.value as typeof shockKind)}
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm"
          >
            <option value="raw_cost_surge">Raw Cost +40%</option>
            <option value="demand_boom">Demand Boom +40%</option>
            <option value="demand_slump">Demand Slump -30%</option>
          </select>
          <button
            type="button"
            onClick={handleInjectShock}
            className="touch-target px-4 rounded-xl bg-accent text-accentText text-xs font-bold"
          >
            {t.teach_shock_apply}
          </button>
          {gameState.pendingTeacherEvent && (
            <button
              type="button"
              onClick={() => injectTeacherShock(null)}
              className="touch-target px-4 rounded-xl border border-border bg-surfaceAlt text-xs font-semibold"
            >
              {t.teach_shock_clear}
            </button>
          )}
        </div>
        {gameState.pendingTeacherEvent && (
          <div className="p-2.5 rounded-xl bg-surfaceAlt border border-warning/50 text-xs text-warning">
            {t.teach_shock_pending}:{' '}
            {lang === 'uz'
              ? gameState.pendingTeacherEvent.titleUz
              : gameState.pendingTeacherEvent.titleRu}
          </div>
        )}
      </div>

      {/* Summary Table */}
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-3 overflow-x-auto">
        <h2 className="font-bold text-sm">{t.teach_summary_title}</h2>
        <table className="w-full text-left border-collapse text-xs min-w-[560px]">
          <thead>
            <tr className="border-b border-border text-textSecondary">
              <th className="py-2 pr-3">{t.common_round}</th>
              <th className="py-2 pr-3">{t.game_macro_gdp}</th>
              <th className="py-2 pr-3">{t.game_macro_cpi}</th>
              <th className="py-2 pr-3">{t.game_macro_gini}</th>
              <th className="py-2 pr-3">{t.game_macro_hhi}</th>
              <th className="py-2 pr-3">{t.game_macro_treasury}</th>
              <th className="py-2">{t.game_macro_shortage}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {gameState.reports.map((rep) => (
              <tr key={rep.round}>
                <td className="py-2.5 pr-3 font-bold">#{rep.round}</td>
                <td className="py-2.5 pr-3">{formatUzsCompact(rep.macro.gdp, lang)}</td>
                <td className="py-2.5 pr-3">{rep.macro.priceIndex.toFixed(2)}</td>
                <td className="py-2.5 pr-3">{rep.macro.giniWealth}</td>
                <td className="py-2.5 pr-3">{rep.macro.hhi}</td>
                <td className="py-2.5 pr-3">{formatUzsCompact(rep.macro.treasuryBalance, lang)}</td>
                <td className="py-2.5">{rep.macro.visibleShortageUnits} {t.common_units}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};