import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { NumberInput } from '../../components/NumberInput';
import { IconChartBar, IconDomeBuilding } from '../../components/Icons';
import { CITY_LIST } from '../../data/cities';
import {
  calculateBreakeven,
  calculateElasticitySandbox,
  calculateExamCompoundFormula,
  calculateGrowthAndInflation
} from '../../engine/calculators';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import { isRoundTimerExpired } from '../../engine/timer';
import type { CityId } from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

const EconomicsLibrary = React.lazy(() =>
  import('./EconomicsLibrary').then((module) => ({ default: module.EconomicsLibrary }))
);

export const SandboxPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const draft = useAppStore((s) => s.sandboxDraft);
  const setSandboxDraft = useAppStore((s) => s.setSandboxDraft);
  const applySandboxToTurn = useAppStore((s) => s.applySandboxToTurn);
  const gameState = useAppStore((s) => s.gameState);
  const setRoute = useAppStore((s) => s.setRoute);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);

  const [tab, setTab] = useState<'be' | 'el' | 'growth' | 'library'>('be');
  const [targetProfit, setTargetProfit] = useState(3_000_000);
  const [newPrice, setNewPrice] = useState(Math.round(draft.price * 1.15));
  const [cap0, setCap0] = useState(50_000_000);
  const [reinvestPct, setReinvestPct] = useState(8);
  const [inflationPct, setInflationPct] = useState(4);
  const [periods, setPeriods] = useState(12);
  const [examOpen, setExamOpen] = useState(false);

  const [examPrincipal, setExamPrincipal] = useState(10_000_000);
  const [examRate, setExamRate] = useState(18);
  const [examFreq, setExamFreq] = useState(12);
  const [examYears, setExamYears] = useState(3);

  const [toast, setToast] = useState(false);

  const canApplyToTurn = Boolean(
    gameState &&
      (gameState.phase === 'business' || gameState.phase === 'consumer') &&
      !gameState.isPaused &&
      !isRoundTimerExpired(gameState.phaseDeadlineMs)
  );

  const be = useMemo(
    () =>
      calculateBreakeven(
        draft.fixedCost,
        draft.avc,
        draft.price,
        draft.quantity,
        targetProfit
      ),
    [draft.fixedCost, draft.avc, draft.price, draft.quantity, targetProfit]
  );

  const plannedPreTaxProfit = useMemo(
    () => draft.quantity * (draft.price - draft.avc) - draft.fixedCost,
    [draft.quantity, draft.price, draft.avc, draft.fixedCost]
  );

  const el = useMemo(
    () =>
      calculateElasticitySandbox(
        draft.cityId,
        draft.price,
        newPrice,
        draft.advertising,
        gameState?.settings.firmCount ?? 6
      ),
    [draft.cityId, draft.price, newPrice, draft.advertising, gameState?.settings.firmCount]
  );

  const growthPoints = useMemo(
    () => calculateGrowthAndInflation(cap0, reinvestPct, inflationPct, periods),
    [cap0, reinvestPct, inflationPct, periods]
  );

  const examResult = useMemo(
    () => calculateExamCompoundFormula(examPrincipal, examRate, examFreq, examYears),
    [examPrincipal, examRate, examFreq, examYears]
  );

  const cityName = (id: CityId) => t[`city_${id}`];

  const handleApply = () => {
    if (!canApplyToTurn) return;
    playSfx('confirm', sfxEnabled);
    applySandboxToTurn(
      tab === 'el' ? newPrice : draft.price,
      draft.quantity,
      draft.advertising
    );
    setToast(true);
    setTimeout(() => setToast(false), 3500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface border border-border rounded-2xl p-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <IconChartBar className="w-5 h-5 text-accent" />
            <span>{t.sb_title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-textSecondary">{t.sb_subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            playSfx('click', sfxEnabled);
            setRoute(gameState ? 'game' : 'lobby');
          }}
          className="touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm flex items-center justify-center gap-2"
        >
          <IconDomeBuilding className="w-4 h-4" />
          <span>{t.sb_enter_city_btn}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            { id: 'be', label: t.sb_tab_be },
            { id: 'el', label: t.sb_tab_el },
            { id: 'growth', label: t.sb_tab_growth },
            { id: 'library', label: t.sb_tab_library }
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`touch-target px-2 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
              tab === item.id
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surface text-textPrimary border-border hover:border-accent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'be' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-3">
            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_fc_label}: <strong className="text-textPrimary">{formatUzs(draft.fixedCost, lang)}</strong>
              <input
                type="range"
                min={1_000_000}
                max={15_000_000}
                step={500_000}
                value={draft.fixedCost}
                onChange={(e) => setSandboxDraft({ fixedCost: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_avc_label}: <strong className="text-textPrimary">{formatUzs(draft.avc, lang)}</strong>
              <input
                type="range"
                min={1_000}
                max={8_000}
                step={100}
                value={draft.avc}
                onChange={(e) => setSandboxDraft({ avc: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_price_label}: <strong className="text-textPrimary">{formatUzs(draft.price, lang)}</strong>
              <input
                type="range"
                min={Math.max(1_500, draft.avc)}
                max={20_000}
                step={100}
                value={draft.price}
                onChange={(e) => setSandboxDraft({ price: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_qty_label}: <strong className="text-textPrimary">{draft.quantity} {t.common_units}</strong>
              <input
                type="range"
                min={500}
                max={10_000}
                step={100}
                value={draft.quantity}
                onChange={(e) => setSandboxDraft({ quantity: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_target_profit_label}: <strong className="text-textPrimary">{formatUzs(targetProfit, lang)}</strong>
              <input
                type="range"
                min={0}
                max={15_000_000}
                step={500_000}
                value={targetProfit}
                onChange={(e) => setTargetProfit(Number(e.target.value))}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                disabled={!canApplyToTurn}
                onClick={handleApply}
                className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-40"
              >
                {t.sb_apply_to_turn}
              </button>
              {!canApplyToTurn && (
                <p className="text-[11px] text-textSecondary">{t.sb_apply_disabled_hint}</p>
              )}
              {toast && (
                <p className="text-xs font-semibold text-success">{t.sb_applied_toast}</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_bep_units}</div>
                <div className="text-base font-bold text-accent">{be.breakEvenUnits} {t.common_units}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_bep_rev}</div>
                <div className="text-base font-bold">{formatUzsCompact(be.breakEvenRevenue, lang)}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_margin_unit}</div>
                <div className="text-base font-bold">{formatUzs(be.contributionMargin, lang)}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_safety_margin}</div>
                <div className={`text-base font-bold ${be.safetyMarginUnits >= 0 ? 'text-success' : 'text-danger'}`}>
                  {be.safetyMarginUnits} {t.common_units} ({be.safetyMarginPct}%)
                </div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_target_units}</div>
                <div className="text-base font-bold">{be.targetProfitUnits} {t.common_units}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_target_price}</div>
                <div className="text-base font-bold">{formatUzs(be.targetPriceForDesiredProfit, lang)}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3 col-span-2 sm:col-span-3">
                <div className="text-[11px] text-textSecondary">{t.sb_planned_profit}</div>
                <div className={`text-base font-bold ${plannedPreTaxProfit >= 0 ? 'text-success' : 'text-danger'}`}>
                  {formatUzs(plannedPreTaxProfit, lang)}
                </div>
              </div>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-4">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={be.chartPoints}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="qty" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 10 }} width={64} tickFormatter={(v) => formatUzsCompact(Number(v), lang)} />
                    <Tooltip formatter={(val) => formatUzs(Number(val), lang)} />
                    <Legend />
                    <Line type="monotone" dataKey="tr" name="TR" stroke="#0f766e" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="tc" name="TC" stroke="#b91c1c" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-surface border border-border rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-sm text-accent">{t.sb_explain_title}</div>
                <p>
                  {lang === 'uz'
                    ? `Har bir donadan ${formatUzs(be.contributionMargin, lang)} foyda qoladi. ${formatUzs(draft.fixedCost, lang)} ijarani qoplash uchun kamida ${be.breakEvenUnits} dona sotish kerak.`
                    : `С каждой единицы остаётся ${formatUzs(be.contributionMargin, lang)} маржи. Чтобы покрыть аренду ${formatUzs(draft.fixedCost, lang)}, нужно продать минимум ${be.breakEvenUnits} ед.`}
                </p>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-sm">{t.sb_cheat_title}</div>
                <p className="font-mono">Q* = FC / (P − AVC)</p>
                <p className="font-mono">P_target = AVC + (FC + Profit) / Q</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'el' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-3">
            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_city_label}
              <select
                value={draft.cityId}
                onChange={(e) => setSandboxDraft({ cityId: e.target.value as CityId })}
                className="w-full mt-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
              >
                {CITY_LIST.map((c) => (
                  <option key={c.id} value={c.id}>
                    {cityName(c.id)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_price_label}: <strong className="text-textPrimary">{formatUzs(draft.price, lang)}</strong>
              <input
                type="range"
                min={2_000}
                max={16_000}
                step={100}
                value={draft.price}
                onChange={(e) => setSandboxDraft({ price: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_new_price_label}: <strong className="text-textPrimary">{formatUzs(newPrice, lang)}</strong>
              <input
                type="range"
                min={2_000}
                max={16_000}
                step={100}
                value={newPrice}
                onChange={(e) => setNewPrice(Number(e.target.value))}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <label className="block text-xs font-medium text-textSecondary">
              {t.sb_ad_label}: <strong className="text-textPrimary">{formatUzs(draft.advertising, lang)}</strong>
              <input
                type="range"
                min={0}
                max={3_000_000}
                step={100_000}
                value={draft.advertising}
                onChange={(e) => setSandboxDraft({ advertising: Number(e.target.value) })}
                className="w-full mt-1.5 accent-teal-600"
              />
            </label>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                disabled={!canApplyToTurn}
                onClick={handleApply}
                className="w-full touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-40"
              >
                {t.sb_apply_to_turn} (P₂)
              </button>
              {!canApplyToTurn && (
                <p className="text-[11px] text-textSecondary">{t.sb_apply_disabled_hint}</p>
              )}
              {toast && (
                <p className="text-xs font-semibold text-success">{t.sb_applied_toast}</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_point_el}</div>
                <div className="text-base font-bold text-accent">{el.pointElasticity}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_arc_el}</div>
                <div className="text-base font-bold">{el.arcElasticity}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_lerner}</div>
                <div className="text-base font-bold">{el.lernerIndex}</div>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3">
                <div className="text-[11px] text-textSecondary">{t.sb_rev_test}</div>
                <div className="text-xs font-bold mt-1">
                  {el.revenueTestDirection === 'up'
                    ? t.sb_rev_up
                    : el.revenueTestDirection === 'down'
                      ? t.sb_rev_down
                      : t.sb_rev_flat}
                </div>
              </div>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-4">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={el.curvePoints}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="price" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={54} />
                    <Tooltip formatter={(val) => String(val)} />
                    <Legend />
                    <Line type="monotone" dataKey="demand" name="Q(P)" stroke="#0f766e" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-surface border border-border rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-sm text-accent">{t.sb_explain_title}</div>
                <p>
                  {lang === 'uz'
                    ? `Narx ${formatUzs(draft.price, lang)} dan ${formatUzs(newPrice, lang)} ga o'zgarsa, talab ${el.qBase} dan ${el.qNew} donaga o'zgaradi.`
                    : `При изменении цены с ${formatUzs(draft.price, lang)} до ${formatUzs(newPrice, lang)} спрос меняется с ${el.qBase} до ${el.qNew} ед. (выручка: ${formatUzsCompact(el.revBase, lang)} → ${formatUzsCompact(el.revNew, lang)}).`}
                </p>
              </div>
              <div className="bg-surface border border-border rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-sm">{t.sb_cheat_title}</div>
                <p className="font-mono">E = (%ΔQ) / (%ΔP)</p>
                <p className="font-mono">Lerner = (P − AVC) / P = 1 / |E|</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'growth' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-4 space-y-3">
              <label className="block text-xs font-medium text-textSecondary">
                {t.sb_cap0_label}: <strong className="text-textPrimary">{formatUzsCompact(cap0, lang)}</strong>
                <input
                  type="range"
                  min={10_000_000}
                  max={100_000_000}
                  step={5_000_000}
                  value={cap0}
                  onChange={(e) => setCap0(Number(e.target.value))}
                  className="w-full mt-1.5 accent-teal-600"
                />
              </label>

              <label className="block text-xs font-medium text-textSecondary">
                {t.sb_reinvest_label}: <strong className="text-textPrimary">{reinvestPct}%</strong>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={reinvestPct}
                  onChange={(e) => setReinvestPct(Number(e.target.value))}
                  className="w-full mt-1.5 accent-teal-600"
                />
              </label>

              <label className="block text-xs font-medium text-textSecondary">
                {t.sb_inflation_label}: <strong className="text-textPrimary">{inflationPct}%</strong>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={1}
                  value={inflationPct}
                  onChange={(e) => setInflationPct(Number(e.target.value))}
                  className="w-full mt-1.5 accent-teal-600"
                />
              </label>

              <label className="block text-xs font-medium text-textSecondary">
                {t.sb_periods_label}: <strong className="text-textPrimary">{periods}</strong>
                <input
                  type="range"
                  min={4}
                  max={20}
                  step={1}
                  value={periods}
                  onChange={(e) => setPeriods(Number(e.target.value))}
                  className="w-full mt-1.5 accent-teal-600"
                />
              </label>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-surface border border-border rounded-xl p-3">
                  <div className="text-[11px] text-textSecondary">{t.sb_nominal_cap}</div>
                  <div className="text-base font-bold text-accent">
                    {formatUzsCompact(growthPoints[growthPoints.length - 1].nominalCapital, lang)}
                  </div>
                </div>
                <div className="bg-surface border border-border rounded-xl p-3">
                  <div className="text-[11px] text-textSecondary">{t.sb_real_cap}</div>
                  <div className="text-base font-bold text-success">
                    {formatUzsCompact(growthPoints[growthPoints.length - 1].realCapital, lang)}
                  </div>
                </div>
                <div className="bg-surface border border-border rounded-xl p-3">
                  <div className="text-[11px] text-textSecondary">{t.sb_cash_real}</div>
                  <div className="text-base font-bold text-danger">
                    {formatUzsCompact(growthPoints[growthPoints.length - 1].cashRealValue, lang)}
                  </div>
                </div>
              </div>

              <div className="bg-surface border border-border rounded-2xl p-4">
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthPoints}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 10 }} width={64} tickFormatter={(v) => formatUzsCompact(Number(v), lang)} />
                      <Tooltip formatter={(val) => formatUzs(Number(val), lang)} />
                      <Legend />
                      <Line type="monotone" dataKey="nominalCapital" name={t.sb_nominal_cap} stroke="#0f766e" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="realCapital" name={t.sb_real_cap} stroke="#15803d" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="cashRealValue" name={t.sb_cash_real} stroke="#b91c1c" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-warning/60 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setExamOpen((v) => !v)}
              className="w-full touch-target px-4 py-3 flex items-center justify-between text-left bg-surfaceAlt font-bold text-sm"
            >
              <span>{t.sb_exam_block_title}</span>
              <span>{examOpen ? '▲' : '▼'}</span>
            </button>
            {examOpen && (
              <div className="p-4 space-y-4">
                <div className="p-3 rounded-xl border border-danger/50 bg-surfaceAlt text-xs font-medium text-danger">
                  {t.sb_exam_block_disclaimer}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="text-xs font-medium text-textSecondary">
                    {t.sb_exam_principal}
                    <NumberInput
                      value={examPrincipal}
                      onValueChange={setExamPrincipal}
                      className="w-full mt-1 min-h-[44px] px-3 rounded-lg border border-border bg-surfaceAlt text-sm text-textPrimary"
                    />
                  </label>
                  <label className="text-xs font-medium text-textSecondary">
                    {t.sb_exam_rate}
                    <NumberInput
                      value={examRate}
                      onValueChange={setExamRate}
                      className="w-full mt-1 min-h-[44px] px-3 rounded-lg border border-border bg-surfaceAlt text-sm text-textPrimary"
                    />
                  </label>
                  <label className="text-xs font-medium text-textSecondary">
                    {t.sb_exam_freq}
                    <NumberInput
                      value={examFreq}
                      onValueChange={setExamFreq}
                      className="w-full mt-1 min-h-[44px] px-3 rounded-lg border border-border bg-surfaceAlt text-sm text-textPrimary"
                    />
                  </label>
                  <label className="text-xs font-medium text-textSecondary">
                    {t.sb_exam_years}
                    <NumberInput
                      value={examYears}
                      onValueChange={setExamYears}
                      className="w-full mt-1 min-h-[44px] px-3 rounded-lg border border-border bg-surfaceAlt text-sm text-textPrimary"
                    />
                  </label>
                </div>
                <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-sm font-bold">
                  {t.sb_exam_fv}: {formatUzs(examResult.futureValue, lang)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'library' && (
        <React.Suspense
          fallback={
            <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-textSecondary">
              {t.sb_library_loading}
            </div>
          }
        >
          <EconomicsLibrary />
        </React.Suspense>
      )}
    </div>
  );
};