import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { NumberInput } from '../../components/NumberInput';
import { IconCoins, IconScale, IconShieldCheck, IconStorefront } from '../../components/Icons';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import { forecastMnaImpact } from '../../engine/mna';
import type { FirmDealProposalKind } from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';
import { validateChatMessage } from '../../utils/nameFilter';
import { getFirmDisplayName } from '../../utils/firmDisplayName';

export type DrawerTab =
  | 'buy'
  | 'chat'
  | 'musharaka'
  | 'buyout'
  | 'mudaraba'
  | 'proposal'
  | 'muhtasib';

interface FirmDrawerModalProps {
  firmId: string | null;
  initialTab?: DrawerTab;
  availableWallet: number;
  firmStock: number;
  effectivePrice: number;
  onClose: () => void;
}

export const FirmDrawerModal: React.FC<FirmDrawerModalProps> = ({
  firmId,
  initialTab = 'buy',
  availableWallet,
  firmStock,
  effectivePrice,
  onClose
}) => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const lastError = useAppStore((s) => s.lastActionError);
  const clearActionError = useAppStore((s) => s.clearActionError);

  const buyFromFirm = useAppStore((s) => s.buyFromFirm);
  const sendDirectMessage = useAppStore((s) => s.sendDirectMessage);
  const sendDealOffer = useAppStore((s) => s.sendDealOffer);
  const sendFirmDealProposal = useAppStore((s) => s.sendFirmDealProposal);
  const respondToFirmDealProposal = useAppStore((s) => s.respondToFirmDealProposal);
  const signalMuhtasib = useAppStore((s) => s.signalMuhtasib);

  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [buyQty, setBuyQty] = useState(1);
  const [chatInput, setChatInput] = useState('');
  const [chatValidationError, setChatValidationError] = useState(false);
  const [mushSharePct, setMushSharePct] = useState(50);
  const [managerIsMe, setManagerIsMe] = useState(true);
  const [buyoutPrice, setBuyoutPrice] = useState(25_000_000);
  const [mudAmount, setMudAmount] = useState(500_000);
  const [mudSharePct, setMudSharePct] = useState(30);
  const [comment, setComment] = useState('');
  const [proposalKind, setProposalKind] = useState<FirmDealProposalKind>('custom_agreement');
  const [proposalTerms, setProposalTerms] = useState('');
  const [proposalAmount, setProposalAmount] = useState('');
  const [muhtasibReason, setMuhtasibReason] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (firmId) {
      setTab(initialTab);
      setFeedbackMsg(null);
    }
  }, [firmId, initialTab]);

  const targetFirm = gameState?.firms.find((f) => f.id === firmId);
  const targetOwner = gameState?.players.find((p) => p.id === targetFirm?.ownerId);
  const me = gameState?.players.find((p) => p.id === localPlayerId);
  const myFirm = gameState?.firms.find((f) => f.id === me?.firmId);

  const isOwn = Boolean(
    targetFirm &&
      me &&
      (targetFirm.id === me.firmId ||
        targetFirm.musharakaShares?.some((s) => s.playerId === me.id))
  );

  const historyData = useMemo(() => {
    if (!gameState || !targetFirm) return [];
    return gameState.reports.map((rep) => {
      const fr = rep.firmReports.find((r) => r.firmId === targetFirm.id);
      return {
        round: rep.round,
        price: fr?.effectivePrice ?? 0,
        sold: fr?.totalUnitsSold ?? 0
      };
    });
  }, [gameState, targetFirm]);

  const mnaForecast = useMemo(() => {
    if (!gameState || !myFirm || !targetFirm || isOwn) return null;
    return forecastMnaImpact(gameState.firms, myFirm.id, targetFirm.id);
  }, [gameState, myFirm, targetFirm, isOwn]);

  const chatThread = useMemo(() => {
    if (!gameState || !me || !targetOwner) return [];
    return (gameState.directMessages ?? []).filter(
      (m) =>
        (m.fromPlayerId === me.id && m.toPlayerId === targetOwner.id) ||
        (m.fromPlayerId === targetOwner.id && m.toPlayerId === me.id)
    );
  }, [gameState, me, targetOwner]);

  const firmProposals = useMemo(() => {
    if (!gameState || !targetFirm || !myFirm) return [];
    return (gameState.dealProposals ?? []).filter(
      (proposal) =>
        (proposal.fromFirmId === myFirm.id && proposal.toFirmId === targetFirm.id) ||
        (proposal.fromFirmId === targetFirm.id && proposal.toFirmId === myFirm.id)
    );
  }, [gameState, myFirm, targetFirm]);

  if (!firmId || !gameState || !targetFirm || !me) return null;

  const targetDisplayName = getFirmDisplayName(targetFirm, gameState.players);
  const monogram = targetDisplayName.replace(/[^A-Za-zА-Яа-я0-9]/g, '').slice(0, 2).toUpperCase() || 'BZ';
  const safePrice = Math.max(1, effectivePrice);
  const targetActive = targetFirm.status === 'active';
  const maxBuyable = targetActive
    ? Math.min(firmStock, Math.floor(availableWallet / safePrice))
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-border bg-surface text-textPrimary shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-border bg-surfaceAlt flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-accent text-accentText font-bold text-xs flex items-center justify-center shrink-0">
              {monogram}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">{targetDisplayName}</div>
              <div className="text-[11px] text-textSecondary truncate">
                {targetDisplayName} · {t.game_trust_score}: {targetOwner?.trustScore ?? 100}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              clearActionError();
              onClose();
            }}
            className="touch-target px-3 rounded-lg border border-border bg-surface text-xs font-medium"
          >
            {t.common_close}
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.sb_price_label}</div>
              <strong>{targetActive ? formatUzs(safePrice, lang) : '—'}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.game_stock_left}</div>
              <strong>{firmStock} {t.common_units}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.game_capacity}</div>
              <strong>{targetFirm.capacity} {t.common_units}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.game_final_share_score}</div>
              <strong>{(targetFirm.lastMarketShare * 100).toFixed(1)}%</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.drawer_last_revenue}</div>
              <strong>{formatUzsCompact(targetFirm.lastRevenue, lang)}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.drawer_last_profit}</div>
              <strong className={targetFirm.lastNetProfit < 0 ? 'text-danger' : 'text-success'}>
                {formatUzsCompact(targetFirm.lastNetProfit, lang)}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border">
              <div className="text-textSecondary">{t.drawer_firm_status}</div>
              <strong className={targetActive ? 'text-success' : 'text-danger'}>
                {targetActive ? t.drawer_status_active : t.drawer_status_bankrupt}
              </strong>
            </div>
          </div>
          {targetOwner?.isBot && (
            <div className="rounded-xl border border-border bg-surfaceAlt p-3 text-xs text-textSecondary">
              {t.drawer_bot_deal_hint}
            </div>
          )}

          {/* Musharaka Co-owners */}
          {targetFirm.musharakaShares && targetFirm.musharakaShares.length > 0 && (
            <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1">
              <div className="font-bold text-accent">{t.drawer_coowners}</div>
              <div className="flex flex-wrap gap-2">
                {targetFirm.musharakaShares.map((s) => (
                  <span key={s.playerId} className="px-2 py-1 rounded bg-surface border border-border">
                    {s.playerName}: {Math.round(s.shareRatio * 100)}% {s.isManager ? '(Manager)' : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Price & Sales History Chart */}
          {historyData.length > 0 && (
            <div className="p-3 rounded-xl border border-border bg-surfaceAlt">
              <div className="text-xs font-bold mb-2">{t.drawer_history_chart}</div>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="round" tick={{ fill: 'var(--color-text-secondary)', fontSize: 10 }} />
                    <YAxis tick={{ fill: 'var(--color-text-secondary)', fontSize: 10 }} width={46} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-border)", color: "var(--color-text-primary)" }} labelStyle={{ color: "var(--color-text-primary)" }} formatter={(val) => String(val)} />
                    <Line type="monotone" dataKey="sold" name={t.common_units} stroke="var(--color-accent)" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {lastError && (
            <div className="p-2.5 rounded-xl border border-danger text-xs text-danger">
              {t[lastError as keyof typeof t] ?? lastError}
            </div>
          )}
          {feedbackMsg && (
            <div className="p-2.5 rounded-xl border border-success text-xs text-success">
              {feedbackMsg}
            </div>
          )}

          {/* Actions Menu (only for other firms) */}
          {!isOwn && targetOwner && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'buy', label: t.drawer_act_buy, icon: <IconStorefront className="w-3.5 h-3.5" /> },
                    { id: 'chat', label: t.drawer_act_chat, icon: null },
                    { id: 'musharaka', label: t.drawer_act_musharaka, icon: <IconScale className="w-3.5 h-3.5" /> },
                    { id: 'buyout', label: t.drawer_act_buyout, icon: <IconCoins className="w-3.5 h-3.5" /> },
                    { id: 'mudaraba', label: t.drawer_act_mudaraba, icon: <IconCoins className="w-3.5 h-3.5" /> },
                    { id: 'proposal', label: t.drawer_act_deal_proposal, icon: <IconScale className="w-3.5 h-3.5" /> },
                    { id: 'muhtasib', label: t.drawer_act_muhtasib, icon: <IconShieldCheck className="w-3.5 h-3.5" /> }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setFeedbackMsg(null);
                      setTab(item.id);
                    }}
                    className={`min-h-[45px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 ${
                      tab === item.id
                        ? 'bg-accent text-accentText border-accent'
                        : 'bg-surfaceAlt border-border hover:border-accent'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>

              {tab === 'buy' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, maxBuyable)}
                    value={Math.min(Math.max(1, buyQty), Math.max(1, maxBuyable))}
                    onChange={(e) => setBuyQty(Math.max(1, Number(e.target.value)))}
                    className="w-24 min-h-[45px] px-3 rounded-lg border border-border bg-surface text-sm text-center"
                  />
                  <button
                    type="button"
                    disabled={gameState.phase !== 'consumer' || maxBuyable < 1}
                    onClick={() => {
                      playSfx('coin', sfxEnabled);
                      buyFromFirm(targetFirm.id, Math.min(buyQty, maxBuyable));
                      onClose();
                    }}
                    className="flex-1 touch-target px-4 rounded-xl bg-accent text-accentText text-sm font-semibold disabled:opacity-40"
                  >
                    {t.game_buy_btn} ({formatUzs(Math.min(buyQty, maxBuyable) * safePrice, lang)})
                  </button>
                </div>
              )}

              {tab === 'chat' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-2.5">
                  <div className="max-h-44 overflow-y-auto space-y-2">
                    {chatThread.map((m) => {
                      const mine = m.fromPlayerId === me.id;
                      return (
                        <div
                          key={m.id}
                          className={`p-2 rounded-xl text-xs max-w-[85%] ${
                            mine
                              ? 'ml-auto bg-accent text-accentText'
                              : 'mr-auto bg-surface border border-border'
                          }`}
                        >
                          {m.text}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => { setChatInput(e.target.value); setChatValidationError(false); }}
                      placeholder={t.drawer_chat_placeholder}
                      maxLength={200}
                      className="flex-1 min-h-[45px] px-3 rounded-xl border border-border bg-surface text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!chatInput.trim()) return;
                        if (!validateChatMessage(chatInput, { maxLength: 200 }).ok) {
                          setChatValidationError(true);
                          return;
                        }
                        playSfx('click', sfxEnabled);
                        const sent = await sendDirectMessage(targetOwner.id, chatInput);
                        if (sent) {
                          setChatInput('');
                          setChatValidationError(false);
                        } else {
                          setChatValidationError(true);
                        }
                      }}
                      className="touch-target px-4 rounded-xl bg-accent text-accentText text-xs font-semibold"
                    >
                      {t.drawer_chat_send}
                    </button>
                  </div>
                  {chatValidationError && <p role="alert" className="text-xs text-danger">{t.chat_prohibited_message}</p>}
                </div>
              )}

              {(tab === 'musharaka' || tab === 'buyout') && mnaForecast && (
                <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>{t.drawer_forecast_share}:</span>
                    <strong>{(mnaForecast.mergedMarketShare * 100).toFixed(1)}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>{t.drawer_forecast_hhi}:</span>
                    <strong>{mnaForecast.hhiBefore} → {mnaForecast.hhiAfter}</strong>
                  </div>
                  {mnaForecast.muhtasibRiskWarning && (
                    <div className="text-warning font-semibold pt-1">{t.drawer_monopoly_warn}</div>
                  )}
                </div>
              )}

              {tab === 'musharaka' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-3 text-xs">
                  <label className="block">
                    {t.drawer_mush_share}: <strong>{mushSharePct}% / {100 - mushSharePct}%</strong>
                    <input
                      type="range"
                      min={20}
                      max={80}
                      step={5}
                      value={mushSharePct}
                      onChange={(e) => setMushSharePct(Number(e.target.value))}
                      className="w-full mt-1 accent-teal-600"
                    />
                  </label>
                  <div className="flex flex-col gap-1.5">
                    <label className="flex items-center gap-2 min-h-[36px]">
                      <input type="radio" checked={managerIsMe} onChange={() => setManagerIsMe(true)} />
                      <span>{t.drawer_mush_manager_me}</span>
                    </label>
                    <label className="flex items-center gap-2 min-h-[36px]">
                      <input type="radio" checked={!managerIsMe} onChange={() => setManagerIsMe(false)} />
                      <span>{t.drawer_mush_manager_them}</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t.drawer_comment}
                    className="w-full min-h-[45px] px-3 rounded-xl border border-border bg-surface text-xs"
                  />
                  <button
                    type="button"
                    disabled={!targetActive || !myFirm || myFirm.status !== 'active'}
                    onClick={() => {
                      const ok = sendDealOffer({
                        kind: 'musharaka',
                        toPlayerId: targetOwner.id,
                        toFirmId: targetFirm.id,
                        musharakaSenderShare: mushSharePct / 100,
                        managerIsSender: managerIsMe,
                        comment
                      });
                      if (ok) {
                        playSfx('confirm', sfxEnabled);
                        setFeedbackMsg(t.drawer_offer_sent);
                      }
                    }}
                    className="w-full touch-target px-4 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40"
                  >
                    {t.drawer_send_offer}
                  </button>
                </div>
              )}

              {tab === 'buyout' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-3 text-xs">
                  <label className="block">
                    {t.drawer_buyout_price} ({t.game_firm_cash}: {formatUzsCompact(myFirm?.cash ?? 0, lang)})
                    <NumberInput
                      min={1_000_000}
                      max={Math.max(1_000_000, myFirm?.cash ?? 1_000_000)}
                      step={1_000_000}
                      value={buyoutPrice}
                      onValueChange={setBuyoutPrice}
                      className="w-full mt-1 min-h-[45px] px-3 rounded-xl border border-border bg-surface text-sm"
                    />
                  </label>
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t.drawer_comment}
                    className="w-full min-h-[45px] px-3 rounded-xl border border-border bg-surface text-xs"
                  />
                  <button
                    type="button"
                    disabled={!targetActive || !myFirm || myFirm.status !== 'active' || myFirm.cash < buyoutPrice}
                    onClick={() => {
                      const ok = sendDealOffer({
                        kind: 'buyout',
                        toPlayerId: targetOwner.id,
                        toFirmId: targetFirm.id,
                        buyoutPrice,
                        comment
                      });
                      if (ok) {
                        playSfx('confirm', sfxEnabled);
                        setFeedbackMsg(t.drawer_offer_sent);
                      }
                    }}
                    className="w-full touch-target px-4 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40"
                  >
                    {t.drawer_send_offer}
                  </button>
                </div>
              )}

              {tab === 'mudaraba' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-3 text-xs">
                  <label className="block">
                    {t.drawer_mud_amount} ({t.game_wallet_nominal}: {formatUzsCompact(me.personalCash, lang)})
                    <NumberInput
                      min={500_000}
                      step={100_000}
                      value={mudAmount}
                      onValueChange={setMudAmount}
                      className="w-full mt-1 min-h-[45px] px-3 rounded-xl border border-border bg-surface text-sm"
                    />
                  </label>
                  <label className="block">
                    {t.drawer_mud_share}: <strong>{mudSharePct}%</strong>
                    <input
                      type="range"
                      min={10}
                      max={50}
                      step={5}
                      value={mudSharePct}
                      onChange={(e) => setMudSharePct(Number(e.target.value))}
                      className="w-full mt-1 accent-teal-600"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!targetActive || me.personalCash < mudAmount}
                    onClick={() => {
                      const ok = sendDealOffer({
                        kind: 'mudaraba_p2p',
                        toPlayerId: targetOwner.id,
                        toFirmId: targetFirm.id,
                        mudarabaAmount: mudAmount,
                        mudarabaInvestorShare: mudSharePct / 100,
                        comment
                      });
                      if (ok) {
                        playSfx('confirm', sfxEnabled);
                        setFeedbackMsg(t.drawer_offer_sent);
                      }
                    }}
                    className="w-full touch-target px-4 rounded-xl bg-accent text-accentText font-semibold text-sm disabled:opacity-40"
                  >
                    {t.drawer_send_offer}
                  </button>
                </div>
              )}

              {tab === 'proposal' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-border bg-surfaceAlt p-3 text-xs text-textSecondary">
                    {t.drawer_deal_halal_hint}
                  </div>
                  {targetOwner.isBot ? (
                    <div className="rounded-xl border border-warning bg-surfaceAlt p-3 text-xs text-textSecondary">
                      {t.drawer_bot_deal_hint}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-border bg-surfaceAlt p-3.5">
                      <label className="block text-xs font-medium">
                        {t.drawer_deal_kind}
                        <select
                          value={proposalKind}
                          onChange={(event) =>
                            setProposalKind(event.target.value as FirmDealProposalKind)
                          }
                          className="mt-1 w-full min-h-[45px] rounded-xl border border-border bg-surface px-3 text-sm"
                        >
                          <option value="merger">{t.drawer_deal_merger}</option>
                          <option value="acquisition">{t.drawer_deal_acquisition}</option>
                          <option value="mudaraba_partner">{t.drawer_deal_mudaraba}</option>
                          <option value="custom_agreement">{t.drawer_deal_custom}</option>
                        </select>
                      </label>
                      <label className="block text-xs font-medium">
                        {t.drawer_deal_terms}
                        <textarea
                          value={proposalTerms}
                          onChange={(event) => setProposalTerms(event.target.value)}
                          maxLength={500}
                          rows={3}
                          placeholder={t.drawer_deal_terms_placeholder}
                          className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block text-xs font-medium">
                        {t.drawer_deal_amount}
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={proposalAmount}
                          onChange={(event) => setProposalAmount(event.target.value)}
                          className="mt-1 w-full min-h-[45px] rounded-xl border border-border bg-surface px-3 text-sm"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={!targetActive || !proposalTerms.trim() || (proposalKind === 'mudaraba_partner' && !proposalAmount)}
                        onClick={() => {
                          const amount = proposalAmount.trim() ? Number(proposalAmount) : undefined;
                          const sent = sendFirmDealProposal(
                            targetFirm.id,
                            proposalKind,
                            proposalTerms,
                            amount
                          );
                          if (sent) {
                            setFeedbackMsg(t.drawer_deal_sent);
                            setProposalTerms('');
                            setProposalAmount('');
                          }
                        }}
                        className="w-full touch-target rounded-xl bg-accent px-4 text-sm font-semibold text-accentText disabled:opacity-40"
                      >
                        {t.drawer_deal_send}
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {firmProposals.length === 0 && (
                      <p className="rounded-xl border border-border p-3 text-xs text-textSecondary">
                        {t.drawer_deal_empty}
                      </p>
                    )}
                    {firmProposals.map((proposal) => {
                      const incoming = proposal.toFirmId === myFirm?.id;
                      const fromFirm = gameState.firms.find(
                        (firm) => firm.id === proposal.fromFirmId
                      );
                      const kindLabel =
                        proposal.kind === 'merger'
                          ? t.drawer_deal_merger
                          : proposal.kind === 'acquisition'
                            ? t.drawer_deal_acquisition
                            : proposal.kind === 'mudaraba_partner'
                              ? t.drawer_deal_mudaraba
                              : t.drawer_deal_custom;
                      const statusLabel =
                        proposal.status === 'pending'
                          ? t.drawer_deal_pending
                          : proposal.status === 'accepted'
                            ? t.drawer_deal_accepted
                            : t.drawer_deal_rejected;
                      return (
                        <div
                          key={proposal.id}
                          className="space-y-2 rounded-xl border border-border bg-surfaceAlt p-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <strong>{kindLabel}</strong>
                            <span className="rounded-full border border-border px-2 py-1">
                              {statusLabel}
                            </span>
                          </div>
                          <p>{proposal.termsSummary}</p>
                          {proposal.amount !== undefined && (
                            <p className="text-textSecondary">
                              {t.drawer_deal_amount}: {formatUzs(proposal.amount, lang)}
                            </p>
                          )}
                          <p className="text-textSecondary">
                            {incoming
                              ? `${t.drawer_deal_from}: ${fromFirm ? getFirmDisplayName(fromFirm, gameState.players) : '—'}`
                              : t.drawer_deal_outgoing}
                          </p>
                          {incoming && proposal.status === 'pending' && (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => respondToFirmDealProposal(proposal.id, true)}
                                className="touch-target rounded-xl bg-accent px-3 text-xs font-semibold text-accentText"
                              >
                                {t.drawer_deal_accept}
                              </button>
                              <button
                                type="button"
                                onClick={() => respondToFirmDealProposal(proposal.id, false)}
                                className="touch-target rounded-xl border border-border px-3 text-xs font-semibold"
                              >
                                {t.drawer_deal_reject}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'muhtasib' && (
                <div className="p-3.5 rounded-xl bg-surfaceAlt border border-border space-y-3 text-xs">
                  <input
                    type="text"
                    value={muhtasibReason}
                    onChange={(e) => setMuhtasibReason(e.target.value)}
                    placeholder={t.drawer_muhtasib_reason}
                    className="w-full min-h-[45px] px-3 rounded-xl border border-border bg-surface text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('alert', sfxEnabled);
                      signalMuhtasib(targetFirm.id, muhtasibReason || 'Market check requested');
                      setFeedbackMsg(t.drawer_muhtasib_sent);
                      setMuhtasibReason('');
                    }}
                    className="w-full touch-target px-4 rounded-xl border border-warning text-warning font-semibold text-sm hover:bg-surface"
                  >
                    {t.drawer_act_muhtasib}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
